from pydantic import field_validator
from pydantic_settings import BaseSettings
from typing import Optional, Tuple


class Settings(BaseSettings):
    DATABASE_URL: str  # set in backend/.env — never commit real values

    SUPABASE_URL: str
    SUPABASE_ANON_KEY: str
    SUPABASE_SERVICE_KEY: str
    SUPABASE_JWT_SECRET: Optional[str] = None

    # P0: short-lived access cookie (refresh via httpOnly refresh_token)
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    FRONTEND_URL: str = "http://localhost:3000"
    WEBSITE_URL: Optional[str] = None

    # Auth cookies (httpOnly access + refresh tokens)
    COOKIE_SECURE: bool = True
    COOKIE_SAMESITE: str = "lax"
    COOKIE_DOMAIN: Optional[str] = None
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30

    REQUEST_LOG_ENABLED: bool = True
    SHOW_ERROR_DETAILS: bool = True  # include exception message in 500 JSON (disable in production)

    # Twilio (optional - dev mode logs OTP to console)
    TWILIO_ACCOUNT_SID: Optional[str] = None
    TWILIO_AUTH_TOKEN: Optional[str] = None
    TWILIO_PHONE_NUMBER: Optional[str] = None
    TWILIO_MESSAGING_SERVICE_SID: Optional[str] = None

    # Bunny Stream (video upload/transcode/playback)
    BUNNY_STREAM_LIBRARY_ID: Optional[str] = None
    BUNNY_STREAM_API_KEY: Optional[str] = None
    BUNNY_STREAM_CDN_HOSTNAME: Optional[str] = None
    BUNNY_STREAM_WEBHOOK_SECRET: Optional[str] = None
    BUNNY_STREAM_TOKEN_KEY: Optional[str] = None
    BUNNY_STREAM_TOKEN_EXPIRY_SECONDS: int = 14400

    @field_validator(
        "BUNNY_STREAM_LIBRARY_ID",
        "BUNNY_STREAM_API_KEY",
        "BUNNY_STREAM_CDN_HOSTNAME",
        "BUNNY_STREAM_WEBHOOK_SECRET",
        "BUNNY_STREAM_TOKEN_KEY",
        mode="before",
    )
    @classmethod
    def strip_bunny_env(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return value
        if not isinstance(value, str):
            value = str(value)
        return value.strip().strip("'").strip('"')

    @field_validator("BUNNY_STREAM_TOKEN_EXPIRY_SECONDS")
    @classmethod
    def cap_bunny_token_expiry(cls, value: int) -> int:
        return min(max(60, value), 14400)

    SENTRY_DSN: Optional[str] = None

    # Stripe (course checkout — optional until keys are set)
    STRIPE_SECRET_KEY: Optional[str] = None
    STRIPE_WEBHOOK_SECRET: Optional[str] = None

    # Transactional email (Resend — optional)
    RESEND_API_KEY: Optional[str] = None
    EMAIL_FROM: str = "lms@example.com"

    # Redis (optional — analytics caching + rate limiting)
    REDIS_URL: Optional[str] = None
    REDIS_CACHE_TTL_SECONDS: int = 300
    REDIS_CACHE_TTL_LESSON_SECONDS: int = 45
    REDIS_DRAFT_TTL_SECONDS: int = 604800  # 7 days — create-course wizard drafts

    # Rate limiting (requires REDIS_URL; fails open when Redis is unavailable)
    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_WINDOW_SECONDS: int = 60
    RATE_LIMIT_READ_REQUESTS: int = 300
    RATE_LIMIT_WRITE_REQUESTS: int = 60
    RATE_LIMIT_AUTH_REQUESTS: int = 15
    RATE_LIMIT_WEBHOOK_REQUESTS: int = 500
    RATE_LIMIT_EXEMPT_PATHS: str = "/health,/docs,/redoc,/openapi.json"
    # When Redis is unavailable, enforce limits in-process instead of failing open.
    RATE_LIMIT_MEMORY_FALLBACK: bool = True

    @property
    def redis_enabled(self) -> bool:
        return bool(self.REDIS_URL and self.REDIS_URL.strip())

    @property
    def rate_limit_enabled(self) -> bool:
        return bool(self.RATE_LIMIT_ENABLED and self.redis_enabled)

    @property
    def rate_limit_exempt_paths(self) -> Tuple[str, ...]:
        return tuple(
            p.strip()
            for p in self.RATE_LIMIT_EXEMPT_PATHS.split(",")
            if p.strip()
        )

    def memory_rate_limit_for(self, tier_name: str) -> int:
        limits = {
            "read": self.RATE_LIMIT_READ_REQUESTS,
            "write": self.RATE_LIMIT_WRITE_REQUESTS,
            "auth": self.RATE_LIMIT_AUTH_REQUESTS,
            "webhook": self.RATE_LIMIT_WEBHOOK_REQUESTS,
        }
        return limits.get(tier_name, self.RATE_LIMIT_READ_REQUESTS)

    @property
    def bunny_stream_enabled(self) -> bool:
        return bool(
            (self.BUNNY_STREAM_LIBRARY_ID or "").strip()
            and (self.BUNNY_STREAM_API_KEY or "").strip()
            and (self.BUNNY_STREAM_CDN_HOSTNAME or "").strip()
        )

    @property
    def stripe_enabled(self) -> bool:
        return bool((self.STRIPE_SECRET_KEY or "").strip())

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"
        extra = "ignore"


settings = Settings()
