"""Background email dispatch."""

from __future__ import annotations

import logging
from uuid import UUID

from app.db.base import SessionLocal
from app.models.course import Course
from app.models.user import User
from app.models.course_announcement import CourseAnnouncement
from app.models.enrollment import Enrollment
from app.services.email_service import (
    send_announcement_email,
    send_certificate_email,
    send_enrollment_email,
)

logger = logging.getLogger(__name__)


def send_enrollment_email_job(student_id: str, course_id: str) -> None:
    db = SessionLocal()
    try:
        student = db.query(User).filter(User.id == UUID(student_id)).first()
        course = db.query(Course).filter(Course.id == UUID(course_id)).first()
        if not student or not course:
            return
        send_enrollment_email(
            student.email,
            student.full_name or student.email,
            course.title,
        )
    except Exception:
        logger.exception("Enrollment email job failed")
    finally:
        db.close()


def send_announcement_emails_job(course_id: str, announcement_id: str) -> None:
    db = SessionLocal()
    try:
        announcement = (
            db.query(CourseAnnouncement)
            .filter(CourseAnnouncement.id == UUID(announcement_id))
            .first()
        )
        course = db.query(Course).filter(Course.id == UUID(course_id)).first()
        if not announcement or not course:
            return

        enrollments = (
            db.query(Enrollment)
            .filter(Enrollment.course_id == UUID(course_id))
            .all()
        )
        for enrollment in enrollments:
            student = db.query(User).filter(User.id == enrollment.student_id).first()
            if not student:
                continue
            send_announcement_email(
                student.email,
                student.full_name or student.email,
                course.title,
                announcement.title,
                announcement.body,
            )
    except Exception:
        logger.exception("Announcement email job failed")
    finally:
        db.close()


def send_certificate_email_job(
    student_id: str, course_id: str, pdf_url: str | None
) -> None:
    db = SessionLocal()
    try:
        student = db.query(User).filter(User.id == UUID(student_id)).first()
        course = db.query(Course).filter(Course.id == UUID(course_id)).first()
        if not student or not course:
            return
        send_certificate_email(
            student.email,
            student.full_name or student.email,
            course.title,
            pdf_url,
        )
    except Exception:
        logger.exception("Certificate email job failed")
    finally:
        db.close()
