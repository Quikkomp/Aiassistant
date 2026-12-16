"""Template API exercised with synthetic FAISS results and deterministic model responses."""
import json
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tmp/exam-test-deps"))
sys.path.insert(0, str(ROOT / "local_chat_site"))
from flask import Flask
from exam_store import ExamStore
from question_bank import BankStore
from exam_routes import make_exam_blueprint
from paper_templates import slots


def response(questions):
    return SimpleNamespace(choices=[SimpleNamespace(
        message=SimpleNamespace(content=json.dumps({"questions": questions}, ensure_ascii=False)))])


class Templates(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.store = ExamStore(str(Path(work.name) / "test.sqlite3"))
        self.create = Mock()
        self.search = Mock(return_value=[
            SimpleNamespace(metadata={"source": "other.pdf"}, page_content="不相关的内容"),
            SimpleNamespace(metadata={"source": "秋天.pdf"}, page_content="稻谷金黄，瓜果飘香。"),
        ])
        agent = SimpleNamespace(db=SimpleNamespace(index=SimpleNamespace(ntotal=130), similarity_search=self.search),
                                client=SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=self.create))))
        app = Flask(__name__)
        app.secret_key = 'testing'
        app.testing = True
        self.banks = BankStore(str(Path(work.name) / 'banks.sqlite3'))
        app.register_blueprint(make_exam_blueprint(self.store, self.banks, lambda: agent,
                                                  material_files=lambda: ['秋天.pdf', 'other.pdf']))
        self.client = app.test_client()
        with self.client.session_transaction() as sess:
            sess.update(auth_user_id='teacher1', auth_role='teacher', username='teacher')
        self.base = '/api/paper_templates'
        self.input = dict(subject='cn', grade=3, selected_docs=['秋天.pdf'], topic='秋天的景物', indices=[1])

    def test_catalog(self):
        plans = self.client.get(self.base).get_json()['templates']
        self.assertEqual(len({(p['subject'],p['grade']) for p in plans}), 36)
        self.assertEqual(len({p['source']['url'] for p in plans}), 36)
        self.assertEqual({p['source']['region'] for p in plans}, {'江苏', '浙江', '上海'})
        self.assertEqual(len({json.dumps(p['sections']) for p in plans}), 36)
        for plan in plans:
            self.assertTrue(plan['source']['url'].startswith('https://'))
            self.assertTrue(plan['source']['outline'])
            self.assertTrue(0 < len(slots(plan)) <= 50)
            self.assertEqual(sum(points for _, points in slots(plan)), plan['total'])
            self.assertTrue(all(points > 0 for _, points in slots(plan)))
        self.assertEqual([p['total'] for p in plans if p['grade']==12], [150,150,115])
        self.assertEqual([len(s['points']) for s in plans[-2]['sections']], [12,4,5])

    def test_draft_uses_server_plan_not_client_marks_or_source(self):
        plan = self.client.get(self.base).get_json()['templates'][-2]
        def question(i, section):
            if section['type'] == 'fill_blank':
                return f'若 x 等于 {i}，则 x 加二的值为 ____。'
            if section['type'] == 'multiple_choice':
                return f'计算 {i} 除以 4 的余数。\nA. 0\nB. 1\nC. 2\nD. 3'
            return f'说明 {i} 的平方与其本身之差为什么为偶数。'
        texts = [question(i,s) for i,(s,_) in enumerate(slots(plan), 1)]
        data = dict(grade=12, subject='math', title='函数试卷', total=25, source={}, questions=texts)
        r = self.client.post(self.base+'/drafts',json=data)
        self.assertEqual(r.status_code,200,r.get_json())
        draft = r.get_json()['exam']
        self.assertEqual(draft['paper_template'],plan)
        self.assertEqual(sum(q['points'] for q in draft['questions']),150)
        self.assertIn('150 分',draft['description'])

    def test_generated_question_uses_selected_source_and_retries_wrong_type(self):
        q = dict(question_id="q1", type="fill_blank", stem="把词语补充完整：瓜果飘____。", difficulty="low", options=[])
        self.create.side_effect = [
            response([dict(q,type='short_answer',stem='描写秋天的景物。')]),
            response([q]),
            response([dict(index=1, valid=True, issues=[], reason='', reference_answer='香')])]
        r = self.client.post(self.base+'/generate', json=self.input)
        self.assertEqual(r.get_json()['questions'], [q['stem']])
        self.assertEqual(self.create.call_count, 3)
        scope = json.loads(self.create.call_args_list[0].kwargs['messages'][1]['content'])
        self.assertEqual(scope['topic'], '秋天的景物')
        self.assertEqual(scope['selected_materials'], [dict(source='秋天.pdf',content='稻谷金黄，瓜果飘香。')])
        self.assertEqual(scope['ordered_questions'][0]['points'], 6)
        self.assertEqual(self.search.call_args.kwargs['filter'], {'source':['秋天.pdf']})
        self.assertEqual(self.store.catalog('teacher1')['owned'], [])

    def test_followup_batch_uses_section_position_and_earlier_prompts(self):
        q = dict(question_id='q1', type='fill_blank', stem='若 5x=25，则 x=____。', difficulty='low', options=[])
        self.create.side_effect = [
            response([q]),
            response([dict(index=1,valid=True,issues=[],reason='',reference_answer='5')])]
        data = dict(grade=12,subject='math',topic='函数',indices=[8],previous=['已知一次函数，求截距。'])
        result = self.client.post(self.base+'/generate',json=data)
        self.assertEqual(result.get_json()['questions'],[q['stem']])
        scope = json.loads(self.create.call_args_list[0].kwargs['messages'][1]['content'])
        self.assertEqual(scope['avoid_repeating'],data['previous'])
        target = scope['ordered_questions'][0]
        self.assertEqual((target['position_in_section'],target['section_size'],target['points']),(9,12,5))
        for previous in ('invalid', ['x'*241], ['x']*21):
            bad = self.client.post(self.base+'/generate',json=dict(data,previous=previous))
            self.assertEqual(bad.status_code,400)

    def test_missing_or_unavailable_material_never_falls_back_to_all(self):
        for field, value, code in [('selected_docs',['../other.pdf'],404),('indices',[10],400),
                                   ('grade',True,400),('indices',[0,0],400),('subject','xyz',400)]:
            r = self.client.post(self.base+'/generate',json={**self.input,field:value})
            self.assertEqual(r.status_code,code)
        self.search.return_value=[]
        self.assertEqual(self.client.post(self.base+'/generate',json=self.input).status_code,409)
        self.create.assert_not_called()

    def test_derive_topics_only_from_own_bank(self):
        for owner in ('other', 'teacher1'):
            bank = self.banks.reserve(owner, '修辞手法', {})
            self.banks.finish(bank, owner, 'Q1 [short_answer]\n请写一句比喻句。')
            payload = dict(grade=3, subject='cn', indices=[9], bank_id=bank)
            if owner == 'other':
                self.assertEqual(self.client.post(self.base+'/generate', json=payload).status_code, 404)
                self.create.assert_not_called()
        stem = '观察你熟悉的植物，运用比喻写清它的特点，题目自拟，写250字左右。'
        self.create.side_effect = [
            response([dict(question_id='a', type='short_answer', stem=stem, difficulty='medium', options=[])]),
            response([dict(index=1, valid=True, issues=[], reason='', reference_answer='有恰当比喻，能体现植物特征。')])]
        result = self.client.post(self.base+'/generate', json=payload)
        self.assertEqual(result.get_json()['questions'], [stem])
        scope = json.loads(self.create.call_args_list[0].kwargs['messages'][1]['content'])
        self.assertIn('请写一句比喻句', scope['topic_examples'][0])
        self.assertEqual(scope['ordered_questions'][0]['section'], '习作')
        self.search.assert_not_called()

    def test_invalid_draft_and_student_blocked(self):
        malformed = dict(self.input,title='课堂检测',questions=['题干']*10)
        self.assertEqual(self.client.post(self.base+'/drafts',json=malformed).status_code,400)
        self.assertEqual(self.store.catalog('teacher1')['owned'],[])
        with self.client.session_transaction() as sess:
            sess['auth_role']='student'
        for path in ['/generate','/drafts']:
            self.assertEqual(self.client.post(self.base+path,json=malformed).status_code,403)
        self.create.assert_not_called()
