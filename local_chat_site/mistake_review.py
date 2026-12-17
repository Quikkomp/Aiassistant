"""Personal mistake review, independent of practice marks and exam submissions."""
import json
import uuid
from itertools import groupby

from learning_contracts import REVIEW_CAUSES, review_diagnosis
from practice_store import PracticeError, log_attempt


INTERVALS = (1, 3, 7)


def schedule(attempts):
    """Only a correct retrieval on or after the scheduled time advances a level."""
    level = 0
    due = None
    for row in attempts:
        if row["verdict"] != "correct":
            level, due = 0, row["at"]
        elif due is not None and row["at"] >= due:
            level += 1
            due = row["at"] + INTERVALS[level - 1] * 86400 if level <= len(INTERVALS) else None
    return level, due


def summarize(attempts, now):
    misses = [r for r in attempts if r["verdict"] != "correct"]
    if not misses:
        return None
    level, due = schedule(attempts)
    topic = next((r["topic"] for r in reversed(misses) if r["topic"]), "")
    cause = misses[-1]["cause"]
    latest = attempts[-1]
    return dict(round_id=latest["round_id"], index=latest["idx"], revision=latest["id"],
                misses=len(misses), attempts=len(attempts), score=latest["score"], verdict=latest["verdict"],
                recent=[r["score"] for r in attempts[-6:]], updated_at=latest["at"],
                stage=level, due_at=due, due=due is not None and due <= now,
                topic=latest["custom_topic"] or topic, cause=latest["custom_cause"] or cause,
                auto_topic=topic, auto_cause=cause)


class MistakeReview:
    def __init__(self, store):
        self.store = store

    def overview(self, user):
        now = self.store.clock()
        items = []
        with self.store.banks.connect() as db:
            db.execute("BEGIN")
            banks = db.execute("""SELECT r.id,r.bank_id,r.questions,b.title FROM practice_rounds r
                JOIN question_sets b ON b.id=r.bank_id AND b.user_id=r.user_id
                WHERE r.user_id=? AND b.status='ready'""", (user,))
            for bank in banks:
                questions = json.loads(bank["questions"])
                rows = db.execute("""SELECT a.id,a.idx,a.round_id,a.at,a.score,a.verdict,a.topic,a.cause,
                    n.topic AS custom_topic,n.cause AS custom_cause
                    FROM practice_attempts a LEFT JOIN review_notes n ON a.round_id=n.round_id AND a.idx=n.idx
                    WHERE a.round_id=? ORDER BY a.idx,a.id""", (bank["id"],))
                for idx, attempts in groupby(rows, lambda r: r["idx"]):
                    item = summarize(list(attempts), now)
                    if item and 0 <= idx < len(questions):
                        items.append(dict(item, question=questions[idx], bank_id=bank["bank_id"], bank=bank["title"]))
        items.sort(key=lambda i: (not i["due"], i["due_at"] is None, -i["misses"] if i["due"] else 0,
                                 i["due_at"] or -i["updated_at"], i["revision"]))
        return {"items": items, "now": now, "intervals": INTERVALS}

    def _check(self, db, user, rid, idx, revision=None):
        row = self.store.owned(db, rid, user)
        questions = json.loads(row["questions"])
        if type(idx) is not int or not 0 <= idx < len(questions):
            raise PracticeError("题号无效。")
        latest, missed = db.execute("""SELECT MAX(id),MAX(verdict!='correct') FROM practice_attempts
            WHERE round_id=? AND idx=?""", (rid, idx)).fetchone()
        if not missed:
            raise PracticeError("未找到这道错题。", 404)
        if revision is not None and (type(revision) is not int or latest != revision):
            raise PracticeError("作答记录已更新，请刷新错题回顾。", 409)
        return questions[idx], json.loads(row["settings"])

    def detail(self, user, rid, idx):
        with self.store.banks.connect() as db:
            db.execute("BEGIN")
            self._check(db, user, rid, idx)
            history = db.execute("""SELECT at,source,answer,score,verdict,explanation,reference_answer,hint
                FROM practice_attempts WHERE round_id=? AND idx=? ORDER BY id DESC LIMIT 10""", (rid, idx))
            note = db.execute("SELECT topic,cause,note FROM review_notes WHERE round_id=? AND idx=?",
                              (rid, idx)).fetchone()
            return {"history": [dict(r) for r in history],
                    "notes": dict(note) if note else {"topic": "", "cause": "", "note": ""}}

    def annotate(self, user, rid, idx, data):
        topic, cause, note = (data.get(key, "") for key in ("topic", "cause", "note"))
        if (not all(isinstance(x, str) for x in (topic, cause, note)) or len(topic) > 48
                or len(note) > 600 or (cause and cause not in REVIEW_CAUSES)):
            raise PracticeError("请检查知识点、错因和笔记长度。")
        with self.store.banks.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            self._check(db, user, rid, idx)
            db.execute("INSERT OR REPLACE INTO review_notes VALUES(?,?,?,?,?)",
                       (rid, idx, topic.strip(), cause, note.strip()))

    def retry(self, user, rid, idx, data, grader):
        answer, revision = data.get("answer"), data.get("revision")
        if not isinstance(answer, str) or not answer.strip() or len(answer) > 12000 or type(revision) is not int:
            raise PracticeError("请检查答案或刷新复练记录。")
        answer = answer.strip()
        token = uuid.uuid4().hex
        with self.store.banks.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            question, settings = self._check(db, user, rid, idx, revision)
            now = self.store.clock()
            if db.execute("SELECT 1 FROM review_claims WHERE round_id=? AND idx=? AND at>?",
                          (rid, idx, now - 90)).fetchone():
                raise PracticeError("正在批改，请勿重复提交。", 409)
            db.execute("INSERT OR REPLACE INTO review_claims VALUES(?,?,?,?)", (rid, idx, token, now))
        try:
            # Keep the model call completely outside the SQLite transaction.
            grade, diagnosis = grader(question, answer, settings)
            with self.store.banks.connect() as db:
                db.execute("BEGIN IMMEDIATE")
                self._check(db, user, rid, idx, revision)
                claim = db.execute("DELETE FROM review_claims WHERE round_id=? AND idx=? AND token=?",
                                   (rid, idx, token))
                if not claim.rowcount:
                    raise PracticeError("复练请求已过期，请刷新。", 409)
                log_attempt(db, rid, idx, answer, grade, diagnosis, self.store.clock(), "review")
                stage, due = schedule(db.execute("""SELECT at,verdict FROM practice_attempts
                    WHERE round_id=? AND idx=? ORDER BY id""", (rid, idx)))
            hint = review_diagnosis(diagnosis).get("hint", "") if grade["verdict"] != "correct" else ""
            return dict(grade=grade, hint=hint, stage=stage, due_at=due)
        except Exception:
            with self.store.banks.connect() as db:
                db.execute("DELETE FROM review_claims WHERE round_id=? AND idx=? AND token=?", (rid, idx, token))
            raise
