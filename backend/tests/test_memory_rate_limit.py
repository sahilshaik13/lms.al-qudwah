"""Tests for in-memory rate limiting fallback."""

from app.services.memory_rate_limit import check_memory_rate_limit, reset_memory_rate_limits
from app.services.rate_limit_models import RateLimitTier


def test_memory_rate_limit_allows_under_limit():
    reset_memory_rate_limits()
    tier = RateLimitTier("read", 3)
    for _ in range(3):
        result = check_memory_rate_limit(tier, "127.0.0.1", window_seconds=60)
        assert result.allowed
    blocked = check_memory_rate_limit(tier, "127.0.0.1", window_seconds=60)
    assert not blocked.allowed
    assert blocked.retry_after >= 1


def test_memory_rate_limit_isolated_by_client():
    reset_memory_rate_limits()
    tier = RateLimitTier("auth", 1)
    first = check_memory_rate_limit(tier, "1.1.1.1", window_seconds=60)
    blocked = check_memory_rate_limit(tier, "1.1.1.1", window_seconds=60)
    other = check_memory_rate_limit(tier, "2.2.2.2", window_seconds=60)
    assert first.allowed
    assert not blocked.allowed
    assert other.allowed
