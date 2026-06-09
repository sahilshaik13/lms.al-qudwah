from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from typing import List, Optional
from uuid import UUID
from datetime import datetime, timezone
from decimal import Decimal
from app.models.enrollment import Enrollment, Progress, EnrollmentStatus
from app.models.course import Course, Lesson, Section
from app.schemas.enrollment import EnrollmentCreate, ProgressCreate
from app.services.analytics_cache_invalidate import invalidate_for_course
from fastapi import HTTPException, status


def _recompute_progress(db: Session, enrollment: Enrollment) -> None:
    """Recalculate enrollment.progress_percentage and completion status."""
    total_lessons = (
        db.query(func.count(Lesson.id))
        .join(Section, Lesson.section_id == Section.id)
        .filter(Section.course_id == enrollment.course_id)
        .scalar()
        or 0
    )
    completed = (
        db.query(func.count(Progress.id))
        .filter(
            Progress.enrollment_id == enrollment.id,
            Progress.is_completed.is_(True),
        )
        .scalar()
        or 0
    )
    pct = round((completed / total_lessons) * 100, 2) if total_lessons else 0
    enrollment.progress_percentage = Decimal(str(pct))
    if total_lessons and completed >= total_lessons:
        enrollment.status = EnrollmentStatus.COMPLETED.value
        if not enrollment.completed_at:
            enrollment.completed_at = datetime.now(timezone.utc)


def get_student_enrollments(db: Session, student_id: UUID) -> List[Enrollment]:
    return (
        db.query(Enrollment)
        .options(joinedload(Enrollment.course))
        .filter(Enrollment.student_id == student_id)
        .order_by(Enrollment.enrollment_date.desc())
        .all()
    )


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
        .options(joinedload(Enrollment.course))
        .filter(
            Enrollment.student_id == student_id,
            Enrollment.course_id == course_id,
        )
        .first()
    )


def create_enrollment(
    db: Session, student_id: UUID, course_id: UUID
) -> Enrollment:
    # Check if student already enrolled
    existing = get_student_enrollment_for_course(db, student_id, course_id)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Already enrolled in this course",
        )

    # Check if course exists and is published
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found",
        )

    db_enrollment = Enrollment(
        student_id=student_id,
        course_id=course_id,
        status=EnrollmentStatus.ACTIVE.value,
    )
    db.add(db_enrollment)
    db.commit()
    db.refresh(db_enrollment)
    invalidate_for_course(db, course_id)
    return db_enrollment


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
) -> Progress:
    enrollment = get_enrollment(db, enrollment_id)
    if not enrollment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Enrollment not found",
        )

    progress = get_lesson_progress(db, enrollment_id, lesson_id)

    if progress:
        if not progress.is_completed:
            progress.is_completed = True
            progress.completed_at = datetime.now(timezone.utc)
            db.flush()
            _recompute_progress(db, enrollment)
            db.commit()
            db.refresh(progress)
            invalidate_for_course(db, enrollment.course_id)
    else:
        progress = Progress(
            enrollment_id=enrollment_id,
            lesson_id=lesson_id,
            is_completed=True,
            completed_at=datetime.now(timezone.utc),
        )
        db.add(progress)
        db.flush()
        _recompute_progress(db, enrollment)
        db.commit()
        db.refresh(progress)
        invalidate_for_course(db, enrollment.course_id)

    return progress


def get_course_students(db: Session, course_id: UUID) -> List[Enrollment]:
    return (
        db.query(Enrollment)
        .options(joinedload(Enrollment.student))
        .filter(Enrollment.course_id == course_id)
        .all()
    )
