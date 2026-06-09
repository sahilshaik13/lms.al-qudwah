"""Global FastAPI exception handlers — consistent JSON error responses."""

from __future__ import annotations

import logging

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError, ResponseValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.config import settings

logger = logging.getLogger(__name__)


def _error_body(
    *,
    detail: str,
    status_code: int,
    code: str,
    extra: dict | None = None,
) -> dict:
    body: dict = {
        "detail": detail,
        "code": code,
        "status": status_code,
    }
    if extra:
        body.update(extra)
    return body


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(HTTPException)
    async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
        detail = exc.detail
        if isinstance(detail, list):
            message = "; ".join(
                str(item.get("msg", item)) if isinstance(item, dict) else str(item)
                for item in detail
            )
        else:
            message = str(detail)

        code = f"http_{exc.status_code}"
        return JSONResponse(
            status_code=exc.status_code,
            content=_error_body(detail=message, status_code=exc.status_code, code=code),
        )

    @app.exception_handler(StarletteHTTPException)
    async def starlette_http_exception_handler(
        _request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=_error_body(
                detail=str(exc.detail),
                status_code=exc.status_code,
                code=f"http_{exc.status_code}",
            ),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        messages = []
        for error in exc.errors():
            loc = ".".join(str(part) for part in error.get("loc", []) if part != "body")
            msg = error.get("msg", "Invalid value")
            messages.append(f"{loc}: {msg}" if loc else msg)

        return JSONResponse(
            status_code=422,
            content=_error_body(
                detail="; ".join(messages) or "Validation failed",
                status_code=422,
                code="validation_error",
                extra={"errors": exc.errors()},
            ),
        )

    @app.exception_handler(IntegrityError)
    async def integrity_error_handler(
        _request: Request, exc: IntegrityError
    ) -> JSONResponse:
        logger.exception("Database integrity error")
        message = "Database constraint violation."
        if settings.SHOW_ERROR_DETAILS and exc.orig:
            message = f"{message} ({exc.orig})"
        return JSONResponse(
            status_code=500,
            content=_error_body(detail=message, status_code=500, code="integrity_error"),
        )

    @app.exception_handler(ResponseValidationError)
    async def response_validation_handler(
        request: Request, exc: ResponseValidationError
    ) -> JSONResponse:
        logger.exception("Response validation failed on %s %s", request.method, request.url.path)
        message = "Server response validation failed."
        if settings.SHOW_ERROR_DETAILS:
            message = f"{message} {exc}"
        return JSONResponse(
            status_code=500,
            content=_error_body(detail=message, status_code=500, code="response_validation_error"),
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(
        request: Request, exc: Exception
    ) -> JSONResponse:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        message = "An unexpected server error occurred."
        if settings.SHOW_ERROR_DETAILS:
            message = f"{message} ({type(exc).__name__}: {exc})"
        return JSONResponse(
            status_code=500,
            content=_error_body(
                detail=message,
                status_code=500,
                code="internal_error",
            ),
        )
