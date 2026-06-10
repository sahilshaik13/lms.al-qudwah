-- =============================================================================
-- Supabase Realtime for lms.al-qudwah
-- Run in: Supabase Dashboard → SQL Editor (paste all, Run)
-- Safe to re-run.
--
-- What this enables:
--   • Student dashboard: new enrollments appear live (enrollments)
--   • Public /courses catalog: new published courses appear live (courses, sections, lessons)
--   • Admin: course list + analytics refresh on data changes
--   • Notifications bell: live quiz-pass / certificate alerts
--   • Course player: progress + enrollment updates live
--   • Certificates page: new certificate appears on course completion
--
-- Prerequisites:
--   • RLS policies from fix-courses-rls-recursion.sql / fix-users-rls.sql
--   • Backend SUPABASE_JWT_SECRET + frontend NEXT_PUBLIC_SUPABASE_* env vars
--   • App calls GET /api/v1/auth/realtime-token for authenticated pub/sub
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Add tables to the supabase_realtime publication
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'users',
    'courses',
    'sections',
    'lessons',
    'enrollments',
    'progress',
    'payments',
    'lesson_reactions',
    'lesson_comments',
    'lesson_watch_sessions',
    'watch_events',
    'notifications',
    'certificates',
    'quiz_attempts',
    'quizzes',
    'learning_activity'
  ];
BEGIN
  FOREACH t IN ARRAY tables
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      RAISE NOTICE 'Added public.% to supabase_realtime', t;
    ELSE
      RAISE NOTICE 'Skipped public.% (already in supabase_realtime)', t;
    END IF;
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 2) REPLICA IDENTITY FULL (required for filtered postgres_changes subscriptions)
--    e.g. enrollments?student_id=eq.<uuid>, courses?instructor_id=eq.<uuid>
-- -----------------------------------------------------------------------------
ALTER TABLE public.enrollments        REPLICA IDENTITY FULL;
ALTER TABLE public.courses            REPLICA IDENTITY FULL;
ALTER TABLE public.sections           REPLICA IDENTITY FULL;
ALTER TABLE public.lessons            REPLICA IDENTITY FULL;
ALTER TABLE public.progress           REPLICA IDENTITY FULL;
ALTER TABLE public.payments           REPLICA IDENTITY FULL;
ALTER TABLE public.lesson_reactions   REPLICA IDENTITY FULL;
ALTER TABLE public.lesson_comments    REPLICA IDENTITY FULL;
ALTER TABLE public.lesson_watch_sessions REPLICA IDENTITY FULL;
ALTER TABLE public.notifications      REPLICA IDENTITY FULL;
ALTER TABLE public.certificates       REPLICA IDENTITY FULL;
ALTER TABLE public.quiz_attempts      REPLICA IDENTITY FULL;
ALTER TABLE public.watch_events       REPLICA IDENTITY DEFAULT;
ALTER TABLE public.learning_activity  REPLICA IDENTITY FULL;

-- -----------------------------------------------------------------------------
-- 3) Notifications RLS (required for Realtime INSERT delivery to each user)
-- -----------------------------------------------------------------------------
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own notifications" ON public.notifications;
CREATE POLICY "Users read own notifications" ON public.notifications
  FOR SELECT USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
CREATE POLICY "Users update own notifications" ON public.notifications
  FOR UPDATE USING (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 4) Verify (optional — inspect results in SQL Editor)
-- -----------------------------------------------------------------------------
-- Tables in realtime publication:
SELECT schemaname, tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
  AND schemaname = 'public'
ORDER BY tablename;

-- Replica identity (should be 'f' = FULL for rows above):
SELECT c.relname AS table_name, c.relreplident AS replica_identity
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN (
    'enrollments', 'courses', 'sections', 'lessons',
    'progress', 'payments', 'lesson_reactions', 'lesson_comments'
  )
ORDER BY c.relname;
-- relreplident: d = default, f = full, n = nothing, i = index
