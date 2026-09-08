"""Apply lightweight schema patches for existing Supabase projects."""
import logging
from pathlib import Path

from sqlalchemy import inspect, text

from app.db.base import engine

logger = logging.getLogger(__name__)

RLS_FIX_SQL = Path(__file__).resolve().parents[2] / "scripts" / "fix-courses-rls-recursion.sql"
NOTIFICATIONS_RLS_SQL = (
    Path(__file__).resolve().parents[2] / "scripts" / "fix-notifications-rls.sql"
)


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
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_picture_svg TEXT",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_picture_url TEXT",
        """
        CREATE TABLE IF NOT EXISTS cookie_consents (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            device_id VARCHAR(64) NOT NULL UNIQUE,
            user_id UUID REFERENCES users(id) ON DELETE SET NULL,
            consent_version INTEGER NOT NULL DEFAULT 1,
            functional BOOLEAN NOT NULL DEFAULT FALSE,
            analytics BOOLEAN NOT NULL DEFAULT FALSE,
            updated_at TIMESTAMPTZ DEFAULT NOW()
        )
        """,
        "CREATE INDEX IF NOT EXISTS ix_cookie_consents_user_id ON cookie_consents (user_id)",
        "ALTER TABLE courses ADD COLUMN IF NOT EXISTS video_mode TEXT DEFAULT 'single'",
        "ALTER TABLE courses ADD COLUMN IF NOT EXISTS slug TEXT",
        "ALTER TABLE courses ADD COLUMN IF NOT EXISTS category TEXT",
        "ALTER TABLE courses ADD COLUMN IF NOT EXISTS level TEXT DEFAULT 'beginner'",
        "ALTER TABLE courses ADD COLUMN IF NOT EXISTS total_students INTEGER DEFAULT 0",
        "ALTER TABLE courses ADD COLUMN IF NOT EXISTS show_on_website BOOLEAN DEFAULT FALSE",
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
        # P0: DB-backed watch analytics (replaces Supabase Storage JSON blobs)
        """
        CREATE TABLE IF NOT EXISTS lesson_watch_sessions (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            last_position_seconds INTEGER DEFAULT 0,
            last_reported_position INTEGER DEFAULT 0,
            total_watch_seconds INTEGER DEFAULT 0,
            updated_at TIMESTAMPTZ DEFAULT NOW(),
            UNIQUE (lesson_id, user_id)
        )
        """,
        "ALTER TABLE lesson_watch_sessions ADD COLUMN IF NOT EXISTS last_reported_position INTEGER DEFAULT 0",
        """
        CREATE TABLE IF NOT EXISTS lesson_watch_buckets (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
            bucket_index INTEGER NOT NULL,
            view_count INTEGER DEFAULT 0,
            UNIQUE (lesson_id, bucket_index)
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS watch_events (
            id BIGSERIAL PRIMARY KEY,
            student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
            position_sec INTEGER NOT NULL,
            event_type TEXT NOT NULL CHECK (event_type IN ('heartbeat', 'skip_fwd', 'skip_bwd', 'drop')),
            recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_watch_events_lesson_recorded ON watch_events(lesson_id, recorded_at)",
        "CREATE INDEX IF NOT EXISTS idx_watch_events_student_recorded ON watch_events(student_id, recorded_at)",
        "CREATE INDEX IF NOT EXISTS idx_watch_events_lesson_type ON watch_events(lesson_id, event_type)",
        # P1: quizzes, certificates, lesson resources, chapters/captions
        "ALTER TABLE lessons ADD COLUMN IF NOT EXISTS chapters JSONB",
        "ALTER TABLE lessons ADD COLUMN IF NOT EXISTS video_uploaded_at TIMESTAMPTZ",
        "ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS trigger_at_seconds INTEGER",
        "ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS trigger_lesson_id UUID REFERENCES lessons(id) ON DELETE SET NULL",
        "ALTER TABLE quiz_questions ADD COLUMN IF NOT EXISTS lesson_id UUID REFERENCES lessons(id) ON DELETE SET NULL",
        """
        UPDATE quiz_questions q
        SET lesson_id = COALESCE(
            q.lesson_id,
            z.trigger_lesson_id,
            (
                SELECT l.id
                FROM lessons l
                WHERE l.section_id = z.section_id
                ORDER BY l.order_index DESC
                LIMIT 1
            )
        )
        FROM quizzes z
        WHERE z.id = q.quiz_id AND q.lesson_id IS NULL
        """,
        "ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS show_answers BOOLEAN DEFAULT TRUE",
        "ALTER TABLE lessons ADD COLUMN IF NOT EXISTS captions_available BOOLEAN DEFAULT FALSE",
        "ALTER TABLE lessons ADD COLUMN IF NOT EXISTS caption_languages TEXT[] DEFAULT '{}'",
        """
        CREATE TABLE IF NOT EXISTS quizzes (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            pass_score INTEGER NOT NULL DEFAULT 70,
            attempts_allowed INTEGER NOT NULL DEFAULT 3,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW(),
            UNIQUE (lesson_id)
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS quiz_questions (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
            question TEXT NOT NULL,
            type TEXT NOT NULL CHECK (type IN ('mcq', 'true_false', 'short_answer')),
            options JSONB,
            position INTEGER NOT NULL DEFAULT 0,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS quiz_attempts (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
            student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            answers JSONB NOT NULL DEFAULT '{}',
            score INTEGER,
            passed BOOLEAN,
            submitted_at TIMESTAMPTZ DEFAULT NOW()
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_quiz_attempts_student ON quiz_attempts(student_id, quiz_id)",
        """
        CREATE TABLE IF NOT EXISTS certificates (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
            issued_at TIMESTAMPTZ DEFAULT NOW(),
            verify_token TEXT UNIQUE NOT NULL DEFAULT gen_random_uuid()::TEXT,
            pdf_url TEXT,
            UNIQUE (student_id, course_id)
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_certificates_verify ON certificates(verify_token)",
        """
        CREATE TABLE IF NOT EXISTS lesson_resources (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            file_url TEXT NOT NULL,
            file_type TEXT,
            file_size_bytes BIGINT,
            position INTEGER NOT NULL DEFAULT 0,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_lesson_resources_lesson ON lesson_resources(lesson_id, position)",
        # Quiz v1.0 completion
        "ALTER TABLE lessons ADD COLUMN IF NOT EXISTS has_quiz BOOLEAN DEFAULT FALSE",
        "ALTER TABLE lessons ADD COLUMN IF NOT EXISTS instructor_notes TEXT",
        "ALTER TABLE lessons ADD COLUMN IF NOT EXISTS key_takeaways JSONB DEFAULT '[]'::jsonb",
        "ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS show_answers BOOLEAN DEFAULT TRUE",
        "ALTER TABLE quiz_questions ADD COLUMN IF NOT EXISTS explanation TEXT",
        "ALTER TABLE quiz_questions ADD COLUMN IF NOT EXISTS points INTEGER DEFAULT 1",
        "ALTER TABLE quiz_attempts ADD COLUMN IF NOT EXISTS attempt_number INTEGER DEFAULT 1",
        """
        CREATE TABLE IF NOT EXISTS notifications (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            type TEXT NOT NULL,
            title TEXT NOT NULL,
            body TEXT,
            is_read BOOLEAN DEFAULT FALSE,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC)",
        """
        CREATE TABLE IF NOT EXISTS learning_activity (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            activity_date DATE NOT NULL,
            minutes_watched INTEGER DEFAULT 0,
            lessons_completed INTEGER DEFAULT 0,
            quizzes_passed INTEGER DEFAULT 0,
            updated_at TIMESTAMPTZ DEFAULT NOW(),
            UNIQUE (student_id, activity_date)
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_learning_activity_user ON learning_activity(student_id, activity_date DESC)",
        "ALTER TABLE learning_activity ADD COLUMN IF NOT EXISTS login_count INTEGER DEFAULT 0",
        "ALTER TABLE learning_activity ADD COLUMN IF NOT EXISTS completion_percentage NUMERIC(5,2) DEFAULT 0",
        "ALTER TABLE sections ADD COLUMN IF NOT EXISTS has_quiz BOOLEAN DEFAULT FALSE",
        "ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS section_id UUID REFERENCES sections(id) ON DELETE CASCADE",
        """
        DO $$
        BEGIN
          IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_name = 'quizzes' AND column_name = 'lesson_id'
          ) THEN
            UPDATE quizzes q
            SET section_id = l.section_id
            FROM lessons l
            WHERE q.lesson_id = l.id AND q.section_id IS NULL;
          END IF;
        END $$;
        """,
        "ALTER TABLE quizzes DROP CONSTRAINT IF EXISTS uq_quiz_lesson",
        "ALTER TABLE quizzes DROP COLUMN IF EXISTS lesson_id",
        "ALTER TABLE quizzes DROP CONSTRAINT IF EXISTS uq_quiz_section",
        "ALTER TABLE quizzes ADD CONSTRAINT uq_quiz_section UNIQUE (section_id)",
        "UPDATE sections SET has_quiz = TRUE WHERE id IN (SELECT section_id FROM quizzes WHERE section_id IS NOT NULL)",
        "UPDATE lessons SET has_quiz = FALSE",
        """
        CREATE TABLE IF NOT EXISTS record_archives (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            archive_type TEXT NOT NULL CHECK (archive_type IN ('course', 'student')),
            entity_id UUID NOT NULL,
            title TEXT NOT NULL,
            snapshot JSONB NOT NULL DEFAULT '{}',
            stats JSONB NOT NULL DEFAULT '{}',
            deleted_by UUID NOT NULL REFERENCES users(id),
            deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_record_archives_type ON record_archives(archive_type, deleted_at DESC)",
        "CREATE INDEX IF NOT EXISTS idx_record_archives_entity ON record_archives(entity_id)",
        # P1: full-text course search
        "ALTER TABLE courses ADD COLUMN IF NOT EXISTS search_vector TSVECTOR",
        "CREATE INDEX IF NOT EXISTS idx_courses_search ON courses USING GIN(search_vector)",
        """
        CREATE OR REPLACE FUNCTION courses_search_vector_update() RETURNS trigger AS $$
        BEGIN
          NEW.search_vector :=
            setweight(to_tsvector('english', coalesce(NEW.title, '')), 'A') ||
            setweight(to_tsvector('english', coalesce(NEW.description, '')), 'B') ||
            setweight(to_tsvector('english', coalesce(NEW.category, '')), 'C');
          RETURN NEW;
        END
        $$ LANGUAGE plpgsql;
        """,
        "DROP TRIGGER IF EXISTS courses_search_vector_update ON courses",
        """
        CREATE TRIGGER courses_search_vector_update
        BEFORE INSERT OR UPDATE OF title, description, category ON courses
        FOR EACH ROW EXECUTE FUNCTION courses_search_vector_update();
        """,
        """
        UPDATE courses SET title = title
        WHERE search_vector IS NULL AND title IS NOT NULL;
        """,
        # Wave 3: student notes + course reviews
        """
        CREATE TABLE IF NOT EXISTS student_lesson_notes (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
            content TEXT NOT NULL,
            timestamp_sec INTEGER,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_student_notes_student ON student_lesson_notes(student_id)",
        "CREATE INDEX IF NOT EXISTS idx_student_notes_lesson ON student_lesson_notes(lesson_id)",
        """
        CREATE TABLE IF NOT EXISTS course_reviews (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
            student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
            review_text TEXT,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            UNIQUE (course_id, student_id)
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_reviews_course ON course_reviews(course_id, created_at DESC)",
        # Wave 4: announcements, coupons, enrollment coupon tracking
        """
        CREATE TABLE IF NOT EXISTS course_announcements (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
            instructor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            body TEXT NOT NULL,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_announcements_course ON course_announcements(course_id, created_at DESC)",
        """
        CREATE TABLE IF NOT EXISTS coupons (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            code TEXT UNIQUE NOT NULL,
            discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
            discount_val NUMERIC(10,2) NOT NULL,
            max_uses INTEGER,
            used_count INTEGER DEFAULT 0,
            expires_at TIMESTAMPTZ,
            course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_coupons_code ON coupons(code)",
        "ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS coupon_id UUID REFERENCES coupons(id) ON DELETE SET NULL",
        "ALTER TABLE coupons ADD COLUMN IF NOT EXISTS first_enrollment_only BOOLEAN DEFAULT FALSE",
        """
        CREATE TABLE IF NOT EXISTS user_device_sessions (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            device_label VARCHAR(120) NOT NULL,
            user_agent TEXT,
            ip_address VARCHAR(64),
            last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            revoked_at TIMESTAMPTZ
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_user_device_sessions_user ON user_device_sessions (user_id, last_seen_at DESC)",
        """
        DO $$
        DECLARE r RECORD;
        BEGIN
            FOR r IN (
                SELECT conname
                FROM pg_constraint
                WHERE conrelid = 'payments'::regclass
                  AND contype = 'f'
                  AND pg_get_constraintdef(oid) LIKE '%course_id%'
            ) LOOP
                EXECUTE format('ALTER TABLE payments DROP CONSTRAINT %I', r.conname);
            END LOOP;
        END $$;
        """,
        """
        ALTER TABLE payments
        ADD CONSTRAINT payments_course_id_fkey
        FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE SET NULL
        """,
        "ALTER TABLE payments ADD COLUMN IF NOT EXISTS instructor_id UUID REFERENCES users(id)",
        "ALTER TABLE payments ADD COLUMN IF NOT EXISTS deleted_course_id UUID",
        "ALTER TABLE payments ADD COLUMN IF NOT EXISTS course_title_snapshot TEXT",
        "ALTER TABLE payments ALTER COLUMN course_id DROP NOT NULL",
        """
        UPDATE payments AS p
        SET instructor_id = c.instructor_id,
            course_title_snapshot = COALESCE(p.course_title_snapshot, c.title)
        FROM courses AS c
        WHERE p.course_id = c.id
          AND (p.instructor_id IS NULL OR p.course_title_snapshot IS NULL)
        """,
        """
        CREATE TABLE IF NOT EXISTS video_playback_locks (
            user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            holder_session_id UUID NOT NULL REFERENCES user_device_sessions(id) ON DELETE CASCADE,
            lesson_id UUID REFERENCES lessons(id) ON DELETE SET NULL,
            device_label VARCHAR(120) NOT NULL,
            last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        """,
    ]

    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS pgcrypto"))
        for statement in columns:
            conn.execute(text(statement))
    logger.info("Schema patches applied (Bunny video columns; legacy YouTube columns removed)")


def apply_notifications_rls_fix() -> None:
    """Allow authenticated users to receive Realtime events for their notifications."""
    if not NOTIFICATIONS_RLS_SQL.is_file():
        logger.debug("Notifications RLS fix SQL not found at %s", NOTIFICATIONS_RLS_SQL)
        return

    sql = NOTIFICATIONS_RLS_SQL.read_text(encoding="utf-8")
    connection = engine.raw_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(sql)
        connection.commit()
        logger.info("Applied notifications RLS policies")
    except Exception as exc:
        connection.rollback()
        logger.warning(
            "Could not apply notifications RLS fix automatically — "
            "run backend/scripts/fix-notifications-rls.sql in Supabase SQL Editor: %s",
            exc,
        )
    finally:
        connection.close()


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
    apply_notifications_rls_fix()
