-- =============================================================================
-- Learning activity heatmap (login-based, GitHub-style dashboard)
-- Run in: Supabase Dashboard → SQL Editor
-- Safe to re-run.
--
-- Tracks per-student daily:
--   • login_count      — incremented on each app login
--   • completion_percentage — avg enrollment progress at login / progress update
--
-- Heatmap: grid starts at first enrollment_date; cell intensity = completion % on active days
-- (login, video watch, lesson complete, or quiz pass)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Table + columns (idempotent)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.learning_activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  activity_date DATE NOT NULL,
  minutes_watched INTEGER NOT NULL DEFAULT 0,
  lessons_completed INTEGER NOT NULL DEFAULT 0,
  quizzes_passed INTEGER NOT NULL DEFAULT 0,
  login_count INTEGER NOT NULL DEFAULT 0,
  completion_percentage NUMERIC(5,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, activity_date)
);

ALTER TABLE public.learning_activity
  ADD COLUMN IF NOT EXISTS login_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.learning_activity
  ADD COLUMN IF NOT EXISTS completion_percentage NUMERIC(5,2) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_learning_activity_user
  ON public.learning_activity (student_id, activity_date DESC);

-- -----------------------------------------------------------------------------
-- 2) Row Level Security
-- -----------------------------------------------------------------------------
ALTER TABLE public.learning_activity ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS learning_activity_select_own ON public.learning_activity;
CREATE POLICY learning_activity_select_own
  ON public.learning_activity
  FOR SELECT
  USING (student_id = auth.uid());

-- Writes go through FastAPI (service role / backend pool) — no client INSERT policy.

-- -----------------------------------------------------------------------------
-- 3) Realtime publication + replica identity (filtered postgres_changes)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'learning_activity'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.learning_activity;
    RAISE NOTICE 'Added public.learning_activity to supabase_realtime';
  END IF;
END $$;

ALTER TABLE public.learning_activity REPLICA IDENTITY FULL;

-- -----------------------------------------------------------------------------
-- 4) Backfill active days from completed lessons (safe to re-run)
-- -----------------------------------------------------------------------------
INSERT INTO public.learning_activity (
  id, student_id, activity_date, login_count, lessons_completed, completion_percentage
)
SELECT
  gen_random_uuid(),
  e.student_id,
  DATE(p.completed_at AT TIME ZONE 'UTC'),
  1,
  1,
  COALESCE(e.progress_percentage, 0)
FROM public.progress p
JOIN public.enrollments e ON e.id = p.enrollment_id
WHERE p.is_completed = TRUE
  AND p.completed_at IS NOT NULL
ON CONFLICT (student_id, activity_date) DO UPDATE SET
  lessons_completed = GREATEST(public.learning_activity.lessons_completed, 1),
  login_count = GREATEST(public.learning_activity.login_count, 1),
  completion_percentage = EXCLUDED.completion_percentage,
  updated_at = NOW();

-- Promote watch-only rows to active days
UPDATE public.learning_activity
SET login_count = GREATEST(login_count, 1)
WHERE login_count = 0
  AND (minutes_watched > 0 OR lessons_completed > 0 OR quizzes_passed > 0);

-- -----------------------------------------------------------------------------
-- Verify
-- -----------------------------------------------------------------------------
-- SELECT column_name, data_type
-- FROM information_schema.columns
-- WHERE table_schema = 'public' AND table_name = 'learning_activity'
-- ORDER BY ordinal_position;
