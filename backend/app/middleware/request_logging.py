"""Log REST requests for hybrid dev visibility (browser -> FastAPI)."""

from __future__ import annotations

import logging
import time
from typing import Callable

logger = logging.getLogger("lms.rest")


class RequestLoggingMiddleware:
    def __init__(self, app: Callable):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        method = scope.get("method", "GET")
        path = scope.get("path", "")
        start = time.perf_counter()
        status_code = 500

        async def send_wrapper(message):
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = message.get("status", 500)
            await send(message)

        await self.app(scope, receive, send_wrapper)
        elapsed_ms = (time.perf_counter() - start) * 1000
        line = f"{method} {path} -> {status_code} ({elapsed_ms:.0f}ms)"
        logger.info(line)
        if path.startswith("/api/") or path == "/health":
            print(f"[lms.rest] {line}", flush=True)
