"""Transactional email via Resend (optional — no-op when unconfigured)."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any, Optional
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from app.core.config import settings

logger = logging.getLogger(__name__)

TEMPLATE_DIR = Path(__file__).resolve().parent.parent / "email_templates"
RESEND_API_URL = "https://api.resend.com/emails"


def email_enabled() -> bool:
    return bool((settings.RESEND_API_KEY or "").strip())


def render_template(name: str, **context: Any) -> str:
    path = TEMPLATE_DIR / name
    if not path.is_file():
        return f"<p>{context}</p>"
    text = path.read_text(encoding="utf-8")
    for key, value in context.items():
        text = text.replace(f"{{{{ {key} }}}}", str(value))
    return text


def send_email(
    to: str,
    subject: str,
    html: str,
    *,
    reply_to: Optional[str] = None,
) -> bool:
    """Send a single HTML email. Returns False when email is disabled or send fails."""
    api_key = (settings.RESEND_API_KEY or "").strip()
    if not api_key:
        logger.info("Email disabled — would send %r to %s", subject, to)
        return False

    payload: dict[str, Any] = {
        "from": settings.EMAIL_FROM,
        "to": [to],
        "subject": subject,
        "html": html,
    }
    if reply_to:
        payload["reply_to"] = reply_to

    req = Request(
        RESEND_API_URL,
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
    )
    req.add_header("Authorization", f"Bearer {api_key}")
    req.add_header("Content-Type", "application/json")

    try:
        with urlopen(req, timeout=30) as response:
            response.read()
        return True
    except HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="ignore")
        logger.warning("Resend API error %s: %s", exc.code, detail)
        return False
    except URLError as exc:
        logger.warning("Resend unreachable: %s", exc.reason)
        return False


def send_enrollment_email(student_email: str, student_name: str, course_title: str) -> bool:
    html = render_template(
        "enrollment.html",
        student_name=student_name,
        course_title=course_title,
    )
    return send_email(
        student_email,
        f"You're enrolled in {course_title}",
        html,
    )


def send_announcement_email(
    student_email: str,
    student_name: str,
    course_title: str,
    announcement_title: str,
    announcement_body: str,
) -> bool:
    html = render_template(
        "announcement.html",
        student_name=student_name,
        course_title=course_title,
        announcement_title=announcement_title,
        announcement_body=announcement_body,
    )
    return send_email(
        student_email,
        f"New update in {course_title}",
        html,
    )


def send_certificate_email(
    student_email: str,
    student_name: str,
    course_title: str,
    pdf_url: Optional[str],
) -> bool:
    html = render_template(
        "certificate.html",
        student_name=student_name,
        course_title=course_title,
        pdf_url=pdf_url or "",
    )
    return send_email(
        student_email,
        f"Your certificate for {course_title} is ready",
        html,
    )
