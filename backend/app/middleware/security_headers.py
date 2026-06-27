"""ASGI middleware that adds security headers and blocks known AI/scraper bots."""

from __future__ import annotations

import json
import re
from typing import Callable

BLOCKED_USER_AGENTS = re.compile(
    r"(GPTBot|ChatGPT-User|Google-Extended|CCBot|anthropic-ai|Claude-Web"
    r"|Bytespider|cohere-ai|Diffbot|PerplexityBot|Amazonbot|FacebookBot"
    r"|Meta-ExternalAgent|Omgilibot|YouBot|AhrefsBot|SemrushBot|MJ12bot"
    r"|DotBot|BLEXBot|DataForSeoBot|PetalBot|Sogou|YandexBot)",
    re.IGNORECASE,
)

SECURITY_HEADERS = [
    (b"x-content-type-options", b"nosniff"),
    (b"x-frame-options", b"SAMEORIGIN"),
    (b"x-xss-protection", b"1; mode=block"),
    (b"referrer-policy", b"strict-origin-when-cross-origin"),
    (b"permissions-policy", b"camera=(), microphone=(), geolocation=(), interest-cohort=()"),
    (b"strict-transport-security", b"max-age=63072000; includeSubDomains; preload"),
    (b"x-robots-tag", b"noindex, nofollow, noarchive, nosnippet"),
    (b"x-permitted-cross-domain-policies", b"none"),
]


class SecurityHeadersMiddleware:
    def __init__(self, app: Callable):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = {k.decode().lower(): v.decode() for k, v in scope.get("headers", [])}
        user_agent = headers.get("user-agent", "")

        if BLOCKED_USER_AGENTS.search(user_agent):
            body = json.dumps({"detail": "Forbidden"}).encode()
            await send({
                "type": "http.response.start",
                "status": 403,
                "headers": [
                    (b"content-type", b"application/json"),
                    (b"content-length", str(len(body)).encode()),
                    (b"x-robots-tag", b"noindex, nofollow"),
                ],
            })
            await send({"type": "http.response.body", "body": body})
            return

        async def send_with_security_headers(message):
            if message["type"] == "http.response.start":
                existing = list(message.get("headers", []))
                existing_keys = {k for k, _ in existing}
                for key, value in SECURITY_HEADERS:
                    if key not in existing_keys:
                        existing.append((key, value))
                message = {**message, "headers": existing}
            await send(message)

        await self.app(scope, receive, send_with_security_headers)
