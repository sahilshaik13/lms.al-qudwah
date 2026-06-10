"""Unit tests for quiz v1.0 grading and scoring."""

from types import SimpleNamespace
from uuid import uuid4

from app.services.quiz_service import compute_quiz_score, grade_answer


def _q(qtype: str, options: list[dict], points: int = 1, explanation: str | None = None):
    return SimpleNamespace(
        id=uuid4(),
        type=qtype,
        options=options,
        points=points,
        explanation=explanation,
    )


class TestGradeAnswer:
    def test_mcq_correct(self):
        q = _q("mcq", [{"id": "a", "text": "A", "is_correct": False}, {"id": "b", "text": "B", "is_correct": True}])
        assert grade_answer(q, "b") is True
        assert grade_answer(q, "a") is False

    def test_true_false(self):
        q = _q("true_false", [{"id": "true", "text": "True", "is_correct": True}, {"id": "false", "text": "False", "is_correct": False}])
        assert grade_answer(q, "true") is True


class TestComputeQuizScore:
    def test_equal_weight(self):
        questions = [
            _q("mcq", [{"id": "a", "text": "A", "is_correct": True}]),
            _q("mcq", [{"id": "b", "text": "B", "is_correct": True}]),
        ]
        answers = {str(questions[0].id): "a", str(questions[1].id): "wrong"}
        score, correct = compute_quiz_score(questions, answers)
        assert score == 50
        assert correct == 1

    def test_points_weighting(self):
        questions = [
            _q("mcq", [{"id": "a", "text": "A", "is_correct": True}], points=3),
            _q("mcq", [{"id": "b", "text": "B", "is_correct": True}], points=1),
        ]
        answers = {str(questions[0].id): "a", str(questions[1].id): "wrong"}
        score, correct = compute_quiz_score(questions, answers)
        assert score == 75
        assert correct == 1
