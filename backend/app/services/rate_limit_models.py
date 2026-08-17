"""Shared rate limit types."""

from __future__ import annotations

from dataclasses import dataclass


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
