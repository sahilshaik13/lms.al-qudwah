"""Create-course wizard draft helpers — media URL enrichment."""

from __future__ import annotations

import logging
import time
from typing import Any
from uuid import UUID

from app.core.config import settings
from app.services.bunny_stream_service import get_asset_details
from app.services.course_draft_cache import get_create_course_draft, set_create_course_draft

logger = logging.getLogger(__name__)


def _empty_curriculum() -> dict[str, Any]:
    return {
        "modules": [
            {
                "title": "Module 1",
                "order_index": 0,
                "lessons": [
                    {
                        "title": "",
                        "order_index": 0,
                        "video_status": "pending_upload",
                        "upload_progress": 0,
                    }
                ],
            }
        ]
    }


def ensure_draft_shell(user_id: UUID, raw: dict[str, Any] | None) -> dict[str, Any]:
    """Return a draft dict with the minimum curriculum shape required for Redis."""
    base = dict(raw or {})
    curriculum = base.get("curriculum")
    if not isinstance(curriculum, dict) or not curriculum.get("modules"):
        base["curriculum"] = _empty_curriculum()
    base.setdefault("title", "")
    base.setdefault("description", "")
    base.setdefault("price", "")
    base.setdefault("category", "")
    base.setdefault("level", "")
    base.setdefault("enrollmentType", "free")
    base.setdefault("step", 1)
    base.setdefault("publishImmediately", False)
    base["savedAt"] = int(time.time() * 1000)
    return base


def enrich_draft_media_urls(draft: dict[str, Any]) -> dict[str, Any]:
    """Attach playback URLs for uploaded lesson videos (for fast draft restore)."""
    if not settings.bunny_stream_enabled:
        return draft

    curriculum = draft.get("curriculum")
    if not isinstance(curriculum, dict):
        return draft

    modules = curriculum.get("modules")
    if not isinstance(modules, list):
        return draft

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
            if not asset_id:
                continue
            try:
                details = get_asset_details(str(asset_id))
                lesson["playback_hls_url"] = details.playback_hls_url
                if details.duration_seconds is not None:
                    lesson["video_duration_seconds"] = details.duration_seconds
                if details.max_height is not None:
                    lesson["video_max_height"] = details.max_height
                lesson["video_status"] = details.status
                if details.thumbnail_url:
                    lesson["video_thumbnail_url"] = details.thumbnail_url
            except Exception as exc:
                logger.debug("Draft enrich skipped for asset %s: %s", asset_id, exc)

    return draft


def merge_thumbnail_url(
    user_id: UUID,
    thumbnail_url: str,
    *,
    thumbnail_video_id: str | None = None,
) -> dict[str, Any]:
    """Persist thumbnail URL on the admin's create-course draft."""
    raw = get_create_course_draft(user_id)
    data = ensure_draft_shell(user_id, raw)
    data["thumbnailUrl"] = thumbnail_url
    data["thumbnailDataUrl"] = None
    if thumbnail_video_id:
        data["thumbnailVideoId"] = thumbnail_video_id
    data["savedAt"] = int(time.time() * 1000)
    set_create_course_draft(user_id, data)
    return data
