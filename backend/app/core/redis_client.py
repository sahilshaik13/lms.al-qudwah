"""Redis client singleton — graceful fallback when unavailable."""

from __future__ import annotations

import logging
from typing import Optional

import redis

from app.core.config import settings

logger = logging.getLogger(__name__)

_client: Optional[redis.Redis] = None
_checked = False


def get_redis() -> Optional[redis.Redis]:
    """Return a shared Redis client, or None if Redis is disabled/unreachable."""
    global _client, _checked

    if _checked:
        return _client

    _checked = True
    if not settings.redis_enabled:
        logger.info("Redis caching disabled (REDIS_URL not set)")
        return None

    try:
        client = redis.from_url(
            settings.REDIS_URL,
            decode_responses=True,
            socket_connect_timeout=3,
            socket_timeout=3,
        )
        client.ping()
        _client = client
        logger.info("Redis cache connected")
    except Exception as exc:
        logger.warning("Redis unavailable — caching disabled: %s", exc)
        _client = None

    return _client


def close_redis() -> None:
    global _client, _checked
    if _client is not None:
        try:
            _client.close()
        except Exception:
            pass
    _client = None
    _checked = False
