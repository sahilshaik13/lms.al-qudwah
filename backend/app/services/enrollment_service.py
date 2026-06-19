from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from typing import List, Optional
from uuid import UUID
from datetime import datetime, timezone
from decimal import Decimal
from app.models.enrollment import Enrollment, Progress, EnrollmentStatus
from app.models.course import Course, Lesson, Section, CourseStatus
from app.schemas.enrollment import EnrollmentCreate, ProgressCreate
from app.services.analytics_cache_invalidate import invalidate_for_course
from app.services.quiz_service import all_course_quizzes_passed, student_can_complete_lesson
from fastapi import HTTPException, status


def _recompute_progress(db: Session, enrollment: Enrollment) -> None:
    """Recalculate enrollment.progress_percentage and completion status."""
    from app.models.quiz import Quiz, QuizAttempt

    lessons = (
        db.query(Lesson)
        .join(Section, Lesson.section_id == Section.id)
        .filter(Section.course_id == enrollment.course_id)
        .all()
    )
    progresses = (
        db.query(Progress)
        .filter(Progress.enrollment_id == enrollment.id)
        .all()
    )
    progress_map = {p.lesson_id: p for p in progresses}

    total_watched = 0
    total_video_duration = 0

    for lesson in lessons:
        dur = lesson.video_duration_seconds or 0
        total_video_duration += dur
        p = progress_map.get(lesson.id)
        if p:
            watch_dur = p.watch_duration_seconds or 0
            if dur > 0:
                total_watched += min(watch_dur, dur)
                # Auto-complete lesson if watch_duration >= 95% of video_duration
                if watch_dur >= dur * 0.95 and not p.is_completed:
                    p.is_completed = True
                    p.completed_at = datetime.now(timezone.utc)
            else:
                # If lesson has no video duration, mark it complete if they interacted with it
                if not p.is_completed:
                    p.is_completed = True
                    p.completed_at = datetime.now(timezone.utc)

    video_fraction = (total_watched / total_video_duration) if total_video_duration > 0 else 1.0

    has_quizzes = (
        db.query(Quiz)
        .join(Section, Quiz.section_id == Section.id)
        .filter(Section.course_id == enrollment.course_id)
        .first() is not None
    )

    if has_quizzes:
        total_quizzes = (
            db.query(func.count(Quiz.id))
            .join(Section, Quiz.section_id == Section.id)
            .filter(Section.course_id == enrollment.course_id)
            .scalar() or 1
        )
        passed_quizzes = (
            db.query(func.count(func.distinct(QuizAttempt.quiz_id)))
            .join(Quiz, QuizAttempt.quiz_id == Quiz.id)
            .join(Section, Quiz.section_id == Section.id)
            .filter(
                Section.course_id == enrollment.course_id,
                QuizAttempt.student_id == enrollment.student_id,
                QuizAttempt.passed.is_(True)
            )
            .scalar() or 0
        )
        quiz_fraction = passed_quizzes / total_quizzes
        pct = (video_fraction * 90) + (quiz_fraction * 10)
    else:
        pct = video_fraction * 100

    pct = round(pct, 2)
    enrollment.progress_percentage = Decimal(str(pct))

    if pct >= 99.5 and all_course_quizzes_passed(db, enrollment.student_id, enrollment.course_id):
        enrollment.status = EnrollmentStatus.COMPLETED.value
        if not enrollment.completed_at:
            enrollment.completed_at = datetime.now(timezone.utc)
    elif enrollment.status == EnrollmentStatus.COMPLETED.value and (
        pct < 99.5 or not all_course_quizzes_passed(db, enrollment.student_id, enrollment.course_id)
    ):
        enrollment.status = EnrollmentStatus.ACTIVE.value
        enrollment.completed_at = None


def _after_enrollment_progress(db: Session, enrollment: Enrollment) -> Optional[UUID]:
    """Side effects after progress recompute. Returns enrollment id if cert should be issued."""
    from app.models.certificate import Certificate
    from app.services.learning_activity_service import update_today_completion_snapshot

    update_today_completion_snapshot(db, enrollment.student_id)
    if enrollment.status != EnrollmentStatus.COMPLETED.value:
        return None

    existing = (
        db.query(Certificate)
        .filter(
            Certificate.student_id == enrollment.student_id,
            Certificate.course_id == enrollment.course_id,
        )
        .first()
    )
    if existing:
        return None
    return enrollment.id


def recompute_enrollment_after_quiz(db: Session, enrollment: Enrollment) -> Optional[UUID]:
    """Re-evaluate course completion when a student passes a module quiz."""
    _recompute_progress(db, enrollment)
    return _after_enrollment_progress(db, enrollment)


def get_student_enrollments(db: Session, student_id: UUID) -> List[Enrollment]:
    return (
        db.query(Enrollment)
        .options(
            joinedload(Enrollment.course),
            joinedload(Enrollment.last_lesson),
        )
        .filter(Enrollment.student_id == student_id)
        .order_by(Enrollment.enrollment_date.desc())
        .all()
    )


def enrollment_to_response(enrollment: Enrollment):
    from app.schemas.enrollment import EnrollmentResponse

    base = EnrollmentResponse.model_validate(enrollment)
    title = enrollment.last_lesson.title if enrollment.last_lesson else None
    return base.model_copy(update={"last_lesson_title": title})


def get_enrollment(db: Session, enrollment_id: UUID) -> Optional[Enrollment]:
    return (
        db.query(Enrollment)
        .options(joinedload(Enrollment.course))
        .filter(Enrollment.id == enrollment_id)
        .first()
    )


def get_student_enrollment_for_course(
    db: Session, student_id: UUID, course_id: UUID
) -> Optional[Enrollment]:
    return (
        db.query(Enrollment)
        .options(
            joinedload(Enrollment.course),
            joinedload(Enrollment.last_lesson),
        )
        .filter(
            Enrollment.student_id == student_id,
            Enrollment.course_id == course_id,
        )
        .first()
    )


def create_enrollment(
    db: Session,
    student_id: UUID,
    course_id: UUID,
    coupon_code: str | None = None,
) -> Enrollment:
    # Check if student already enrolled
    existing = get_student_enrollment_for_course(db, student_id, course_id)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Already enrolled in this course",
        )

    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found",
        )
    if course.status != CourseStatus.PUBLISHED.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Course is not available for enrollment",
        )

    from app.services.coupon_service import resolve_enrollment_price

    _, coupon = resolve_enrollment_price(db, course, coupon_code, student_id)

    db_enrollment = Enrollment(
        student_id=student_id,
        course_id=course_id,
        status=EnrollmentStatus.ACTIVE.value,
        coupon_id=coupon.id if coupon else None,
    )
    db.add(db_enrollment)
    db.commit()
    invalidate_for_course(db, course_id)
    refetched = get_student_enrollment_for_course(db, student_id, course_id)
    return refetched if refetched else db_enrollment


def get_enrollment_progress(db: Session, enrollment_id: UUID) -> List[Progress]:
    return (
        db.query(Progress)
        .filter(Progress.enrollment_id == enrollment_id)
        .all()
    )


def get_lesson_progress(
    db: Session, enrollment_id: UUID, lesson_id: UUID
) -> Optional[Progress]:
    return (
        db.query(Progress)
        .filter(
            Progress.enrollment_id == enrollment_id,
            Progress.lesson_id == lesson_id,
        )
        .first()
    )


def mark_lesson_complete(
    db: Session, enrollment_id: UUID, lesson_id: UUID
) -> tuple[Progress, Optional[UUID]]:
    enrollment = get_enrollment(db, enrollment_id)
    if not enrollment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Enrollment not found",
        )

    if not student_can_complete_lesson(db, enrollment.student_id, lesson_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pass the module quiz before marking this lesson complete",
        )

    progress = get_lesson_progress(db, enrollment_id, lesson_id)
    cert_job_id: Optional[UUID] = None

    if progress:
        if not progress.is_completed:
            from app.services.learning_activity_service import record_lesson_completed_today

            progress.is_completed = True
            progress.completed_at = datetime.now(timezone.utc)
            db.flush()
            record_lesson_completed_today(db, enrollment.student_id)
            _recompute_progress(db, enrollment)
            cert_job_id = _after_enrollment_progress(db, enrollment)
            db.commit()
            db.refresh(progress)
            invalidate_for_course(db, enrollment.course_id)
    else:
        from app.services.learning_activity_service import record_lesson_completed_today

        progress = Progress(
            enrollment_id=enrollment_id,
            lesson_id=lesson_id,
            is_completed=True,
            completed_at=datetime.now(timezone.utc),
        )
        db.add(progress)
        db.flush()
        record_lesson_completed_today(db, enrollment.student_id)
        _recompute_progress(db, enrollment)
        cert_job_id = _after_enrollment_progress(db, enrollment)
        db.commit()
        db.refresh(progress)
        invalidate_for_course(db, enrollment.course_id)

    return progress, cert_job_id


def get_course_students(db: Session, course_id: UUID) -> List[Enrollment]:
    return (
        db.query(Enrollment)
        .options(joinedload(Enrollment.student))
        .filter(Enrollment.course_id == course_id)
        .all()
    )


def unenroll_student_from_course(
    db: Session, course_id: UUID, student_id: UUID
) -> None:
    enrollment = (
        db.query(Enrollment)
        .filter(Enrollment.course_id == course_id, Enrollment.student_id == student_id)
        .first()
    )
    if not enrollment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Enrollment not found",
        )
    db.delete(enrollment)
    db.commit()
    invalidate_for_course(db, course_id)


def reset_student_course_progress(
    db: Session, course_id: UUID, student_id: UUID
) -> Enrollment:
    enrollment = (
        db.query(Enrollment)
        .filter(Enrollment.course_id == course_id, Enrollment.student_id == student_id)
        .first()
    )
    if not enrollment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Enrollment not found",
        )

    db.query(Progress).filter(Progress.enrollment_id == enrollment.id).delete()
    enrollment.progress_percentage = Decimal("0")
    enrollment.status = EnrollmentStatus.ACTIVE.value
    enrollment.completed_at = None
    enrollment.last_lesson_id = None
    enrollment.last_watched_at = None
    db.commit()
    db.refresh(enrollment)
    invalidate_for_course(db, course_id)
    return enrollment
