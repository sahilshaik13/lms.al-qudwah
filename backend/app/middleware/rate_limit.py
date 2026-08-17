"""ASGI middleware for Redis-backed API rate limiting."""

from __future__ import annotations

import json
from typing import Callable

from app.services.rate_limit_models import RateLimitResult
from app.services.rate_limit_service import (
    client_ip_from_headers,
    resolve_rate_limit,
)


class RateLimitMiddleware:
    def __init__(self, app: Callable):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        path = scope.get("path", "")
        method = scope.get("method", "GET")
        headers = {k.decode().lower(): v.decode() for k, v in scope.get("headers", [])}
        client_id = client_ip_from_headers(
            headers.get("x-forwarded-for"),
            scope.get("client", [None, None])[0],
        )

        result = resolve_rate_limit(path, method, client_id)
        if result is not None and not result.allowed:
            await self._send_rate_limited(send, result)
            return

        if result is None:
            await self.app(scope, receive, send)
            return

        await self._send_with_headers(scope, receive, send, result)

    async def _send_with_headers(self, scope, receive, send, result: RateLimitResult):
        async def send_wrapper(message):
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                headers.extend(self._rate_limit_headers(result))
                message = {**message, "headers": headers}
            await send(message)

        await self.app(scope, receive, send_wrapper)

    @staticmethod
    def _rate_limit_headers(result: RateLimitResult) -> list[tuple[bytes, bytes]]:
        return [
            (b"x-ratelimit-limit", str(result.limit).encode()),
            (b"x-ratelimit-remaining", str(result.remaining).encode()),
            (b"x-ratelimit-tier", result.tier.encode()),
        ]

    @staticmethod
    async def _send_rate_limited(send, result: RateLimitResult):
        body = json.dumps(
            {
                "detail": "Too many requests. Please slow down and try again shortly.",
                "retry_after_seconds": result.retry_after,
            }
        ).encode()
        headers = [
            (b"content-type", b"application/json"),
            (b"retry-after", str(result.retry_after).encode()),
            (b"x-ratelimit-limit", str(result.limit).encode()),
            (b"x-ratelimit-remaining", b"0"),
            (b"x-ratelimit-tier", result.tier.encode()),
        ]
        await send({"type": "http.response.start", "status": 429, "headers": headers})
        await send({"type": "http.response.body", "body": body, "more_body": False})
