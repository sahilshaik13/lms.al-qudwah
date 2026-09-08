"""Archive course/student records before permanent deletion."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any, Dict, List, Optional
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.models.certificate import Certificate
from app.models.course import Course, Lesson, Section
from app.models.course_announcement import CourseAnnouncement
from app.models.course_review import CourseReview
from app.models.enrollment import Enrollment
from app.models.learning_activity import LearningActivity
from app.models.payment import Payment
from app.models.record_archive import RecordArchive
from app.models.user import User, UserRole


def _iso(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, UUID):
        return str(value)
    return value


def _lesson_dict(lesson: Lesson) -> Dict[str, Any]:
    return {
        "id": str(lesson.id),
        "title": lesson.title,
        "description": lesson.description,
        "order_index": lesson.order_index,
        "video_asset_id": lesson.video_asset_id,
        "video_status": lesson.video_status,
        "video_duration_seconds": lesson.video_duration_seconds,
        "video_uploaded_at": _iso(lesson.video_uploaded_at),
        "has_quiz": bool(lesson.has_quiz),
        "chapters": lesson.chapters or [],
    }


def build_course_snapshot(db: Session, course: Course) -> Dict[str, Any]:
    course = (
        db.query(Course)
        .options(
            joinedload(Course.sections).joinedload(Section.lessons),
            joinedload(Course.enrollments),
        )
        .filter(Course.id == course.id)
        .first()
    )
    if not course:
        return {}

    enrollments = (
        db.query(Enrollment)
        .options(joinedload(Enrollment.progress_entries))
        .filter(Enrollment.course_id == course.id)
        .all()
    )
    student_ids = {e.student_id for e in enrollments}
    students_by_id: Dict[UUID, User] = {}
    if student_ids:
        students_by_id = {
            u.id: u
            for u in db.query(User).filter(User.id.in_(student_ids)).all()
        }

    payments = db.query(Payment).filter(Payment.course_id == course.id).all()
    lesson_count = sum(len(s.lessons or []) for s in course.sections or [])

    enrollment_rows = []
    for enr in enrollments:
        student = students_by_id.get(enr.student_id)
        completed = sum(1 for p in enr.progress_entries if p.is_completed)
        enrollment_rows.append(
            {
                "enrollment_id": str(enr.id),
                "student_id": str(enr.student_id),
                "student_email": student.email if student else None,
                "student_name": student.full_name if student else None,
                "enrollment_date": _iso(enr.enrollment_date),
                "status": enr.status,
                "progress_percentage": _iso(enr.progress_percentage),
                "lessons_completed": completed,
                "last_lesson_id": str(enr.last_lesson_id) if enr.last_lesson_id else None,
                "last_watched_at": _iso(enr.last_watched_at),
            }
        )

    revenue = sum(float(p.amount or 0) for p in payments if p.status == "completed")

    return {
        "course": {
            "id": str(course.id),
            "title": course.title,
            "description": course.description,
            "slug": course.slug,
            "category": course.category,
            "level": course.level,
            "price": _iso(course.price),
            "status": course.status,
            "video_mode": course.video_mode,
            "thumbnail_url": course.thumbnail_url,
            "instructor_id": str(course.instructor_id),
            "total_students": course.total_students,
            "created_at": _iso(course.created_at),
            "updated_at": _iso(course.updated_at),
        },
        "sections": [
            {
                "id": str(section.id),
                "title": section.title,
                "description": section.description,
                "order_index": section.order_index,
                "lessons": [_lesson_dict(l) for l in section.lessons or []],
            }
            for section in sorted(course.sections or [], key=lambda s: s.order_index)
        ],
        "enrollments": enrollment_rows,
        "payments": [
            {
                "id": str(p.id),
                "student_id": str(p.student_id),
                "amount": _iso(p.amount),
                "status": p.status,
                "payment_date": _iso(p.payment_date),
            }
            for p in payments
        ],
        "totals": {
            "enrollments": len(enrollments),
            "lessons": lesson_count,
            "modules": len(course.sections or []),
            "revenue": revenue,
        },
    }


def build_student_snapshot(db: Session, student: User) -> Dict[str, Any]:
    enrollments = (
        db.query(Enrollment)
        .options(joinedload(Enrollment.progress_entries), joinedload(Enrollment.course))
        .filter(Enrollment.student_id == student.id)
        .all()
    )
    payments = db.query(Payment).filter(Payment.student_id == student.id).all()
    activity = (
        db.query(LearningActivity)
        .filter(LearningActivity.student_id == student.id)
        .order_by(LearningActivity.activity_date.desc())
        .limit(90)
        .all()
    )

    enrollment_rows = []
    for enr in enrollments:
        course = enr.course
        completed = sum(1 for p in enr.progress_entries if p.is_completed)
        enrollment_rows.append(
            {
                "enrollment_id": str(enr.id),
                "course_id": str(enr.course_id),
                "course_title": course.title if course else None,
                "enrollment_date": _iso(enr.enrollment_date),
                "status": enr.status,
                "progress_percentage": _iso(enr.progress_percentage),
                "lessons_completed": completed,
                "completed_at": _iso(enr.completed_at),
            }
        )

    login_days = sum(1 for row in activity if int(row.login_count or 0) > 0)

    return {
        "student": {
            "id": str(student.id),
            "email": student.email,
            "full_name": student.full_name,
            "phone_number": student.phone_number,
            "role": student.role,
            "created_at": _iso(student.created_at),
        },
        "enrollments": enrollment_rows,
        "payments": [
            {
                "id": str(p.id),
                "course_id": str(p.course_id),
                "amount": _iso(p.amount),
                "status": p.status,
                "payment_date": _iso(p.payment_date),
            }
            for p in payments
        ],
        "learning_activity": [
            {
                "activity_date": _iso(row.activity_date),
                "login_count": row.login_count,
                "minutes_watched": row.minutes_watched,
                "lessons_completed": row.lessons_completed,
                "completion_percentage": _iso(row.completion_percentage),
            }
            for row in activity
        ],
        "totals": {
            "enrollments": len(enrollments),
            "payments": len(payments),
            "attendance_days": login_days,
            "total_minutes_watched": sum(int(r.minutes_watched or 0) for r in activity),
        },
    }


def _create_archive(
    db: Session,
    *,
    archive_type: str,
    entity_id: UUID,
    title: str,
    snapshot: Dict[str, Any],
    stats: Dict[str, Any],
    deleted_by: UUID,
) -> RecordArchive:
    record = RecordArchive(
        archive_type=archive_type,
        entity_id=entity_id,
        title=title,
        snapshot=snapshot,
        stats=stats,
        deleted_by=deleted_by,
    )
    db.add(record)
    return record


def _detach_course_payments(db: Session, course: Course) -> int:
    """Keep payment rows for accounting; unlink them from the deleted course."""
    payments = db.query(Payment).filter(Payment.course_id == course.id).all()
    for payment in payments:
        payment.deleted_course_id = course.id
        payment.course_title_snapshot = course.title
        payment.instructor_id = course.instructor_id
        payment.course_id = None
    return len(payments)


def get_course_delete_impact(
    db: Session, course_id: UUID, instructor_id: UUID
) -> Dict[str, Any]:
    """Summarize related records that will be removed with a course."""
    course = (
        db.query(Course)
        .options(joinedload(Course.sections).joinedload(Section.lessons))
        .filter(Course.id == course_id)
        .first()
    )
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    if course.instructor_id != instructor_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")

    payments = db.query(Payment).filter(Payment.course_id == course_id).all()
    revenue = sum(float(p.amount or 0) for p in payments if p.status == "completed")
    enrolled_students = (
        db.query(func.count(func.distinct(Enrollment.student_id)))
        .filter(Enrollment.course_id == course_id)
        .scalar()
        or 0
    )

    return {
        "course_id": str(course.id),
        "course_title": course.title,
        "enrollments": db.query(Enrollment).filter(Enrollment.course_id == course_id).count(),
        "enrolled_students": int(enrolled_students),
        "payments": len(payments),
        "revenue": revenue,
        "payments_preserved": len(payments),
        "revenue_preserved": revenue,
        "payments_deleted": 0,
        "lessons": sum(len(s.lessons or []) for s in course.sections or []),
        "modules": len(course.sections or []),
        "reviews": db.query(CourseReview).filter(CourseReview.course_id == course_id).count(),
        "announcements": db.query(CourseAnnouncement)
        .filter(CourseAnnouncement.course_id == course_id)
        .count(),
        "certificates": db.query(Certificate).filter(Certificate.course_id == course_id).count(),
    }


def hard_delete_course(db: Session, course_id: UUID, instructor_id: UUID) -> Dict[str, Any]:
    """Permanently delete a course and all related LMS data (no archive)."""
    impact = get_course_delete_impact(db, course_id, instructor_id)
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")

    _detach_course_payments(db, course)
    db.query(CourseReview).filter(CourseReview.course_id == course_id).delete(
        synchronize_session=False
    )
    db.query(Certificate).filter(Certificate.course_id == course_id).delete(
        synchronize_session=False
    )
    db.delete(course)
    db.commit()
    return impact


def archive_and_delete_course(
    db: Session, course_id: UUID, instructor_id: UUID, deleted_by: UUID
) -> None:
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    if course.instructor_id != instructor_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")

    snapshot = build_course_snapshot(db, course)
    totals = snapshot.get("totals", {})
    _create_archive(
        db,
        archive_type="course",
        entity_id=course.id,
        title=course.title,
        snapshot=snapshot,
        stats=totals,
        deleted_by=deleted_by,
    )
    _detach_course_payments(db, course)
    db.delete(course)
    db.commit()


def archive_and_delete_student(
    db: Session, student_id: UUID, admin_id: UUID
) -> None:
    student = db.query(User).filter(User.id == student_id).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found")
    if student.role == UserRole.ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot remove admin accounts",
        )
    if student.id == admin_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot remove your own account",
        )

    snapshot = build_student_snapshot(db, student)
    totals = snapshot.get("totals", {})
    display = student.full_name.strip() if student.full_name and student.full_name.strip() else student.email

    _create_archive(
        db,
        archive_type="student",
        entity_id=student.id,
        title=display,
        snapshot=snapshot,
        stats=totals,
        deleted_by=admin_id,
    )

    for enr in db.query(Enrollment).filter(Enrollment.student_id == student_id).all():
        db.delete(enr)
    for payment in db.query(Payment).filter(Payment.student_id == student_id).all():
        db.delete(payment)
    db.delete(student)
    db.commit()


def list_archives(
    db: Session,
    archive_type: Optional[str] = None,
    limit: int = 100,
    offset: int = 0,
) -> tuple[List[RecordArchive], int]:
    query = db.query(RecordArchive).order_by(RecordArchive.deleted_at.desc())
    if archive_type:
        query = query.filter(RecordArchive.archive_type == archive_type)
    total = query.count()
    items = query.offset(offset).limit(limit).all()
    return items, total


def get_archive(db: Session, archive_id: UUID) -> Optional[RecordArchive]:
    return db.query(RecordArchive).filter(RecordArchive.id == archive_id).first()


def list_active_students(db: Session, limit: int = 200, offset: int = 0) -> tuple[List[Dict[str, Any]], int]:
    from sqlalchemy import func

    base = db.query(User).filter(User.role == UserRole.STUDENT.value)
    total = base.count()
    students = base.order_by(User.created_at.desc()).offset(offset).limit(limit).all()

    if not students:
        return [], total

    ids = [s.id for s in students]
    counts = dict(
        db.query(Enrollment.student_id, func.count(Enrollment.id))
        .filter(Enrollment.student_id.in_(ids))
        .group_by(Enrollment.student_id)
        .all()
    )

    rows = [
        {
            "id": s.id,
            "email": s.email,
            "full_name": s.full_name,
            "created_at": s.created_at,
            "enrollment_count": int(counts.get(s.id, 0)),
        }
        for s in students
    ]
    return rows, total
