-- Supabase schema reference (DO NOT RUN — your project already has these tables)
-- Use this to compare with backend models in backend/app/models/
--
-- Required LMS tables:
--   users, courses, sections, lessons, enrollments, progress
-- Supporting tables:
--   payments, subscriptions, phone_otp_codes
--
-- Key constraints the backend must satisfy on insert:
--   lessons.video_asset_id     Bunny Stream GUID (nullable until uploaded)
--   lessons.video_provider     bunny
--   lessons.duration_minutes   DEFAULT 0
--   courses.slug               UNIQUE (auto-generated on create)
--   courses.status             draft | published | archived

-- Patch-only script: safe to run on existing Supabase project
ALTER TABLE courses ADD COLUMN IF NOT EXISTS video_mode TEXT DEFAULT 'single';
ALTER TABLE courses ADD COLUMN IF NOT EXISTS slug TEXT;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS category TEXT;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS level TEXT DEFAULT 'beginner';
ALTER TABLE courses ADD COLUMN IF NOT EXISTS total_students INTEGER DEFAULT 0;

ALTER TABLE lessons ADD COLUMN IF NOT EXISTS video_provider TEXT DEFAULT 'bunny';
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS video_asset_id TEXT;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS video_status TEXT DEFAULT 'pending_upload';
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS video_duration_seconds INTEGER;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS video_max_height INTEGER;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS is_preview BOOLEAN DEFAULT FALSE;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE lessons DROP COLUMN IF EXISTS youtube_url;
ALTER TABLE lessons DROP COLUMN IF EXISTS youtube_video_id;
ALTER TABLE lessons DROP COLUMN IF EXISTS youtube_embed_url;

ALTER TABLE sections ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE sections ADD COLUMN IF NOT EXISTS is_locked BOOLEAN DEFAULT FALSE;
ALTER TABLE sections ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS progress_percentage NUMERIC DEFAULT 0;
ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE progress ADD COLUMN IF NOT EXISTS watch_duration_seconds INTEGER DEFAULT 0;
ALTER TABLE progress ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE progress ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
