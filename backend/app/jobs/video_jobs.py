"""Background video pipeline tasks (Bunny webhooks, thumbnails)."""

from __future__ import annotations

import logging
from typing import Any
from sqlalchemy.orm import joinedload

from app.db.base import SessionLocal
from app.models.course import Course, Lesson, Section
from app.services.analytics_cache_invalidate import invalidate_instructor_analytics
from app.services.course_cache_invalidate import invalidate_course_caches
from app.services.bunny_stream_service import (
    get_asset_details,
    map_bunny_video_status,
    map_bunny_webhook_status,
    update_video,
)

logger = logging.getLogger(__name__)


def _coerce_video_status(value: Any) -> str:
    if isinstance(value, int):
        return map_bunny_webhook_status(value)
    state = (value or "").lower() if isinstance(value, str) else str(value or "").lower()
    if state in {"ready", "finished"}:
        return "ready"
    if state in {"error", "failed", "uploadfailed"}:
        return "failed"
    if state in {"uploaded"}:
        return "uploaded"
    if state in {"processing", "transcoding", "encoding", "created", "preparing"}:
        return "processing"
    return map_bunny_video_status(value) if value is not None else "pending_upload"


def maybe_set_course_thumbnail_from_video(db, lesson: Lesson, video_id: str) -> None:
    """Generate a frame thumbnail on Bunny when the course has no manual thumbnail."""
    if not lesson.section or not lesson.section.course:
        return
    course: Course = lesson.section.course
    if course.thumbnail_url:
        return
    try:
        update_video(video_id, thumbnail_time_ms=30_000)
        details = get_asset_details(video_id)
        if details.thumbnail_url:
            course.thumbnail_url = details.thumbnail_url
    except Exception as exc:
        logger.warning(
            "Auto thumbnail failed for course %s video %s: %s",
            course.id,
            video_id,
            exc,
        )


def process_bunny_video_webhook(payload: dict[str, Any]) -> None:
    """Apply Bunny Stream encoding status updates (runs outside request cycle)."""
    video_id = payload.get("VideoGuid")
    if not video_id:
        return

    status_value = map_bunny_webhook_status(payload.get("Status"))
    duration_value = None
    max_height = None
    if status_value in {"ready", "uploaded", "processing"}:
        try:
            details = get_asset_details(video_id)
            status_value = _coerce_video_status(details.status)
            duration_value = details.duration_seconds
            max_height = details.max_height
        except Exception as exc:
            logger.warning("Webhook asset lookup failed for %s: %s", video_id, exc)

    db = SessionLocal()
    try:
        lessons = (
            db.query(Lesson)
            .options(joinedload(Lesson.section).joinedload(Section.course))
            .filter(Lesson.video_asset_id == video_id)
            .all()
        )
        for lesson in lessons:
            lesson.video_status = status_value
            if isinstance(duration_value, int):
                lesson.video_duration_seconds = duration_value
            if max_height is not None:
                lesson.video_max_height = max_height
            if status_value == "ready":
                maybe_set_course_thumbnail_from_video(db, lesson, video_id)
            if lesson.section and lesson.section.course:
                course = lesson.section.course
                invalidate_instructor_analytics(course.instructor_id)
                invalidate_course_caches(
                    course_id=course.id,
                    instructor_id=course.instructor_id,
                )
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Bunny webhook background job failed for video %s", video_id)
    finally:
        db.close()
