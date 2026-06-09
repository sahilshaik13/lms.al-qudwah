"""Apply lightweight schema patches for existing Supabase projects."""
import logging
from pathlib import Path

from sqlalchemy import inspect, text

from app.db.base import engine

logger = logging.getLogger(__name__)

RLS_FIX_SQL = Path(__file__).resolve().parents[2] / "scripts" / "fix-courses-rls-recursion.sql"


def run_migrations() -> None:
    # Only ADD missing columns — never drop tables. Matches Supabase production schema.
    columns = [
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_number TEXT",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_totp_enabled BOOLEAN DEFAULT FALSE",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_totp_secret TEXT",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_phone_otp_enabled BOOLEAN DEFAULT FALSE",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS login_email_password_enabled BOOLEAN DEFAULT TRUE",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS login_email_password_totp_enabled BOOLEAN DEFAULT FALSE",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS login_phone_otp_enabled BOOLEAN DEFAULT FALSE",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS passkey_enabled BOOLEAN DEFAULT FALSE",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS primary_login_method TEXT DEFAULT 'email_password'",
        "ALTER TABLE courses ADD COLUMN IF NOT EXISTS video_mode TEXT DEFAULT 'single'",
        "ALTER TABLE courses ADD COLUMN IF NOT EXISTS slug TEXT",
        "ALTER TABLE courses ADD COLUMN IF NOT EXISTS category TEXT",
        "ALTER TABLE courses ADD COLUMN IF NOT EXISTS level TEXT DEFAULT 'beginner'",
        "ALTER TABLE courses ADD COLUMN IF NOT EXISTS total_students INTEGER DEFAULT 0",
        "ALTER TABLE courses ALTER COLUMN price DROP DEFAULT",
        "UPDATE courses SET price = NULL WHERE price = 0",
        "ALTER TABLE lessons ADD COLUMN IF NOT EXISTS video_provider TEXT DEFAULT 'bunny'",
        "ALTER TABLE lessons ADD COLUMN IF NOT EXISTS video_asset_id TEXT",
        "ALTER TABLE lessons ADD COLUMN IF NOT EXISTS video_status TEXT DEFAULT 'pending_upload'",
        "ALTER TABLE lessons ADD COLUMN IF NOT EXISTS video_duration_seconds INTEGER",
        "ALTER TABLE lessons ADD COLUMN IF NOT EXISTS video_max_height INTEGER",
        "ALTER TABLE lessons ADD COLUMN IF NOT EXISTS is_preview BOOLEAN DEFAULT FALSE",
        "ALTER TABLE lessons ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()",
        "ALTER TABLE lessons DROP COLUMN IF EXISTS youtube_url",
        "ALTER TABLE lessons DROP COLUMN IF EXISTS youtube_video_id",
        "ALTER TABLE lessons DROP COLUMN IF EXISTS youtube_embed_url",
        "ALTER TABLE sections ADD COLUMN IF NOT EXISTS description TEXT",
        "ALTER TABLE sections ADD COLUMN IF NOT EXISTS is_locked BOOLEAN DEFAULT FALSE",
        "ALTER TABLE sections ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()",
        "ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS progress_percentage NUMERIC DEFAULT 0",
        "ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ",
        "ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW()",
        "ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()",
        "ALTER TABLE progress ADD COLUMN IF NOT EXISTS watch_duration_seconds INTEGER DEFAULT 0",
        "ALTER TABLE progress ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW()",
        "ALTER TABLE progress ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()",
        # Continue-where-you-left-off: remember the last lesson a student watched.
        "ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS last_lesson_id UUID REFERENCES lessons(id) ON DELETE SET NULL",
        "ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS last_watched_at TIMESTAMPTZ",
        """
        CREATE TABLE IF NOT EXISTS lesson_reactions (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            reaction TEXT NOT NULL CHECK (reaction IN ('like', 'dislike')),
            created_at TIMESTAMPTZ DEFAULT NOW(),
            UNIQUE (lesson_id, user_id)
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS lesson_comments (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            body TEXT NOT NULL,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS phone_otp_codes (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id UUID REFERENCES users(id) ON DELETE CASCADE,
            phone_number TEXT NOT NULL,
            code TEXT NOT NULL,
            expires_at TIMESTAMPTZ NOT NULL,
            used BOOLEAN DEFAULT FALSE,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )
        """,
        # ---- Performance indexes (P4 #25) — speed up dashboard, progress, catalog ----
        "CREATE INDEX IF NOT EXISTS idx_enrollments_student ON enrollments(student_id)",
        "CREATE INDEX IF NOT EXISTS idx_enrollments_course ON enrollments(course_id)",
        "CREATE INDEX IF NOT EXISTS idx_progress_enrollment ON progress(enrollment_id)",
        "CREATE INDEX IF NOT EXISTS idx_progress_lesson ON progress(lesson_id)",
        "CREATE INDEX IF NOT EXISTS idx_lessons_section ON lessons(section_id, order_index)",
        "CREATE INDEX IF NOT EXISTS idx_sections_course ON sections(course_id, order_index)",
        "CREATE INDEX IF NOT EXISTS idx_courses_status_created ON courses(status, created_at DESC)",
        "CREATE INDEX IF NOT EXISTS idx_lesson_reactions_lesson ON lesson_reactions(lesson_id)",
        "CREATE INDEX IF NOT EXISTS idx_lesson_comments_lesson ON lesson_comments(lesson_id, created_at DESC)",
    ]

    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS pgcrypto"))
        for statement in columns:
            conn.execute(text(statement))
    logger.info("Schema patches applied (Bunny video columns; legacy YouTube columns removed)")


def apply_courses_rls_fix() -> None:
    """Replace recursive courses RLS policies with SECURITY DEFINER helpers."""
    if not RLS_FIX_SQL.is_file():
        logger.debug("Courses RLS fix SQL not found at %s", RLS_FIX_SQL)
        return

    sql = RLS_FIX_SQL.read_text(encoding="utf-8")
    connection = engine.raw_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(sql)
        connection.commit()
        logger.info("Applied courses RLS recursion fix")
    except Exception as exc:
        connection.rollback()
        logger.warning(
            "Could not apply courses RLS fix automatically — "
            "run backend/scripts/fix-courses-rls-recursion.sql in Supabase SQL Editor: %s",
            exc,
        )
    finally:
        connection.close()


def ensure_schema() -> None:
    inspector = inspect(engine)
    if "users" not in inspector.get_table_names():
        return
    run_migrations()
    apply_courses_rls_fix()
