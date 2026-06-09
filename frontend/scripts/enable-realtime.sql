-- Enable Supabase Realtime for LMS tables
-- Safe to re-run: skips tables already in supabase_realtime

DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'enrollments',
    'courses',
    'sections',
    'lessons',
    'payments',
    'progress',
    'lesson_reactions',
    'lesson_comments'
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
