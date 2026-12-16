"""Actual practice APIs and SQLite, scripted models, never real accounts/AI."""
import ast
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import Mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "local_chat_site"))
from flask import Flask, session, request, jsonify
from learning_contracts import parse_paper, validate_grade, request_grade
from practice_store import PracticeStore, PracticeError
from practice_routes import make_practice_blueprint
from question_bank import BankStore
from question_quality import generate_reviewed_questions
from test_question_quality import ScriptedClient, verdict

PAPER = {"questions": [
    {"question_id": "q1", "type": "fill_blank", "stem": "一个边长为4的正方形，周长为____。", "options": [], "difficulty": "low"},
    {"question_id": "q2", "type": "short_answer", "stem": "解释周长的定义。", "options": [], "difficulty": "medium"}]}
GRADE = {"verdict": "partial", "score": 65, "explanation": "需要补充单位及推导。", "reference_answer": "16个长度单位。"}


class ContractTests(unittest.TestCase):
    def test_structured_generation_keeps_review_and_legacy_projection(self):
        raw = json.dumps(PAPER, ensure_ascii=False)
        client = ScriptedClient([raw, verdict(count=2)])
        result = generate_reviewed_questions(client, [{"role": "user", "content": "出2道题"}], {}, structured=True)
        self.assertEqual(result.records, PAPER["questions"])
        self.assertIn("Q1 [fill_blank]", result)
        self.assertNotIn("reference_answer", result)
        self.assertEqual(client.calls[0]["response_format"], {"type": "json_object"})

    def test_invalid_schema_and_truncated_or_answer_leaking_json_fail_closed(self):
        for raw in ('{"questions":', '{"questions":[]}', '[]', 'null'):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                parse_paper(raw)
        paper = json.loads(json.dumps(PAPER))
        paper["questions"][0]["answer"] = "16"
        with self.assertRaises(ValueError):
            parse_paper(json.dumps(paper))
        client = ScriptedClient(['{}'] * 3)
        with self.assertRaisesRegex(ValueError, 'JSON'):
            generate_reviewed_questions(client, [], {}, structured=True)

    def test_grade_schema_and_provider_failures_never_become_wrong_answers(self):
        self.assertEqual(validate_grade(GRADE)["score"], 65)
        for grade in ({**GRADE, "score": True}, {**GRADE, "score": float('nan')},
                      {**GRADE, "verdict": "correct"}, {**GRADE, "explanation": ""},
                      {**GRADE, "extra": 1}, {**GRADE, "score": -1}):
            with self.subTest(grade=grade), self.assertRaises(ValueError):
                validate_grade(grade)
        for response in ("Result: Correct", "{}", RuntimeError("PRIVATE_PROVIDER_TOKEN"),
                         (json.dumps(GRADE), "length")):
            with self.subTest(response=response), self.assertRaisesRegex(ValueError, "未标为完成"):
                request_grade(ScriptedClient([response]), "question", "answer")
        client = ScriptedClient([json.dumps(GRADE)])
        self.assertEqual(request_grade(client, "question", "answer"), GRADE)
        self.assertEqual(client.calls[0]["timeout"], 35)
        self.assertEqual(client.options, [{"max_retries": 0}])


class PracticeTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.banks = BankStore(str(Path(self.directory.name) / "practice.sqlite3"))
        self.bank_id = self.banks.reserve("alice", "练习", {"selected_docs": ["alice-notes.txt"]})
        self.bank = self.banks.finish(self.bank_id, "alice", parse_paper(json.dumps(PAPER)))
        self.now = 1000
        self.store = PracticeStore(self.banks, clock=lambda: self.now)
        self.round_id = self.store.ensure(self.bank_id, "alice")["round_id"]
        self.calls, self.fail = [], False
        owner = self
        class Agent:
            def grade_answer(self, **kwargs):
                owner.calls.append(kwargs)
                if owner.fail:
                    raise RuntimeError("PRIVATE_AI_ERROR")
                return GRADE.copy()
        self.app = Flask(__name__)
        self.app.secret_key = "isolated-test-secret"
        self.app.register_blueprint(make_practice_blueprint(self.store, Agent, lambda: session["user"]))
        self.client = self.app.test_client()
        with self.client.session_transaction() as values:
            values["user"] = "alice"

    def tearDown(self):
        self.directory.cleanup()

    def submit(self, idx=0, answer="16", **extra):
        return self.client.post(f"/api/practice/rounds/{self.round_id}/answers", json={"index": idx, "answer": answer, **extra})

    def test_created_immediately_persistent_and_server_owns_questions_marks(self):
        self.assertEqual(self.bank["practice_round_id"], self.round_id)
        self.assertEqual(self.bank["structured_questions"], PAPER["questions"])
        response = self.submit(question="FORGED QUESTION", score=100, selected_docs=["bob.txt"])
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["grade"]["score"], 65)
        self.assertEqual(self.calls[0]["question"], self.bank["questions"][0])
        self.assertEqual(self.calls[0]["selected_docs"], ["alice-notes.txt"])
        self.assertEqual(self.submit(idx=1).json["practice"]["score"], 65)
        reopened = PracticeStore(BankStore(self.banks.path)).packet(self.round_id, "alice")
        self.assertEqual(reopened["status"], "completed")
        self.assertEqual(reopened["answers"][0]["answer"], "16")
        self.assertEqual(reopened["score"], 65)
        packet, items = self.store.results(self.round_id, "alice")
        self.assertEqual(len([i for i in items if i["verdict"] in {"partial", "wrong"}]), 2)

    def test_duplicate_requests_are_cached_but_modified_answers_can_be_retried(self):
        self.assertEqual(self.submit().status_code, 200)
        self.assertEqual(self.submit().status_code, 200)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.submit(answer="different answer").status_code, 200)
        self.assertEqual(len(self.calls), 2)

    def test_failed_ai_preserves_input_without_marking_complete(self):
        self.fail = True
        response = self.submit()
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("PRIVATE_AI_ERROR", response.text)
        packet = self.store.packet(self.round_id, "alice")
        self.assertEqual(packet["completed_count"], 0)
        self.assertIsNone(packet["score"])
        self.assertEqual(packet["answers"][0]["answer"], "16")
        self.fail = False
        self.assertEqual(self.submit().status_code, 200)

    def test_claim_is_atomic_expired_requests_cannot_overwrite_newer_answer(self):
        first = self.store.claim(self.round_id, "alice", 0, "first")
        with self.assertRaises(PracticeError):
            self.store.claim(self.round_id, "alice", 0, "second")
        self.now += 91
        second = self.store.claim(self.round_id, "alice", 0, "second")
        with self.assertRaises(PracticeError):
            self.store.finish(self.round_id, "alice", 0, first["token"], GRADE)
        self.store.finish(self.round_id, "alice", 0, second["token"], GRADE)
        self.assertEqual(self.store.packet(self.round_id, "alice")["answers"][0]["answer"], "second")

    def test_invalid_input_foreign_user_and_origin_are_rejected(self):
        for idx in (True, -1, 2, "0", None):
            self.assertEqual(self.submit(idx=idx).status_code, 400)
        self.assertEqual(self.submit(answer="").status_code, 400)
        response = self.client.post(f"/api/practice/rounds/{self.round_id}/answers",
                                    json={"index": 0, "answer": "16"}, headers={"Origin": "https://evil.invalid"})
        self.assertEqual(response.status_code, 403)
        with self.client.session_transaction() as values:
            values["user"] = "bob"
        self.assertEqual(self.submit().status_code, 404)
        self.assertEqual(self.client.get(f"/api/practice/banks/{self.bank_id}").status_code, 404)
        self.assertEqual(self.calls, [])

    def test_actual_feedback_route_uses_server_marks_and_rejects_incomplete_rounds(self):
        # Execute the real route without importing app.py's external services.
        tree = ast.parse((ROOT / 'local_chat_site/app.py').read_text(encoding='utf-8-sig'))
        endpoint = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'exam_feedback')
        mirror = Mock(return_value=19)
        report = Mock(return_value='reviewed feedback')
        class Agent:
            summarize_wrong_questions = staticmethod(report)
        namespace = dict(app=self.app, request=request, jsonify=jsonify,
                         practice_store=self.store, PracticeError=PracticeError,
                         get_current_user_id=lambda: session['user'],
                         get_rag_agent_for_current_user=Agent, save_round_to_db=mirror)
        exec(compile(ast.Module(body=[endpoint], type_ignores=[]), 'actual_feedback_route', 'exec'), namespace)
        payload = {'practice_round_id': self.round_id, 'round_score': 100, 'all_items': [], 'wrong_items': []}
        self.assertEqual(self.client.post('/api/exam_feedback', json=payload).status_code, 409)
        report.assert_not_called(); mirror.assert_not_called()
        self.submit(); self.submit(idx=1)
        report.side_effect = RuntimeError('offline')
        self.assertEqual(self.client.post('/api/exam_feedback', json=payload).status_code, 500)
        mirror.assert_not_called()
        report.side_effect = None
        response = self.client.post('/api/exam_feedback', json=payload)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(mirror.call_args.kwargs['round_score'], 65)
        self.assertEqual(len(report.call_args.args[0]), 2)
        self.assertTrue(all(item['verdict'] == 'partial' for item in report.call_args.args[0]))
        self.assertEqual(mirror.call_args.kwargs['all_items'][0]['question_type'], 'fill_blank')
        with self.client.session_transaction() as values:
            values['user'] = 'bob'
        self.assertEqual(self.client.post('/api/exam_feedback', json=payload).status_code, 404)

    def test_old_database_migrates_without_replacing_existing_progress(self):
        path = str(Path(self.directory.name) / 'legacy.sqlite3')
        with sqlite3.connect(path) as db:
            db.execute('''CREATE TABLE question_sets (
                id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL,
                status TEXT NOT NULL, created_at TEXT NOT NULL, reply TEXT NOT NULL DEFAULT '',
                questions TEXT NOT NULL DEFAULT '[]', settings TEXT NOT NULL DEFAULT '{}',
                progress TEXT NOT NULL DEFAULT '{}', version INTEGER NOT NULL DEFAULT 0)''')
            db.execute("INSERT INTO question_sets VALUES(?,?,?,'ready',?,?,?,?,?,?)",
                       ('legacy', 'alice', 'old set', '2026-10-01', 'Q1 [short_answer]\nExplain.',
                        json.dumps(['Q1 [short_answer]\nExplain.']), '{}', '{"questionAnswers":["old answer"]}', 3))
        db.close()
        migrated = BankStore(path)
        old = migrated.list('alice')[0]
        self.assertEqual(old['progress']['questionAnswers'], ['old answer'])
        self.assertEqual(old['structured_questions'], [])
        self.assertEqual(old['version'], 3)
        packet = PracticeStore(migrated).ensure('legacy', 'alice')
        self.assertEqual(packet['completed_count'], 0)
        self.assertEqual(BankStore(path).list('alice')[0]['progress'], old['progress'])


if __name__ == "__main__":
    unittest.main()
