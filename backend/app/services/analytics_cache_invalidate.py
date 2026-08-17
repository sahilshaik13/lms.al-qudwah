"""Invalidate Redis analytics cache keys (no imports from analytics services)."""

from __future__ import annotations

import logging
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.redis_client import get_redis
from app.models.course import Course

logger = logging.getLogger(__name__)

CACHE_PREFIX = "lms:i"


def invalidate_instructor_analytics(instructor_id: UUID) -> None:
    client = get_redis()
    if not client:
        return

    pattern = f"{CACHE_PREFIX}:{instructor_id}:*"
    try:
        cursor = 0
        while True:
            cursor, keys = client.scan(cursor=cursor, match=pattern, count=100)
            if keys:
                client.delete(*keys)
            if cursor == 0:
                break
    except Exception as exc:
        logger.warning("Redis invalidation for instructor %s failed: %s", instructor_id, exc)


def invalidate_for_course(db: Session, course_id: UUID) -> None:
    course = db.query(Course).filter(Course.id == course_id).first()
    if course:
        invalidate_instructor_analytics(course.instructor_id)
