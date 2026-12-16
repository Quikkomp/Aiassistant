"""Personal-practice APIs using stored questions and persisted, validated grades."""
import os
from flask import Blueprint, jsonify, request
from learning_contracts import validate_grade, grade_text
from practice_store import PracticeError


def make_practice_blueprint(store, agent_factory, user_factory):
    bp = Blueprint("practice", __name__)

    @bp.before_request
    def protect_origin():
        allowed = {request.host_url.rstrip('/'), 'https://' + request.host,
                   os.getenv('PUBLIC_BASE_URL', '').rstrip('/')}
        if request.method == 'POST' and request.headers.get('Origin') and request.headers['Origin'].rstrip('/') not in allowed:
            raise PracticeError("不允许的跨站作答请求。", 403)

    @bp.errorhandler(PracticeError)
    def error(exc):
        return jsonify(ok=False, msg=str(exc)), exc.status

    @bp.errorhandler(Exception)
    def unavailable(exc):
        return jsonify(ok=False, msg="练习服务暂时不可用，请稍后重试；已保存的作答不会被算成错误。"), 503

    @bp.route("/api/practice/banks/<bank_id>")
    def open_round(bank_id):
        return jsonify(ok=True, practice=store.ensure(bank_id, user_factory()))

    @bp.route("/api/practice/rounds/<identifier>/answers", methods=["POST"])
    def answer(identifier):
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            raise PracticeError("作答请求格式无效。")
        user, idx = user_factory(), data.get("index")
        claim = store.claim(identifier, user, idx, data.get("answer"))
        if "cached" in claim:
            grade = claim["cached"]
        else:
            try:
                grade = validate_grade(agent_factory().grade_answer(
                    question=claim["question"], student_answer=claim["answer"],
                    selected_docs=claim["settings"].get("selected_docs", [])))
                store.finish(identifier, user, idx, claim["token"], grade)
            except PracticeError:
                raise
            except Exception:
                store.fail(identifier, idx, claim["token"])
                raise PracticeError("批改失败，已保留答案但未标记完成，请重试。", 502)
        return jsonify(ok=True, grade=grade, result=grade_text(grade), reused="cached" in claim,
                       practice=store.packet(identifier, user))

    return bp
