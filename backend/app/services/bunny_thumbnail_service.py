"""Course thumbnails via Supabase Storage (course-thumbnails/courses/)."""

from __future__ import annotations

import re
from typing import Any, Optional
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.supabase import get_supabase_admin
from app.models.course import Course, Lesson, Section
from app.services.storage_service import validate_thumbnail_bytes

COURSE_THUMBNAILS_BUCKET = "course-thumbnails"
COURSES_PREFIX = "courses"

_EXT_BY_CONTENT_TYPE = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
}


def title_to_thumbnail_basename(title: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", (title or "").lower()).strip("-") or "course"
    return base


def build_course_thumbnail_public_url(title: str, *, content_type: str = "image/png") -> str:
    from app.core.config import settings

    basename = title_to_thumbnail_basename(title)
    ext = _EXT_BY_CONTENT_TYPE.get(content_type, "png")
    path = f"{COURSES_PREFIX}/{basename}.{ext}"
    base = settings.SUPABASE_URL.rstrip("/")
    return f"{base}/storage/v1/object/public/{COURSE_THUMBNAILS_BUCKET}/{path}"


def _upload_to_courses_folder(title: str, file_bytes: bytes, content_type: str) -> str:
    validate_thumbnail_bytes(file_bytes, content_type)
    basename = title_to_thumbnail_basename(title)
    ext = _EXT_BY_CONTENT_TYPE.get(content_type, "png")
    path = f"{COURSES_PREFIX}/{basename}.{ext}"

    supabase = get_supabase_admin()
    supabase.storage.from_(COURSE_THUMBNAILS_BUCKET).upload(
        path,
        file_bytes,
        file_options={"content-type": content_type, "upsert": "true"},
    )
    return supabase.storage.from_(COURSE_THUMBNAILS_BUCKET).get_public_url(path)


def upload_course_thumbnail(
    db: Session,
    course_id: UUID,
    file_bytes: bytes,
    content_type: str,
    filename: str | None = None,
) -> str:
    del filename
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    return _upload_to_courses_folder(course.title, file_bytes, content_type)


def upload_draft_thumbnail(
    user_id: UUID,
    draft: dict[str, Any],
    file_bytes: bytes,
    content_type: str,
    filename: str | None = None,
) -> tuple[str, str]:
    """Return (thumbnail_url, thumbnail_video_id) — video id unused for Supabase storage."""
    del user_id, filename
    title = draft.get("title") if isinstance(draft.get("title"), str) else "course"
    url = _upload_to_courses_folder(title, file_bytes, content_type)
    return url, ""


def get_course_fallback_thumbnail_url(db: Session, course_id: UUID) -> Optional[str]:
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        return None
    return build_course_thumbnail_public_url(course.title)
