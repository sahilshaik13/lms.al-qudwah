"""API gateway middleware — request validation, IDs, and body limits."""

from __future__ import annotations

import json
import re
import uuid
from typing import Callable

MAX_BODY_BYTES = 25 * 1024 * 1024
API_PREFIX = "/api/v1"

_BLOCKED_PATH_RE = re.compile(r"(\.\.|%2e%2e|%00|\\x00)", re.IGNORECASE)


class ApiGatewayMiddleware:
    def __init__(self, app: Callable):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        path = scope.get("path", "")
        method = scope.get("method", "GET").upper()

        if not path.startswith(API_PREFIX):
            await self.app(scope, receive, send)
            return

        if _BLOCKED_PATH_RE.search(path):
            await self._reject(send, 400, "Invalid request path.")
            return

        headers = {k.decode().lower(): v.decode() for k, v in scope.get("headers", [])}
        content_length = headers.get("content-length")
        if content_length and method in {"POST", "PUT", "PATCH"}:
            try:
                if int(content_length) > MAX_BODY_BYTES:
                    await self._reject(send, 413, "Request body too large.")
                    return
            except ValueError:
                await self._reject(send, 400, "Invalid Content-Length header.")
                return

        request_id = headers.get("x-request-id") or str(uuid.uuid4())

        async def send_wrapper(message):
            if message["type"] == "http.response.start":
                response_headers = list(message.get("headers", []))
                if not any(h[0].lower() == b"x-request-id" for h in response_headers):
                    response_headers.append((b"x-request-id", request_id.encode()))
                response_headers.append((b"x-api-gateway", b"lms-backend"))
                message = {**message, "headers": response_headers}
            await send(message)

        scope_headers = list(scope.get("headers", []))
        if not any(k.decode().lower() == "x-request-id" for k, _ in scope_headers):
            scope_headers.append((b"x-request-id", request_id.encode()))
        scope = {**scope, "headers": scope_headers}

        await self.app(scope, receive, send_wrapper)

    @staticmethod
    async def _reject(send, status: int, detail: str) -> None:
        body = json.dumps({"detail": detail}).encode()
        await send(
            {
                "type": "http.response.start",
                "status": status,
                "headers": [
                    (b"content-type", b"application/json"),
                    (b"x-api-gateway", b"lms-backend"),
                ],
            }
        )
        await send({"type": "http.response.body", "body": body, "more_body": False})
