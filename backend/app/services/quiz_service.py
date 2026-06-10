"""Quiz CRUD, student take/submit, auto-grading — one quiz per module (section)."""

from __future__ import annotations

import uuid
from datetime import date, datetime, timezone
from typing import Any, Optional
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.course import Course, Lesson, Section
from app.models.enrollment import Enrollment, Progress
from app.models.learning_activity import LearningActivity
from app.models.quiz import Quiz, QuizAttempt, QuizQuestion
from app.schemas.quiz import (
    QuizAdminResponse,
    QuizAnswerReview,
    QuizLockedLesson,
    QuizOptionInput,
    QuizOptionStudent,
    QuizQuestionAdmin,
    QuizQuestionInput,
    QuizQuestionStudent,
    QuizStudentResponse,
    QuizSubmitInput,
    QuizSubmitResponse,
    QuizUpsertInput,
)
from app.services.notification_service import create_notification

TRUE_FALSE_OPTIONS = [
    {"id": "true", "text": "True", "is_correct": True},
    {"id": "false", "text": "False", "is_correct": False},
]


def _section_in_course(db: Session, course_id: UUID, section_id: UUID) -> Optional[Section]:
    return (
        db.query(Section)
        .filter(Section.id == section_id, Section.course_id == course_id)
        .first()
    )


def _lesson_in_course(db: Session, course_id: UUID, lesson_id: UUID) -> Optional[Lesson]:
    return (
        db.query(Lesson)
        .join(Section, Lesson.section_id == Section.id)
        .filter(Lesson.id == lesson_id, Section.course_id == course_id)
        .first()
    )


def _last_lesson_in_section(db: Session, section_id: UUID) -> Optional[Lesson]:
    return (
        db.query(Lesson)
        .filter(Lesson.section_id == section_id)
        .order_by(Lesson.order_index.desc())
        .first()
    )


def _verify_instructor(db: Session, course_id: UUID, instructor_id: UUID) -> Course:
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    if course.instructor_id != instructor_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")
    return course


def _validate_trigger_lesson(
    db: Session, course_id: UUID, section_id: UUID, lesson_id: Optional[UUID]
) -> None:
    if lesson_id is None:
        return
    lesson = _lesson_in_course(db, course_id, lesson_id)
    if not lesson or lesson.section_id != section_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Quiz unlock lesson must belong to this module",
        )


def _validate_question_lesson(
    db: Session, course_id: UUID, section_id: UUID, lesson_id: Optional[UUID]
) -> None:
    if lesson_id is None:
        return
    lesson = _lesson_in_course(db, course_id, lesson_id)
    if not lesson or lesson.section_id != section_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Each quiz question must be assigned to a lesson in this module",
        )


def _default_question_lesson_id(db: Session, section_id: UUID) -> Optional[UUID]:
    last = _last_lesson_in_section(db, section_id)
    return last.id if last else None


def _student_completed_lesson(
    db: Session, enrollment_id: UUID, lesson_id: Optional[UUID]
) -> bool:
    if lesson_id is None:
        return True
    progress = (
        db.query(Progress)
        .filter(
            Progress.enrollment_id == enrollment_id,
            Progress.lesson_id == lesson_id,
            Progress.is_completed.is_(True),
        )
        .first()
    )
    return progress is not None


def _partition_questions_for_student(
    db: Session,
    enrollment_id: UUID,
    questions: list[QuizQuestion],
) -> tuple[list[QuizQuestion], list[QuizLockedLesson]]:
    unlocked: list[QuizQuestion] = []
    locked_counts: dict[UUID, dict[str, Any]] = {}

    for question in questions:
        lesson_id = question.lesson_id
        if _student_completed_lesson(db, enrollment_id, lesson_id):
            unlocked.append(question)
            continue

        if lesson_id is None:
            unlocked.append(question)
            continue

        lesson = db.query(Lesson).filter(Lesson.id == lesson_id).first()
        if lesson_id not in locked_counts:
            locked_counts[lesson_id] = {
                "lesson_id": lesson_id,
                "lesson_title": lesson.title if lesson else "Lesson",
                "question_count": 0,
            }
        locked_counts[lesson_id]["question_count"] += 1

    locked_lessons = [
        QuizLockedLesson(**row)
        for row in sorted(
            locked_counts.values(),
            key=lambda item: str(item["lesson_title"]),
        )
    ]
    return unlocked, locked_lessons


def _verify_enrolled(db: Session, student_id: UUID, course_id: UUID) -> Enrollment:
    enrollment = (
        db.query(Enrollment)
        .filter(Enrollment.student_id == student_id, Enrollment.course_id == course_id)
        .first()
    )
    if not enrollment:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not enrolled")
    return enrollment


def _normalize_options(q_in: QuizQuestionInput) -> list[dict[str, Any]] | None:
    if q_in.type == "true_false" and not q_in.options:
        return [dict(o) for o in TRUE_FALSE_OPTIONS]
    if q_in.options is None:
        return None
    return [o.model_dump() for o in q_in.options]


def _strip_correct_options(options: list[dict[str, Any]] | None) -> list[QuizOptionStudent]:
    if not options:
        return []
    return [QuizOptionStudent(id=str(o["id"]), text=str(o["text"])) for o in options]


def _correct_answer_label(question: QuizQuestion) -> Optional[str]:
    opts = question.options if isinstance(question.options, list) else []
    correct = next((o for o in opts if o.get("is_correct")), None)
    return str(correct.get("text", correct.get("id", ""))) if correct else None


def grade_answer(question: QuizQuestion, answer: Any) -> bool:
    opts = question.options if isinstance(question.options, list) else []
    correct_id = next((str(o["id"]) for o in opts if o.get("is_correct")), None)
    return correct_id is not None and str(answer) == correct_id


def compute_quiz_score(questions: list[QuizQuestion], answers: dict[str, Any]) -> tuple[int, int]:
    if not questions:
        return 0, 0
    total_points = sum(int(q.points or 1) for q in questions)
    earned = 0
    correct_count = 0
    for q in questions:
        ans = answers.get(str(q.id))
        if grade_answer(q, ans):
            correct_count += 1
            earned += int(q.points or 1)
    score = round((earned / total_points) * 100) if total_points else 0
    return score, correct_count


def _question_to_student(q: QuizQuestion) -> QuizQuestionStudent:
    opts = q.options if isinstance(q.options, list) else None
    return QuizQuestionStudent(
        id=q.id,
        question=q.question,
        type=q.type,
        options=_strip_correct_options(opts),
        points=int(q.points or 1),
        position=q.position,
        lesson_id=q.lesson_id,
    )


def _question_to_admin(q: QuizQuestion) -> QuizQuestionAdmin:
    opts = None
    if isinstance(q.options, list):
        opts = [QuizOptionInput(**o) for o in q.options]
    return QuizQuestionAdmin(
        id=q.id,
        question=q.question,
        type=q.type,
        options=opts,
        explanation=q.explanation,
        points=int(q.points or 1),
        position=q.position,
        lesson_id=q.lesson_id,
    )


def _record_quiz_pass_activity(db: Session, student_id: UUID) -> None:
    today = date.today()
    row = (
        db.query(LearningActivity)
        .filter(
            LearningActivity.student_id == student_id,
            LearningActivity.activity_date == today,
        )
        .first()
    )
    if row:
        row.quizzes_passed = int(row.quizzes_passed or 0) + 1
        return

    activity_insert = insert(LearningActivity).values(
        id=uuid.uuid4(),
        student_id=student_id,
        activity_date=today,
        quizzes_passed=1,
    )
    db.execute(
        activity_insert.on_conflict_do_update(
            index_elements=["student_id", "activity_date"],
            set_={"quizzes_passed": LearningActivity.quizzes_passed + 1},
        )
    )


def all_course_quizzes_passed(db: Session, student_id: UUID, course_id: UUID) -> bool:
    """Every module in the course that has a quiz must be passed by this student."""
    section_ids = [
        r[0]
        for r in (
            db.query(Section.id)
            .join(Quiz, Quiz.section_id == Section.id)
            .filter(Section.course_id == course_id)
            .all()
        )
    ]
    return all(student_passed_section_quiz(db, student_id, sid) for sid in section_ids)


def get_admin_quiz(
    db: Session, instructor_id: UUID, course_id: UUID, section_id: UUID
) -> QuizAdminResponse | None:
    _verify_instructor(db, course_id, instructor_id)
    if not _section_in_course(db, course_id, section_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found")

    quiz = db.query(Quiz).filter(Quiz.section_id == section_id).first()
    if not quiz:
        return None

    questions = (
        db.query(QuizQuestion)
        .filter(QuizQuestion.quiz_id == quiz.id)
        .order_by(QuizQuestion.position.asc())
        .all()
    )
    return QuizAdminResponse(
        id=quiz.id,
        section_id=quiz.section_id,
        title=quiz.title,
        pass_score=quiz.pass_score,
        attempts_allowed=quiz.attempts_allowed,
        show_answers=bool(quiz.show_answers),
        trigger_at_seconds=quiz.trigger_at_seconds,
        trigger_lesson_id=quiz.trigger_lesson_id,
        questions=[_question_to_admin(q) for q in questions],
    )


def upsert_admin_quiz(
    db: Session,
    instructor_id: UUID,
    course_id: UUID,
    section_id: UUID,
    payload: QuizUpsertInput,
) -> QuizAdminResponse:
    _verify_instructor(db, course_id, instructor_id)
    section = _section_in_course(db, course_id, section_id)
    if not section:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found")

    _validate_trigger_lesson(db, course_id, section_id, payload.trigger_lesson_id)

    quiz = db.query(Quiz).filter(Quiz.section_id == section_id).first()
    if not quiz:
        quiz = Quiz(
            section_id=section_id,
            title=payload.title,
            pass_score=payload.pass_score,
            attempts_allowed=payload.attempts_allowed,
            show_answers=payload.show_answers,
            trigger_at_seconds=payload.trigger_at_seconds,
            trigger_lesson_id=payload.trigger_lesson_id,
        )
        db.add(quiz)
        db.flush()
    else:
        quiz.title = payload.title
        quiz.pass_score = payload.pass_score
        quiz.attempts_allowed = payload.attempts_allowed
        quiz.show_answers = payload.show_answers
        quiz.trigger_at_seconds = payload.trigger_at_seconds
        quiz.trigger_lesson_id = payload.trigger_lesson_id

    existing_ids = {
        q.id
        for q in db.query(QuizQuestion).filter(QuizQuestion.quiz_id == quiz.id).all()
    }
    keep_ids: set[UUID] = set()

    default_lesson_id = _default_question_lesson_id(db, section_id)

    for idx, q_in in enumerate(payload.questions):
        options_json = _normalize_options(q_in)
        question_lesson_id = q_in.lesson_id or default_lesson_id
        _validate_question_lesson(db, course_id, section_id, question_lesson_id)

        if q_in.id and q_in.id in existing_ids:
            row = db.query(QuizQuestion).filter(QuizQuestion.id == q_in.id).first()
            if row:
                row.question = q_in.question
                row.type = q_in.type
                row.options = options_json
                row.explanation = q_in.explanation
                row.points = q_in.points
                row.position = q_in.position if q_in.position else idx
                row.lesson_id = question_lesson_id
                keep_ids.add(row.id)
                continue

        row = QuizQuestion(
            id=uuid.uuid4(),
            quiz_id=quiz.id,
            question=q_in.question,
            type=q_in.type,
            options=options_json,
            explanation=q_in.explanation,
            points=q_in.points,
            position=q_in.position if q_in.position else idx,
            lesson_id=question_lesson_id,
        )
        db.add(row)
        keep_ids.add(row.id)

    for qid in existing_ids - keep_ids:
        db.query(QuizQuestion).filter(QuizQuestion.id == qid).delete(synchronize_session=False)

    section.has_quiz = bool(payload.questions)
    db.commit()
    db.refresh(quiz)
    result = get_admin_quiz(db, instructor_id, course_id, section_id)
    assert result is not None
    return result


def delete_admin_quiz(
    db: Session, instructor_id: UUID, course_id: UUID, section_id: UUID
) -> None:
    _verify_instructor(db, course_id, instructor_id)
    section = _section_in_course(db, course_id, section_id)
    quiz = db.query(Quiz).filter(Quiz.section_id == section_id).first()
    if quiz:
        db.delete(quiz)
    if section:
        section.has_quiz = False
    db.commit()


def _attempt_stats(db: Session, quiz_id: UUID, student_id: UUID) -> tuple[int, Optional[int], bool]:
    attempts = (
        db.query(QuizAttempt)
        .filter(QuizAttempt.quiz_id == quiz_id, QuizAttempt.student_id == student_id)
        .all()
    )
    used = len(attempts)
    best = max((a.score or 0 for a in attempts), default=None)
    passed = any(a.passed for a in attempts)
    return used, best, passed


def get_student_quiz(
    db: Session, student_id: UUID, course_id: UUID, section_id: UUID
) -> QuizStudentResponse | None:
    enrollment = _verify_enrolled(db, student_id, course_id)
    if not _section_in_course(db, course_id, section_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found")

    quiz = db.query(Quiz).filter(Quiz.section_id == section_id).first()
    if not quiz:
        return None

    questions = (
        db.query(QuizQuestion)
        .filter(QuizQuestion.quiz_id == quiz.id)
        .order_by(QuizQuestion.position.asc())
        .all()
    )
    unlocked_questions, locked_lessons = _partition_questions_for_student(
        db, enrollment.id, questions
    )
    used, best, passed = _attempt_stats(db, quiz.id, student_id)

    return QuizStudentResponse(
        id=quiz.id,
        section_id=quiz.section_id,
        title=quiz.title,
        pass_score=quiz.pass_score,
        attempts_allowed=quiz.attempts_allowed,
        attempts_used=used,
        best_score=best,
        passed=passed,
        show_answers=bool(quiz.show_answers),
        trigger_at_seconds=quiz.trigger_at_seconds,
        trigger_lesson_id=quiz.trigger_lesson_id,
        questions=[_question_to_student(q) for q in unlocked_questions],
        locked_lessons=locked_lessons,
        all_questions_unlocked=len(locked_lessons) == 0,
    )


def _build_review(
    questions: list[QuizQuestion], answers: dict[str, Any]
) -> list[QuizAnswerReview]:
    review: list[QuizAnswerReview] = []
    for q in questions:
        ans = answers.get(str(q.id))
        review.append(
            QuizAnswerReview(
                question_id=q.id,
                correct=grade_answer(q, ans),
                your_answer=ans,
                correct_answer=_correct_answer_label(q),
                explanation=q.explanation,
            )
        )
    return review


def submit_student_quiz(
    db: Session,
    student_id: UUID,
    course_id: UUID,
    section_id: UUID,
    payload: QuizSubmitInput,
) -> tuple[QuizSubmitResponse, Optional[UUID]]:
    cert_job_id: Optional[UUID] = None
    enrollment = _verify_enrolled(db, student_id, course_id)
    section = _section_in_course(db, course_id, section_id)
    if not section:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found")

    quiz = db.query(Quiz).filter(Quiz.section_id == section_id).first()
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No quiz for this module")

    used, _, already_passed = _attempt_stats(db, quiz.id, student_id)
    if already_passed:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Quiz already passed")
    if used >= quiz.attempts_allowed:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No attempts remaining")

    questions = (
        db.query(QuizQuestion)
        .filter(QuizQuestion.quiz_id == quiz.id)
        .order_by(QuizQuestion.position.asc())
        .all()
    )
    if not questions:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Quiz has no questions")

    unlocked_questions, locked_lessons = _partition_questions_for_student(
        db, enrollment.id, questions
    )
    if locked_lessons:
        titles = ", ".join(item.lesson_title for item in locked_lessons)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Complete these lessons before submitting the module quiz: {titles}",
        )

    unlocked_ids = {str(q.id) for q in unlocked_questions}
    if set(payload.answers.keys()) != unlocked_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Answer every unlocked question before submitting",
        )

    score, correct = compute_quiz_score(questions, payload.answers)
    passed = score >= quiz.pass_score
    attempt_number = used + 1

    attempt = QuizAttempt(
        quiz_id=quiz.id,
        student_id=student_id,
        answers=payload.answers,
        score=score,
        passed=passed,
        attempt_number=attempt_number,
    )
    db.add(attempt)

    review: list[QuizAnswerReview] | None = None
    if passed:
        _record_quiz_pass_activity(db, student_id)
        create_notification(
            db,
            student_id,
            "quiz_result",
            "Module quiz passed!",
            f'You passed the quiz for module "{section.title}" with {score}%.',
        )
        if quiz.show_answers:
            review = _build_review(questions, payload.answers)

        from app.services.enrollment_service import recompute_enrollment_after_quiz

        cert_job_id = recompute_enrollment_after_quiz(db, enrollment)
    else:
        cert_job_id = None

    db.commit()

    response = QuizSubmitResponse(
        score=score,
        passed=passed,
        attempts_used=attempt_number,
        attempts_remaining=max(0, quiz.attempts_allowed - attempt_number),
        correct_count=correct,
        total_questions=len(questions),
        attempt_number=attempt_number,
        review=review if passed and quiz.show_answers else None,
    )
    return response, cert_job_id


def student_passed_section_quiz(db: Session, student_id: UUID, section_id: UUID) -> bool:
    """True if module has no quiz or student has passed."""
    quiz = db.query(Quiz).filter(Quiz.section_id == section_id).first()
    if not quiz:
        return True
    passed = (
        db.query(func.count(QuizAttempt.id))
        .filter(
            QuizAttempt.quiz_id == quiz.id,
            QuizAttempt.student_id == student_id,
            QuizAttempt.passed.is_(True),
        )
        .scalar()
        or 0
    )
    return passed > 0


def student_can_complete_lesson(db: Session, student_id: UUID, lesson_id: UUID) -> bool:
    """Students complete lessons first; module quiz unlocks after lesson completion."""
    return True
