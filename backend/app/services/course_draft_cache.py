"""Redis cache for admin create-course wizard drafts."""

from __future__ import annotations

import json
import logging
from typing import Any, Optional
from uuid import UUID

from app.core.config import settings
from app.core.redis_client import get_redis

logger = logging.getLogger(__name__)

CACHE_PREFIX = "lms:draft"


def _key(user_id: UUID) -> str:
    return f"{CACHE_PREFIX}:{user_id}"


def _ttl() -> int:
    return max(3600, int(settings.REDIS_DRAFT_TTL_SECONDS))


def get_create_course_draft(user_id: UUID) -> Optional[dict[str, Any]]:
    client = get_redis()
    if not client:
        return None
    try:
        raw = client.get(_key(user_id))
        if not raw:
            return None
        data = json.loads(raw)
        if not isinstance(data, dict):
            return None
        return data
    except Exception as exc:
        logger.warning("Redis GET create draft %s failed: %s", user_id, exc)
        return None


def set_create_course_draft(user_id: UUID, payload: dict[str, Any]) -> bool:
    client = get_redis()
    if not client:
        return False
    try:
        client.setex(_key(user_id), _ttl(), json.dumps(payload, default=str))
        return True
    except Exception as exc:
        logger.warning("Redis SET create draft %s failed: %s", user_id, exc)
        return False


def delete_create_course_draft(user_id: UUID) -> bool:
    client = get_redis()
    if not client:
        return False
    try:
        client.delete(_key(user_id))
        return True
    except Exception as exc:
        logger.warning("Redis DEL create draft %s failed: %s", user_id, exc)
        return False


def redis_draft_cache_available() -> bool:
    return get_redis() is not None
