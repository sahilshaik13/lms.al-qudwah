"""Course thumbnails via Bunny Stream (not Supabase object storage)."""

from __future__ import annotations

from typing import Any, Optional
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.course import Lesson, Section
from app.services.bunny_stream_service import (
    create_direct_upload,
    set_video_thumbnail,
)
from app.services.storage_service import validate_thumbnail_bytes


def _first_lesson_video_id(db: Session, course_id: UUID) -> Optional[str]:
    lesson = (
        db.query(Lesson)
        .join(Section, Lesson.section_id == Section.id)
        .filter(Section.course_id == course_id, Lesson.video_asset_id.isnot(None))
        .order_by(Section.order_index.asc(), Lesson.order_index.asc())
        .first()
    )
    return lesson.video_asset_id if lesson else None


def _first_draft_lesson_video_id(draft: dict[str, Any]) -> Optional[str]:
    curriculum = draft.get("curriculum")
    if not isinstance(curriculum, dict):
        return None
    modules = curriculum.get("modules")
    if not isinstance(modules, list):
        return None
    for module in modules:
        if not isinstance(module, dict):
            continue
        lessons = module.get("lessons")
        if not isinstance(lessons, list):
            continue
        for lesson in lessons:
            if not isinstance(lesson, dict):
                continue
            asset_id = lesson.get("video_asset_id")
            if asset_id:
                return str(asset_id)
    return None


def _resolve_thumbnail_video_id(
    db: Optional[Session],
    *,
    course_id: Optional[UUID] = None,
    draft: Optional[dict[str, Any]] = None,
    draft_video_id: Optional[str] = None,
) -> str:
    if draft_video_id:
        return draft_video_id
    if draft:
        asset_id = _first_draft_lesson_video_id(draft)
        if asset_id:
            return asset_id
    if db and course_id:
        asset_id = _first_lesson_video_id(db, course_id)
        if asset_id:
            return asset_id
    session = create_direct_upload("Course thumbnail")
    return session.video_id


def upload_course_thumbnail(
    db: Session,
    course_id: UUID,
    file_bytes: bytes,
    content_type: str,
    filename: str | None = None,
) -> str:
    validate_thumbnail_bytes(file_bytes, content_type, filename)
    video_id = _resolve_thumbnail_video_id(db, course_id=course_id)
    return set_video_thumbnail(video_id, file_bytes)


def upload_draft_thumbnail(
    user_id: UUID,
    draft: dict[str, Any],
    file_bytes: bytes,
    content_type: str,
    filename: str | None = None,
) -> tuple[str, str]:
    """Return (thumbnail_url, thumbnail_video_id) for Redis draft persistence."""
    del user_id
    validate_thumbnail_bytes(file_bytes, content_type, filename)
    draft_video_id = draft.get("thumbnailVideoId")
    if isinstance(draft_video_id, str) and draft_video_id.strip():
        draft_video_id = draft_video_id.strip()
    else:
        draft_video_id = None
    video_id = _resolve_thumbnail_video_id(
        None,
        draft=draft,
        draft_video_id=draft_video_id,
    )
    url = set_video_thumbnail(video_id, file_bytes)
    if not url:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Thumbnail uploaded but URL could not be resolved.",
        )
    return url, video_id


def get_course_fallback_thumbnail_url(db: Session, course_id: UUID) -> Optional[str]:
    video_id = _first_lesson_video_id(db, course_id)
    if not video_id:
        return None
    from app.services.bunny_stream_service import get_asset_details

    try:
        details = get_asset_details(video_id)
        return details.thumbnail_url
    except HTTPException:
        return None
