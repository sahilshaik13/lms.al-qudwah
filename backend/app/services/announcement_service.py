from __future__ import annotations

from typing import List
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.models.course import Course
from app.models.course_announcement import CourseAnnouncement
from app.models.enrollment import Enrollment
from app.schemas.announcement import CourseAnnouncementCreate, CourseAnnouncementResponse
from app.services.course_service import _verify_course_owner, get_course
from app.services.notification_service import create_notification


def _to_response(row: CourseAnnouncement) -> CourseAnnouncementResponse:
    return CourseAnnouncementResponse.model_validate(row)


def list_course_announcements(
    db: Session, course_id: UUID, instructor_id: UUID
) -> List[CourseAnnouncementResponse]:
    _verify_course_owner(get_course(db, course_id), instructor_id)
    rows = (
        db.query(CourseAnnouncement)
        .filter(CourseAnnouncement.course_id == course_id)
        .order_by(CourseAnnouncement.created_at.desc())
        .all()
    )
    return [_to_response(row) for row in rows]


def list_student_course_announcements(
    db: Session, student_id: UUID, course_id: UUID, limit: int = 10
) -> List[CourseAnnouncementResponse]:
    enrolled = (
        db.query(Enrollment)
        .filter(Enrollment.student_id == student_id, Enrollment.course_id == course_id)
        .first()
    )
    if not enrolled:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not enrolled")

    rows = (
        db.query(CourseAnnouncement)
        .filter(CourseAnnouncement.course_id == course_id)
        .order_by(CourseAnnouncement.created_at.desc())
        .limit(limit)
        .all()
    )
    return [_to_response(row) for row in rows]


def create_course_announcement(
    db: Session,
    course_id: UUID,
    instructor_id: UUID,
    payload: CourseAnnouncementCreate,
) -> CourseAnnouncementResponse:
    course = _verify_course_owner(get_course(db, course_id), instructor_id)
    row = CourseAnnouncement(
        course_id=course_id,
        instructor_id=instructor_id,
        title=payload.title.strip(),
        body=payload.body.strip(),
    )
    db.add(row)
    db.flush()

    enrollments = (
        db.query(Enrollment)
        .options(joinedload(Enrollment.student))
        .filter(Enrollment.course_id == course_id)
        .all()
    )
    for enrollment in enrollments:
        if not enrollment.student:
            continue
        create_notification(
            db,
            enrollment.student_id,
            "announcement",
            f"New update in {course.title}",
            payload.title.strip(),
        )

    db.commit()
    db.refresh(row)
    return _to_response(row)


def get_enrolled_student_ids(db: Session, course_id: UUID) -> list[UUID]:
    rows = db.query(Enrollment.student_id).filter(Enrollment.course_id == course_id).all()
    return [row[0] for row in rows]
