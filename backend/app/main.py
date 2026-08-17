from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings

if settings.SENTRY_DSN:
    import sentry_sdk

    sentry_sdk.init(
        dsn=settings.SENTRY_DSN,
        traces_sample_rate=0.1,
        environment="development" if settings.SHOW_ERROR_DETAILS else "production",
    )
from app.core.redis_client import close_redis, get_redis
from app.middleware.rate_limit import RateLimitMiddleware
from app.middleware.request_logging import RequestLoggingMiddleware
from app.middleware.security_headers import SecurityHeadersMiddleware
from app.api.exception_handlers import register_exception_handlers
from app.api.v1 import api_router
from sqlalchemy import text

from app.db.base import Base, engine
from app.db.migrate import ensure_schema
import app.models  # noqa: F401 - register SQLAlchemy models

ensure_schema()
Base.metadata.create_all(bind=engine)


@asynccontextmanager
async def lifespan(app: FastAPI):
    get_redis()
    yield
    close_redis()


app = FastAPI(
    title="lms.al-qudwah API",
    description="Learning Management System API",
    version="1.0.0",
    lifespan=lifespan,
)
# Allow local frontend origins (localhost, 127.0.0.1, LAN IPs on port 3000)
CORS_ORIGIN_REGEX = (
    r"https?://("
    r"localhost|127\.0\.0\.1|\[::1\]|::1"
    r"|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+"
    r"|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+"
    r"|[\w-]+\.vercel\.app"
    r")(:\d+)?"
)

if settings.REQUEST_LOG_ENABLED:
    app.add_middleware(RequestLoggingMiddleware)

app.add_middleware(RateLimitMiddleware)
app.add_middleware(SecurityHeadersMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin
        for origin in [
            settings.FRONTEND_URL.rstrip("/"),
            (settings.WEBSITE_URL or "").rstrip("/") or None,
            "https://al-qudwah.vercel.app",
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:3001",
        ]
        if origin
    ],
    allow_origin_regex=CORS_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)


register_exception_handlers(app)

app.include_router(api_router, prefix="/api/v1")


@app.get("/")
def root():
    return {
        "service": "lms.al-qudwah API",
        "docs": "/docs",
        "health": "/health",
        "api": "/api/v1",
    }


@app.get("/health")
def health_check():
    redis_ok = False
    if settings.redis_enabled:
        try:
            client = get_redis()
            redis_ok = client is not None
        except Exception:
            redis_ok = False
    rate_limit_status = "disabled"
    if settings.RATE_LIMIT_ENABLED:
        if not settings.redis_enabled:
            rate_limit_status = "needs_redis"
        elif redis_ok:
            rate_limit_status = "active"
        else:
            rate_limit_status = "fail_open"

    db_ok = False
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False

    bunny_status = "disabled"
    if settings.bunny_stream_enabled:
        from app.services.bunny_stream_service import ping_bunny_stream

        bunny_status = ping_bunny_stream()
    email_ok = bool((settings.RESEND_API_KEY or "").strip())
    stripe_ok = settings.stripe_enabled

    return {
        "status": "healthy" if db_ok else "degraded",
        "api": "rest",
        "rest_port": 8000,
        "db": "ok" if db_ok else "error",
        "redis": "ok" if redis_ok else ("disabled" if not settings.redis_enabled else "unavailable"),
        "bunny": bunny_status,
        "email": "ok" if email_ok else "disabled",
        "stripe": "ok" if stripe_ok else "disabled",
        "redis_cache": "connected" if redis_ok else ("disabled" if not settings.redis_enabled else "unavailable"),
        "rate_limit": rate_limit_status,
    }
