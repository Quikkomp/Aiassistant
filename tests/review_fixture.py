"""Isolated browser fixture using the real personal review routes, no live AI."""
import time
from exam_fixture import app, session, bank_store, make_server, json
from practice_store import PracticeStore
from practice_routes import make_practice_blueprint


class Grader:
    def grade_answer(self, **params):
        choice = "multiple_choice" in params["question"]
        expected = "A" if choice else "-1"
        correct = params["student_answer"] == expected
        return dict(verdict="correct" if correct else "wrong", score=100 if correct else 0,
                    explanation="由顶点式可得顶点坐标为 (3, 5)。" if choice else
                    "配方得到 \\(f(x)=(x-2)^2-1\\)。当 \\(x=2\\) 时，函数在给定区间内取得最小值 \\(-1\\)。",
                    reference_answer=expected)


store = PracticeStore(bank_store)
app.register_blueprint(make_practice_blueprint(store, Grader, lambda: session["auth_user_id"]))


def seed():
    items = [
        ("已知函数 \\(f(x)=x^2-4x+3\\)，求它在区间 \\([0,3]\\) 上的最小值。", "二次函数的最值", "method", [0, 50, 0]),
        ("直线 \\(y=2x+1\\) 与直线 \\(y=-x+7\\) 的交点坐标为 ____。", "一次函数与方程", "calculation", [0, 60]),
        ("抛物线 \\(y=(x-3)^2+5\\) 的顶点坐标是？\nA) (3, 5)\nB) (-3, 5)\nC) (5, 3)\nD) (3, -5)", "二次函数的最值", "concept", [0]),
        ("函数 \\(y=\\sqrt{2x-3}\\) 的自变量取值范围是 ____。", "函数的定义域", "concept", [0]),
        ("当 \\(x\\) 在区间内增大时，如何根据图像判断函数的单调性？", "函数的单调性", "expression", [80]),
        ("已知函数的图像过点 (1, 3) 和 (2, 5)，求一次函数表达式。", "一次函数与方程", "method", [0, 100]),
        ("求函数 \\(f(x)=(x-1)^2+4\\) 的最小值。", "二次函数的最值", "calculation", [0, 100]),
        ("若 \\(y=1/x\\)，写出定义域。", "函数的定义域", "concept", [0, 100, 100, 100, 100]),
    ]
    bank = bank_store.reserve("Teacher", "九年级数学 · 函数综合练习", {})
    text = "\n\n".join("Q%d [%s]\n%s" % (i + 1, "multiple_choice" if i == 2 else "short_answer", q[0])
                       for i, q in enumerate(items))
    rid = bank_store.finish(bank, "Teacher", text)["practice_round_id"]
    for idx, (_, topic, cause, scores) in enumerate(items):
        for j, score in enumerate(scores):
            at = time.time() - (len(scores)-j-1)*8*86400 - (24-idx)*500
            learner = PracticeStore(bank_store, clock=lambda: at)
            claim = learner.claim(rid, "Teacher", idx, ["3", "x = 2", "0", "4", "答案"][j])
            grade = dict(verdict="correct" if score==100 else "partial" if score else "wrong",
                         score=score, explanation="配方得到 \\(f(x)=(x-2)^2-1\\)，顶点横坐标 2 在给定区间内，不能只比较端点。",
                         reference_answer="\\(-1\\)")
            learner.finish(rid, "Teacher", idx, claim["token"], grade,
                           dict(topic=topic,cause=cause,hint="先检查顶点是否在区间内，再比较顶点和两个端点的函数值。"))


if __name__ == "__main__":
    seed()
    server = make_server("127.0.0.1", 0, app, threaded=True)
    print(json.dumps({"port": server.server_port}), flush=True)
    server.serve_forever()
