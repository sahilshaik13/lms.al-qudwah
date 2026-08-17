-- Fix: infinite recursion detected in policy for relation "courses" (42P17)
-- Cause: courses policy queries enrollments, enrollments/sections/lessons query courses → loop.
-- Run in Supabase SQL Editor (safe to re-run).

-- ---------------------------------------------------------------------------
-- Helper functions (SECURITY DEFINER bypasses RLS on the inner query)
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

CREATE OR REPLACE FUNCTION public.is_enrolled_in_course(course_uuid uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.enrollments
    WHERE course_id = course_uuid AND student_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_published_course(course_uuid uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.courses
    WHERE id = course_uuid AND status = 'published'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_section_in_published_course(section_uuid uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sections s
    JOIN public.courses c ON c.id = s.course_id
    WHERE s.id = section_uuid AND c.status = 'published'
  );
$$;

CREATE OR REPLACE FUNCTION public.owns_enrollment(enrollment_uuid uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.enrollments
    WHERE id = enrollment_uuid AND student_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_enrolled_in_course(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_published_course(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_section_in_published_course(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.owns_enrollment(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.is_enrolled_in_course(uuid) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.is_published_course(uuid) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.is_section_in_published_course(uuid) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.owns_enrollment(uuid) TO authenticated, anon;

-- ---------------------------------------------------------------------------
-- courses
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Instructors can manage their courses" ON courses;
DROP POLICY IF EXISTS "Published courses are readable" ON courses;
DROP POLICY IF EXISTS "Instructors can select their courses" ON courses;
DROP POLICY IF EXISTS "Students can read enrolled courses" ON courses;
DROP POLICY IF EXISTS "Admins can select all courses" ON courses;
DROP POLICY IF EXISTS "Instructors can insert courses" ON courses;
DROP POLICY IF EXISTS "Instructors can update their courses" ON courses;
DROP POLICY IF EXISTS "Instructors can delete their courses" ON courses;

CREATE POLICY "Published courses are readable" ON courses
  FOR SELECT USING (status = 'published');

CREATE POLICY "Admins can select all courses" ON courses
  FOR SELECT USING (public.is_admin());

CREATE POLICY "Instructors can select their courses" ON courses
  FOR SELECT USING (instructor_id = auth.uid());

CREATE POLICY "Students can read enrolled courses" ON courses
  FOR SELECT USING (public.is_enrolled_in_course(id));

CREATE POLICY "Instructors can insert courses" ON courses
  FOR INSERT WITH CHECK (instructor_id = auth.uid() OR public.is_admin());

CREATE POLICY "Instructors can update their courses" ON courses
  FOR UPDATE USING (instructor_id = auth.uid() OR public.is_admin());

CREATE POLICY "Instructors can delete their courses" ON courses
  FOR DELETE USING (instructor_id = auth.uid() OR public.is_admin());

-- ---------------------------------------------------------------------------
-- sections & lessons (avoid courses ↔ sections ↔ lessons loops)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Sections of published courses readable" ON sections;
CREATE POLICY "Sections of published courses readable" ON sections
  FOR SELECT USING (public.is_published_course(course_id));

DROP POLICY IF EXISTS "Lessons of published courses readable" ON lessons;
CREATE POLICY "Lessons of published courses readable" ON lessons
  FOR SELECT USING (public.is_section_in_published_course(section_id));

-- ---------------------------------------------------------------------------
-- progress (avoid enrollments ↔ progress loops)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Students can manage their progress" ON progress;
CREATE POLICY "Students can manage their progress" ON progress
  FOR ALL USING (public.owns_enrollment(enrollment_id));
