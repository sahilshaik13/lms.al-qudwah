"""Redis-backed fixed-window rate limiting with graceful fallback."""

from __future__ import annotations

import logging
import re
import time
from dataclasses import dataclass
from typing import Optional

from app.core.config import settings
from app.core.redis_client import get_redis

logger = logging.getLogger(__name__)

AUTH_PATH_RE = re.compile(
    r"^/api/v1/auth/(login|register|forgot-password|reset-password)(/|$)"
)
WEBHOOK_PATH_RE = re.compile(
    r"^/api/v1/(courses/admin/videos/webhook|webhooks/stripe)$"
)


@dataclass(frozen=True)
class RateLimitTier:
    name: str
    limit: int


@dataclass(frozen=True)
class RateLimitResult:
    allowed: bool
    limit: int
    remaining: int
    retry_after: int
    tier: str


def _tier_for_request(path: str, method: str) -> Optional[RateLimitTier]:
    if method.upper() == "OPTIONS":
        return None
    if path in settings.rate_limit_exempt_paths:
        return None
    if WEBHOOK_PATH_RE.match(path):
        return RateLimitTier("webhook", settings.RATE_LIMIT_WEBHOOK_REQUESTS)
    if AUTH_PATH_RE.match(path):
        return RateLimitTier("auth", settings.RATE_LIMIT_AUTH_REQUESTS)
    if method.upper() in {"POST", "PUT", "PATCH", "DELETE"}:
        return RateLimitTier("write", settings.RATE_LIMIT_WRITE_REQUESTS)
    return RateLimitTier("read", settings.RATE_LIMIT_READ_REQUESTS)


def client_ip_from_headers(forwarded_for: Optional[str], peer_host: Optional[str]) -> str:
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()
    return peer_host or "unknown"


def check_rate_limit(tier: RateLimitTier, client_id: str) -> RateLimitResult:
    """Consume one request from the client's window. Fails open if Redis is down."""
    limit = tier.limit
    window = settings.RATE_LIMIT_WINDOW_SECONDS

    if not settings.rate_limit_enabled:
        return RateLimitResult(True, limit, limit, 0, tier.name)

    client = get_redis()
    if client is None:
        return RateLimitResult(True, limit, limit, 0, tier.name)

    bucket = int(time.time()) // window
    key = f"rl:{tier.name}:{client_id}:{bucket}"

    try:
        pipe = client.pipeline()
        pipe.incr(key)
        pipe.ttl(key)
        count, ttl = pipe.execute()

        if count == 1:
            client.expire(key, window)
            ttl = window
        elif ttl < 0:
            client.expire(key, window)
            ttl = window

        remaining = max(limit - count, 0)
        if count > limit:
            return RateLimitResult(False, limit, 0, max(int(ttl), 1), tier.name)
        return RateLimitResult(True, limit, remaining, 0, tier.name)
    except Exception as exc:
        logger.warning("Rate limit check failed — allowing request: %s", exc)
        return RateLimitResult(True, limit, limit, 0, tier.name)


def resolve_rate_limit(path: str, method: str, client_id: str) -> Optional[RateLimitResult]:
    tier = _tier_for_request(path, method)
    if tier is None:
        return None
    return check_rate_limit(tier, client_id)
