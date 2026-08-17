"""Process-local fixed-window rate limiting when Redis is unavailable."""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass
from typing import Dict

from app.services.rate_limit_models import RateLimitResult, RateLimitTier


@dataclass
class _Bucket:
    count: int
    expires_at: float


_lock = threading.Lock()
_buckets: Dict[str, _Bucket] = {}
_last_cleanup = 0.0


def _cleanup(now: float) -> None:
    global _last_cleanup
    if now - _last_cleanup < 30:
        return
    _last_cleanup = now
    expired = [key for key, bucket in _buckets.items() if bucket.expires_at <= now]
    for key in expired:
        _buckets.pop(key, None)


def check_memory_rate_limit(
    tier: RateLimitTier,
    client_id: str,
    *,
    window_seconds: int,
) -> RateLimitResult:
    limit = tier.limit
    now = time.time()
    bucket_index = int(now) // window_seconds
    key = f"{tier.name}:{client_id}:{bucket_index}"
    expires_at = (bucket_index + 1) * window_seconds

    with _lock:
        _cleanup(now)
        entry = _buckets.get(key)
        if entry is None:
            _buckets[key] = _Bucket(count=1, expires_at=expires_at)
            return RateLimitResult(True, limit, max(limit - 1, 0), 0, tier.name)

        entry.count += 1
        remaining = max(limit - entry.count, 0)
        if entry.count > limit:
            retry_after = max(int(expires_at - now), 1)
            return RateLimitResult(False, limit, 0, retry_after, tier.name)
        return RateLimitResult(True, limit, remaining, 0, tier.name)


def reset_memory_rate_limits() -> None:
    """Test helper."""
    with _lock:
        _buckets.clear()
