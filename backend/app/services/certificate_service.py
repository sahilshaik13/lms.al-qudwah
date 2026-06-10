"""Issue and verify course completion certificates."""

from __future__ import annotations

import io
import logging
import uuid
from datetime import datetime, timezone
from typing import List, Optional
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.core.supabase import get_supabase_admin
from app.models.certificate import Certificate
from app.models.course import Course
from app.models.enrollment import Enrollment
from app.models.user import User
from app.schemas.certificate import CertificateResponse, CertificateVerifyResponse
from app.services.notification_service import create_notification

logger = logging.getLogger(__name__)

CERTIFICATES_BUCKET = "certificates"


def _generate_pdf_bytes(student_name: str, course_title: str, issued_at: datetime) -> bytes:
    try:
        from reportlab.lib.pagesizes import landscape, letter
        from reportlab.pdfgen import canvas
    except ImportError as exc:
        raise RuntimeError("reportlab is required for certificate PDF generation") from exc

    buffer = io.BytesIO()
    width, height = landscape(letter)
    c = canvas.Canvas(buffer, pagesize=(width, height))

    c.setFont("Helvetica-Bold", 28)
    c.drawCentredString(width / 2, height - 80, "Certificate of Completion")

    c.setFont("Helvetica", 16)
    c.drawCentredString(width / 2, height - 140, "This certifies that")

    c.setFont("Helvetica-Bold", 22)
    c.drawCentredString(width / 2, height - 175, student_name)

    c.setFont("Helvetica", 16)
    c.drawCentredString(width / 2, height - 210, "has successfully completed")

    c.setFont("Helvetica-Bold", 20)
    c.drawCentredString(width / 2, height - 245, course_title)

    c.setFont("Helvetica", 12)
    issued_str = issued_at.astimezone(timezone.utc).strftime("%B %d, %Y")
    c.drawCentredString(width / 2, height - 300, f"Issued on {issued_str}")

    c.setFont("Helvetica-Oblique", 10)
    c.drawCentredString(width / 2, 40, "lms.al-qudwah")

    c.showPage()
    c.save()
    return buffer.getvalue()


def _upload_certificate_pdf(student_id: UUID, course_id: UUID, pdf_bytes: bytes) -> str:
    path = f"{student_id}/{course_id}.pdf"
    supabase = get_supabase_admin()
    supabase.storage.from_(CERTIFICATES_BUCKET).upload(
        path,
        pdf_bytes,
        file_options={"content-type": "application/pdf", "upsert": "true"},
    )
    public = supabase.storage.from_(CERTIFICATES_BUCKET).get_public_url(path)
    return public


def maybe_issue_certificate(db: Session, enrollment: Enrollment) -> Optional[Certificate]:
    """Create certificate when enrollment reaches completed status (idempotent)."""
    if enrollment.status != "completed":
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
        return existing

    student = db.query(User).filter(User.id == enrollment.student_id).first()
    course = db.query(Course).filter(Course.id == enrollment.course_id).first()
    if not student or not course:
        return None

    issued_at = datetime.now(timezone.utc)
    student_name = student.full_name or student.email
    verify_token = str(uuid.uuid4())

    pdf_url: Optional[str] = None
    try:
        pdf_bytes = _generate_pdf_bytes(student_name, course.title, issued_at)
        pdf_url = _upload_certificate_pdf(enrollment.student_id, enrollment.course_id, pdf_bytes)
    except Exception as exc:
        logger.warning("Certificate PDF upload failed (certificate row still created): %s", exc)

    cert = Certificate(
        student_id=enrollment.student_id,
        course_id=enrollment.course_id,
        issued_at=issued_at,
        verify_token=verify_token,
        pdf_url=pdf_url,
    )
    db.add(cert)
    db.flush()
    create_notification(
        db,
        enrollment.student_id,
        "cert_ready",
        "Certificate ready!",
        f'Your certificate for "{course.title}" is ready to download.',
    )
    return cert


def list_student_certificates(db: Session, student_id: UUID) -> List[CertificateResponse]:
    rows = (
        db.query(Certificate, Course)
        .join(Course, Certificate.course_id == Course.id)
        .filter(Certificate.student_id == student_id)
        .order_by(Certificate.issued_at.desc())
        .all()
    )
    return [
        CertificateResponse(
            id=cert.id,
            course_id=cert.course_id,
            course_title=course.title,
            issued_at=cert.issued_at,
            verify_token=cert.verify_token,
            pdf_url=cert.pdf_url,
        )
        for cert, course in rows
    ]


def verify_certificate(db: Session, verify_token: str) -> CertificateVerifyResponse:
    row = (
        db.query(Certificate, User, Course)
        .join(User, Certificate.student_id == User.id)
        .join(Course, Certificate.course_id == Course.id)
        .filter(Certificate.verify_token == verify_token)
        .first()
    )
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Certificate not found")

    cert, user, course = row
    return CertificateVerifyResponse(
        student_name=user.full_name or user.email,
        course_title=course.title,
        issued_at=cert.issued_at,
        verify_token=cert.verify_token,
    )
