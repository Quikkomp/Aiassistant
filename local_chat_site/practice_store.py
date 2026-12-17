"""Authoritative personal practice ledger. Exams retain their separate locking rules."""
import json
import re
import math
import time
import uuid

from learning_contracts import validate_grade, grade_text, review_diagnosis


class PracticeError(ValueError):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def log_attempt(db, identifier, idx, answer, grade, diagnosis, at, source):
    grade = validate_grade(grade)
    info = review_diagnosis(diagnosis) if grade["verdict"] != "correct" else {}
    db.execute("""INSERT INTO practice_attempts
        (round_id,idx,answer,score,verdict,explanation,reference_answer,topic,cause,hint,at,source)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
        (identifier, idx, answer, grade["score"], grade["verdict"], grade["explanation"],
         grade["reference_answer"], info.get("topic", ""), info.get("cause", "unknown"),
         info.get("hint", ""), at, source))


def init_review(db):
    # Called inside a write transaction, including when multiple workers start together.
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='practice_attempts'").fetchone():
        return
    db.execute("""CREATE TABLE practice_attempts (
        id INTEGER PRIMARY KEY AUTOINCREMENT, round_id TEXT NOT NULL, idx INTEGER NOT NULL,
        answer TEXT NOT NULL, score REAL NOT NULL, verdict TEXT NOT NULL,
        explanation TEXT NOT NULL, reference_answer TEXT NOT NULL, topic TEXT NOT NULL,
        cause TEXT NOT NULL, hint TEXT NOT NULL, at REAL NOT NULL, source TEXT NOT NULL)""")
    db.execute("CREATE INDEX attempts_by_question ON practice_attempts(round_id,idx,id)")
    db.execute("""CREATE TABLE review_notes (
        round_id TEXT NOT NULL, idx INTEGER NOT NULL, topic TEXT NOT NULL, cause TEXT NOT NULL,
        note TEXT NOT NULL, PRIMARY KEY(round_id,idx))""")
    db.execute("""CREATE TABLE review_claims (
        round_id TEXT NOT NULL, idx INTEGER NOT NULL, token TEXT NOT NULL, at REAL NOT NULL,
        PRIMARY KEY(round_id,idx))""")
    db.execute("""CREATE TRIGGER delete_bank_reviews AFTER DELETE ON question_sets BEGIN
        DELETE FROM practice_attempts WHERE round_id IN (SELECT id FROM practice_rounds WHERE bank_id=OLD.id);
        DELETE FROM review_notes WHERE round_id IN (SELECT id FROM practice_rounds WHERE bank_id=OLD.id);
        DELETE FROM review_claims WHERE round_id IN (SELECT id FROM practice_rounds WHERE bank_id=OLD.id);
    END""")
    # The old ledger can supply just the last successful grade, never earlier attempts.
    for row in db.execute("""SELECT a.* FROM practice_answers a JOIN practice_rounds r ON r.id=a.round_id
            JOIN question_sets b ON b.id=r.bank_id AND b.user_id=r.user_id
            WHERE b.status='ready' AND a.status='graded' AND a.grade IS NOT NULL"""):
        try:
            log_attempt(db, row["round_id"], row["idx"], row["answer"], json.loads(row["grade"]),
                        {}, row["updated_at"], "practice")
        except (TypeError, ValueError):
            continue


class PracticeStore:
    def __init__(self, banks, clock=time.time):
        self.banks, self.clock = banks, clock
        with banks.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            db.execute('''CREATE TABLE IF NOT EXISTS practice_rounds (
                id TEXT PRIMARY KEY, bank_id TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL,
                questions TEXT NOT NULL, settings TEXT NOT NULL, created_at REAL NOT NULL)''')
            db.execute('''CREATE TABLE IF NOT EXISTS practice_answers (
                round_id TEXT NOT NULL, idx INTEGER NOT NULL, answer TEXT NOT NULL,
                status TEXT NOT NULL, claim TEXT NOT NULL, updated_at REAL NOT NULL,
                grade TEXT, PRIMARY KEY(round_id,idx))''')
            init_review(db)

    def ensure(self, bank_id, user):
        with self.banks.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            bank = db.execute("SELECT * FROM question_sets WHERE id=? AND user_id=? AND status='ready'", (bank_id, user)).fetchone()
            if bank is None:
                raise PracticeError("题库不存在或无权访问。", 404)
            row = db.execute("SELECT id FROM practice_rounds WHERE bank_id=? AND user_id=?", (bank_id, user)).fetchone()
            if row:
                identifier = row[0]
            else:
                identifier = uuid.uuid4().hex
                db.execute("INSERT INTO practice_rounds VALUES(?,?,?,?,?,?)",
                           (identifier, bank_id, user, bank["questions"], bank["settings"], self.clock()))
        return self.packet(identifier, user)

    def owned(self, db, identifier, user):
        if not isinstance(identifier, str) or not re.fullmatch(r"[a-f0-9]{32}", identifier):
            raise PracticeError("练习编号无效。")
        row = db.execute("SELECT * FROM practice_rounds WHERE id=? AND user_id=?", (identifier, user)).fetchone()
        if row is None:
            raise PracticeError("练习不存在或无权访问。", 404)
        # Removing a library must not make its historical round publicly usable.
        if not db.execute("SELECT 1 FROM question_sets WHERE id=? AND user_id=? AND status='ready'", (row["bank_id"], user)).fetchone():
            raise PracticeError("原题库已删除。", 404)
        return row

    def packet(self, identifier, user):
        with self.banks.connect() as db:
            row = self.owned(db, identifier, user)
            questions = json.loads(row["questions"])
            answers = []
            for item in db.execute("SELECT * FROM practice_answers WHERE round_id=? ORDER BY idx", (identifier,)):
                grade = validate_grade(json.loads(item["grade"])) if item["grade"] and item["status"] == "graded" else None
                answers.append({"index": item["idx"], "answer": item["answer"], "status": item["status"],
                                "updated_at": item["updated_at"],
                                "grade": grade, "feedback": grade_text(grade) if grade else ""})
            graded = [a for a in answers if a["grade"]]
            complete = len(graded) == len(questions)
            return {"round_id": identifier, "bank_id": row["bank_id"], "question_count": len(questions),
                    "status": "completed" if complete else "in_progress", "answers": answers,
                    "score": math.floor(sum(a["grade"]["score"] for a in graded) / len(questions) + 0.5) if complete else None,
                    "completed_count": len(graded)}

    def claim(self, identifier, user, idx, answer):
        if not isinstance(answer, str) or not answer.strip() or len(answer) > 12000:
            raise PracticeError("请输入答案（最多 12000 个字符）。")
        answer = answer.strip()
        with self.banks.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = self.owned(db, identifier, user)
            questions = json.loads(row["questions"])
            if type(idx) is not int or not 0 <= idx < len(questions):
                raise PracticeError("题号无效。")
            previous = db.execute("SELECT * FROM practice_answers WHERE round_id=? AND idx=?", (identifier, idx)).fetchone()
            if previous and previous["status"] == "grading" and self.clock() - previous["updated_at"] < 90:
                raise PracticeError("此题正在批改，请稍后刷新或重试，不要重复提交。", 409)
            if previous and previous["status"] == "graded" and previous["answer"] == answer:
                return {"cached": validate_grade(json.loads(previous["grade"]))}
            token = uuid.uuid4().hex
            db.execute('''INSERT INTO practice_answers VALUES(?,?,?,'grading',?,?,NULL)
                ON CONFLICT(round_id,idx) DO UPDATE SET answer=excluded.answer,status='grading',
                claim=excluded.claim,updated_at=excluded.updated_at,grade=NULL''',
                       (identifier, idx, answer, token, self.clock()))
            return {"token": token, "question": questions[idx], "settings": json.loads(row["settings"]), "answer": answer}

    def finish(self, identifier, user, idx, token, grade, diagnosis=None):
        grade = validate_grade(grade)
        with self.banks.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            self.owned(db, identifier, user)
            now = self.clock()
            updated = db.execute("UPDATE practice_answers SET status='graded',grade=?,updated_at=? WHERE round_id=? AND idx=? AND claim=? AND status='grading'",
                                 (json.dumps(grade, ensure_ascii=False), now, identifier, idx, token))
            if updated.rowcount != 1:
                raise PracticeError("作答已更新，请刷新后查看最新结果。", 409)
            answer = db.execute("SELECT answer FROM practice_answers WHERE round_id=? AND idx=?",
                                (identifier, idx)).fetchone()[0]
            log_attempt(db, identifier, idx, answer, grade, diagnosis, now, "practice")

    def fail(self, identifier, idx, token):
        with self.banks.connect() as db:
            db.execute("UPDATE practice_answers SET status='failed',updated_at=? WHERE round_id=? AND idx=? AND claim=? AND status='grading'",
                       (self.clock(), identifier, idx, token))

    def results(self, identifier, user):
        packet = self.packet(identifier, user)
        with self.banks.connect() as db:
            questions = json.loads(self.owned(db, identifier, user)["questions"])
        if packet["status"] != "completed":
            raise PracticeError("请先完成所有题目的批改。", 409)
        items = [{"index": a["index"], "question": questions[a["index"]], "student_answer": a["answer"],
                  "question_type": (re.search(r"\[(fill_blank|multiple_choice|short_answer)\]", questions[a["index"]]) or [None, "short_answer"])[1],
                  "verdict": a["grade"]["verdict"], "score": a["grade"]["score"],
                  "evaluation": a["feedback"], "feedback": a["feedback"]} for a in packet["answers"]]
        return packet, items
