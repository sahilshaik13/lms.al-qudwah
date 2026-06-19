"""Invalidate Redis course catalog cache keys."""

from __future__ import annotations

import logging
from uuid import UUID

from app.core.redis_client import get_redis

logger = logging.getLogger(__name__)

CACHE_PREFIX = "lms:c"


def _delete_keys(client, *keys: str) -> None:
    if keys:
        client.delete(*keys)


def _scan_delete(client, pattern: str) -> None:
    try:
        cursor = 0
        while True:
            cursor, keys = client.scan(cursor=cursor, match=pattern, count=100)
            if keys:
                client.delete(*keys)
            if cursor == 0:
                break
    except Exception as exc:
        logger.warning("Redis scan/delete %s failed: %s", pattern, exc)


def invalidate_course_caches(
    *,
    course_id: UUID | None = None,
    instructor_id: UUID | None = None,
) -> None:
    """Drop cached course list, search, detail, and instructor admin list entries."""
    client = get_redis()
    if not client:
        return

    try:
        _delete_keys(client, f"{CACHE_PREFIX}:published:list")
        _delete_keys(client, f"{CACHE_PREFIX}:published:website")
        _scan_delete(client, f"{CACHE_PREFIX}:published:search:*")
        if course_id is not None:
            _delete_keys(client, f"{CACHE_PREFIX}:published:detail:{course_id}")
        if instructor_id is not None:
            _delete_keys(client, f"{CACHE_PREFIX}:instructor:{instructor_id}:list")
    except Exception as exc:
        logger.warning(
            "Redis course cache invalidation failed (course=%s instructor=%s): %s",
            course_id,
            instructor_id,
            exc,
        )


def invalidate_all_published_course_caches() -> None:
    """Clear every published catalog cache entry (e.g. after a global coupon change)."""
    client = get_redis()
    if not client:
        return

    try:
        _delete_keys(client, f"{CACHE_PREFIX}:published:list")
        _delete_keys(client, f"{CACHE_PREFIX}:published:website")
        _scan_delete(client, f"{CACHE_PREFIX}:published:search:*")
        _scan_delete(client, f"{CACHE_PREFIX}:published:detail:*")
    except Exception as exc:
        logger.warning("Redis published course cache purge failed: %s", exc)
