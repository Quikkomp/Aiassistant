"""Regression tests for the account-scoped review ledger and spaced retrieval."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "local_chat_site"))
from flask import Flask
from learning_contracts import request_grade
from question_bank import BankStore
from practice_store import PracticeStore
from practice_routes import make_practice_blueprint
from test_question_quality import ScriptedClient


BASE = "/api/practice/review"
PARTIAL = dict(verdict="partial", score=65, explanation="缺少单位。", reference_answer="16 厘米")
CORRECT = dict(PARTIAL, verdict="correct", score=100)
WRONG = dict(PARTIAL, verdict="wrong", score=0)
DIAGNOSIS = dict(topic="周长", cause="expression", hint="检查单位。")


class ReviewTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.banks = BankStore(str(Path(folder.name) / "test.db"))
        self.bank = self.banks.reserve("a", "长度", {"selected_docs":["note.txt"]})
        self.rid = self.banks.finish(self.bank, "a", "Q1 [fill_blank]\n边长为4厘米，正方形周长为____。\n\nQ2 [short_answer]\n周长的定义？")["practice_round_id"]
        self.now, self.user = 1000000, "a"
        self.store = PracticeStore(self.banks, clock=lambda:self.now)
        self.calls, self.result = [], dict(PARTIAL, diagnosis=DIAGNOSIS)
        app = Flask(__name__)
        app.register_blueprint(make_practice_blueprint(self.store, lambda:self, lambda:self.user))
        self.client = app.test_client()
        self.url = BASE + "/" + self.rid + "/0"

    def grade_answer(self, **kwargs):
        self.calls.append(kwargs)
        if callable(self.result):
            return self.result()
        return self.result

    def submit(self, answer="16", index=0):
        return self.client.post("/api/practice/rounds/" + self.rid + "/answers",
                                json=dict(answer=answer, index=index))

    def rows(self):
        resp = self.client.get(BASE)
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.cache_control.no_store)
        return resp.json["items"]

    def retry(self, **kwargs):
        payload = {"revision":self.rows()[0]["revision"], "answer":"16 厘米", **kwargs}
        return self.client.post(self.url+"/answers", json=payload)

    def test_optional_diagnosis_does_not_change_strict_grading(self):
        def ask(info):
            client = ScriptedClient([json.dumps(dict(PARTIAL, diagnosis=info))])
            return request_grade(client,"Q","answer",include_review=True)
        self.assertEqual(ask(DIAGNOSIS), dict(PARTIAL, diagnosis=DIAGNOSIS))
        self.assertEqual(ask({"cause": [], "topic":"a"*49, "hint":None}), dict(PARTIAL, diagnosis={}))
        with self.assertRaises(ValueError):
            request_grade(ScriptedClient([json.dumps(dict(PARTIAL, diagnosis={}))]),"Q","answer")

    def test_only_successful_grades_count_and_identical_submissions_do_not_inflate(self):
        self.result = CORRECT
        self.submit(index=1)
        self.assertEqual(self.rows(), [])
        self.assertEqual(self.client.get(self.url[:-1]+"1").status_code,404)
        self.result = dict(PARTIAL, diagnosis=DIAGNOSIS)
        self.assertEqual(self.submit().json["grade"], PARTIAL)
        self.assertTrue(self.submit().json["reused"])
        row, = self.rows()
        self.assertEqual((row["misses"], row["score"], row["cause"], row["topic"]), (1,65,"expression","周长"))
        self.result = {}
        self.assertEqual(self.submit("17").status_code, 502)
        self.assertEqual(self.rows(), [row])
        self.result = WRONG
        self.submit("18")
        row, = self.rows()
        self.assertEqual((row["misses"],row["recent"]), (2,[65,0]))
        self.assertEqual(self.client.get(self.url).json["history"][1]["hint"],DIAGNOSIS["hint"])

    def test_review_never_overwrites_practice_and_needs_spaced_success(self):
        self.submit()
        before = self.store.packet(self.rid, self.user)
        self.result = CORRECT
        for n, days in enumerate((1,3,7)):
            self.assertTrue(self.rows()[0]["due"])
            result = self.retry(question="spoof", selected_docs=["x"], score=0)
            self.assertEqual(result.status_code,200)
            self.assertEqual(result.json["due_at"],self.now+days*86400)
            self.assertEqual(result.json["stage"],n+1)
            self.assertIn("边长",self.calls[-1]["question"])
            self.assertEqual(self.calls[-1]["selected_docs"],["note.txt"])
            self.assertTrue(self.calls[-1]["include_review"])
            row, = self.rows()
            self.assertEqual(row["due_at"], self.now+days*86400)
            self.assertEqual(row["stage"], n+1)
            self.assertFalse(row["due"])
            self.now += days*86400 - 1
            self.retry()
            self.assertEqual(self.rows()[0]["due_at"],self.now+1)
            self.now += 1
        self.retry()
        self.assertIsNone(self.rows()[0]["due_at"])
        self.result = PARTIAL
        self.retry()
        self.assertTrue(self.rows()[0]["due"])
        self.assertEqual(self.rows()[0]["stage"],0)
        self.assertEqual(before,self.store.packet(self.rid, self.user))

    def test_ownership_edits_and_delete(self):
        self.submit()
        notes = dict(topic="正方形",cause="reading",note="别漏单位")
        self.assertEqual(self.client.post(self.url+"/notes",json=notes).status_code,200)
        self.assertEqual(self.client.get(self.url).json["notes"],notes)
        row, = self.rows()
        self.assertEqual((row["topic"],row["cause"]),("正方形","reading"))
        self.assertEqual(self.client.post(self.url+"/notes",json={"cause":"fake"}).status_code,400)
        self.assertEqual(self.client.post(self.url+"/notes",json={"note":"a"*601}).status_code,400)
        self.assertEqual(self.client.post(self.url+"/notes",json=notes,headers={"Origin":"https://other.test"}).status_code,403)
        self.user = "b"
        self.assertEqual(self.rows(),[])
        self.assertEqual(self.client.get(self.url).status_code,404)
        self.assertEqual(self.client.post(self.url+"/notes",json=notes).status_code,404)
        self.assertEqual(self.client.post(self.url+"/answers",json=dict(revision=row["revision"],answer="x")).status_code,404)
        self.assertEqual(len(self.calls),1)
        self.user = "a"
        self.banks.delete(self.bank,"a")
        self.assertEqual(self.rows(),[])
        self.assertEqual(self.client.get(self.url).status_code,404)
        with self.banks.connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM practice_attempts").fetchone()[0],0)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM review_notes").fetchone()[0],0)

    def test_invalid_failed_concurrent_and_stale_retries(self):
        self.submit()
        row, = self.rows()
        for invalid in (dict(revision=True),dict(answer=" "),dict(answer="a"*12001)):
            self.assertEqual(self.retry(**invalid).status_code,400)
        self.result = {}
        self.assertEqual(self.retry().status_code,502)
        self.assertEqual(self.rows(),[row])
        def concurrent():
            self.nested = self.retry().status_code
            return CORRECT
        self.result = concurrent
        self.assertEqual(self.retry().status_code,200)
        self.assertEqual(self.nested,409)
        self.assertEqual(self.retry(revision=row["revision"]).status_code,409)
        self.assertEqual(self.rows()[0]["attempts"],2)
        self.assertEqual(len(self.calls),3)

    def test_migration_imports_old_grade_only_once(self):
        self.submit()
        # Reproduce the schema before the review system existed.
        with self.banks.connect() as db:
            db.execute("DROP TRIGGER delete_bank_reviews")
            db.execute("DROP TABLE practice_attempts")
            db.execute("DROP TABLE review_notes")
            db.execute("DROP TABLE review_claims")
        for _ in range(2):
            PracticeStore(self.banks)
        row, = self.rows()
        self.assertEqual((row["topic"], row["cause"], row["score"], row["attempts"]),("", "unknown",65,1))
        self.assertEqual(self.client.get(self.url).json["history"][0]["answer"],"16")

    def test_late_review_cannot_replace_a_new_practice_mark(self):
        self.submit()
        def newer_practice():
            claim = self.store.claim(self.rid, "a", 0, "16 cm")
            self.store.finish(self.rid,"a",0,claim["token"],CORRECT)
            return WRONG
        self.result = newer_practice
        self.assertEqual(self.retry().status_code,409)
        row, = self.rows()
        self.assertEqual(row["recent"],[65,100])
        self.assertFalse(row["due"])
        self.result = dict(PARTIAL, diagnosis=DIAGNOSIS)
        self.assertEqual(self.retry().json["hint"],DIAGNOSIS["hint"])
        self.assertTrue(self.rows()[0]["due"])
