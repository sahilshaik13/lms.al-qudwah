-- Lesson engagement in PostgreSQL + watch analytics in Supabase Storage
--
-- WATCH DATA (retention, viewers, watch time):
--   Supabase Storage bucket `analytics`  →  run setup-storage.sql
--   Path: {course_id}/{lesson_id}.json
--
-- ENGAGEMENT DATA (likes, dislikes, comments):
--   Tables below + RLS policies
--
-- Requires: is_admin() from fix-users-rls.sql (re-defined here if missing)
-- Safe to re-run.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS lesson_reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reaction TEXT NOT NULL CHECK (reaction IN ('like', 'dislike')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (lesson_id, user_id)
);

CREATE TABLE IF NOT EXISTS lesson_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Legacy (optional) — watch metrics now live in Storage bucket `analytics`
CREATE TABLE IF NOT EXISTS lesson_watch_buckets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  bucket_index INTEGER NOT NULL,
  view_count INTEGER NOT NULL DEFAULT 0,
  UNIQUE (lesson_id, bucket_index)
);

CREATE TABLE IF NOT EXISTS lesson_watch_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_position_seconds INTEGER DEFAULT 0,
  total_watch_seconds INTEGER DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (lesson_id, user_id)
);

-- ---------------------------------------------------------------------------
-- SECURITY DEFINER helpers (avoid courses ↔ enrollments ↔ lessons recursion)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_enrolled_in_lesson(lesson_uuid uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.lessons l
    JOIN public.sections s ON s.id = l.section_id
    JOIN public.enrollments e ON e.course_id = s.course_id
    WHERE l.id = lesson_uuid AND e.student_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_instructor_of_lesson(lesson_uuid uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.lessons l
    JOIN public.sections s ON s.id = l.section_id
    JOIN public.courses c ON c.id = s.course_id
    WHERE l.id = lesson_uuid AND c.instructor_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_enrolled_in_lesson(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_instructor_of_lesson(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.is_enrolled_in_lesson(uuid) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.is_instructor_of_lesson(uuid) TO authenticated, anon;

-- ---------------------------------------------------------------------------
-- Enable RLS
-- ---------------------------------------------------------------------------

ALTER TABLE lesson_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE lesson_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE lesson_watch_buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE lesson_watch_sessions ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- lesson_reactions
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Students read own reactions" ON lesson_reactions;
DROP POLICY IF EXISTS "Students insert own reactions" ON lesson_reactions;
DROP POLICY IF EXISTS "Students update own reactions" ON lesson_reactions;
DROP POLICY IF EXISTS "Students delete own reactions" ON lesson_reactions;
DROP POLICY IF EXISTS "Instructors read lesson reactions" ON lesson_reactions;
DROP POLICY IF EXISTS "Admins read lesson reactions" ON lesson_reactions;

CREATE POLICY "Students read own reactions" ON lesson_reactions
  FOR SELECT USING (user_id = auth.uid());

CREATE POLICY "Instructors read lesson reactions" ON lesson_reactions
  FOR SELECT USING (public.is_instructor_of_lesson(lesson_id));

CREATE POLICY "Admins read lesson reactions" ON lesson_reactions
  FOR SELECT USING (public.is_admin());

CREATE POLICY "Students insert own reactions" ON lesson_reactions
  FOR INSERT WITH CHECK (
    user_id = auth.uid()
    AND public.is_enrolled_in_lesson(lesson_id)
  );

CREATE POLICY "Students update own reactions" ON lesson_reactions
  FOR UPDATE USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_enrolled_in_lesson(lesson_id)
  );

CREATE POLICY "Students delete own reactions" ON lesson_reactions
  FOR DELETE USING (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- lesson_comments
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Enrolled students read lesson comments" ON lesson_comments;
DROP POLICY IF EXISTS "Students insert own comments" ON lesson_comments;
DROP POLICY IF EXISTS "Students update own comments" ON lesson_comments;
DROP POLICY IF EXISTS "Students delete own comments" ON lesson_comments;
DROP POLICY IF EXISTS "Instructors read lesson comments" ON lesson_comments;
DROP POLICY IF EXISTS "Admins read lesson comments" ON lesson_comments;

CREATE POLICY "Enrolled students read lesson comments" ON lesson_comments
  FOR SELECT USING (public.is_enrolled_in_lesson(lesson_id));

CREATE POLICY "Instructors read lesson comments" ON lesson_comments
  FOR SELECT USING (public.is_instructor_of_lesson(lesson_id));

CREATE POLICY "Admins read lesson comments" ON lesson_comments
  FOR SELECT USING (public.is_admin());

CREATE POLICY "Students insert own comments" ON lesson_comments
  FOR INSERT WITH CHECK (
    user_id = auth.uid()
    AND public.is_enrolled_in_lesson(lesson_id)
  );

CREATE POLICY "Students update own comments" ON lesson_comments
  FOR UPDATE USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Students delete own comments" ON lesson_comments
  FOR DELETE USING (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Legacy watch tables: RLS on, no client policies (FastAPI service role only)
-- ---------------------------------------------------------------------------
-- Direct Supabase client access is denied; backend bypasses RLS via service role.
