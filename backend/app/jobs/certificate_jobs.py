"""Issue completion certificates outside the request cycle."""

from __future__ import annotations

import logging
from uuid import UUID

from app.db.base import SessionLocal
from app.models.enrollment import Enrollment
from app.jobs.email_jobs import send_certificate_email_job
from app.services.certificate_service import maybe_issue_certificate

logger = logging.getLogger(__name__)


def issue_certificate_for_enrollment(enrollment_id: str) -> None:
    """Background task: generate PDF + notification when a course is completed."""
    db = SessionLocal()
    try:
        enrollment = (
            db.query(Enrollment).filter(Enrollment.id == UUID(enrollment_id)).first()
        )
        if not enrollment:
            return
        cert = maybe_issue_certificate(db, enrollment)
        db.commit()
        if cert:
            send_certificate_email_job(
                str(enrollment.student_id),
                str(enrollment.course_id),
                cert.pdf_url,
            )
    except Exception:
        db.rollback()
        logger.exception("Background certificate job failed for enrollment %s", enrollment_id)
    finally:
        db.close()
