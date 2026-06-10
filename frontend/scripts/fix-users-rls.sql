-- Fix infinite recursion in RLS policies (error 42P17)
-- Run this in Supabase SQL Editor
-- For courses/enrollments recursion only, see fix-courses-rls-recursion.sql

-- users: drop every policy (clears dashboard experiments that cause 42P17 loops)
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'users'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.users', pol.policyname);
  END LOOP;
END $$;

-- users: keep policies simple — never reference other tables
DROP POLICY IF EXISTS "Users can read their own profile" ON users;
CREATE POLICY "Users can read their own profile" ON users
  FOR SELECT USING (id = auth.uid());

DROP POLICY IF EXISTS "Users can insert their own profile" ON users;
CREATE POLICY "Users can insert their own profile" ON users
  FOR INSERT WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "Users can update their own profile" ON users;
CREATE POLICY "Users can update their own profile" ON users
  FOR UPDATE USING (id = auth.uid());

-- courses: use SECURITY DEFINER helpers — see fix-courses-rls-recursion.sql for full script.
-- Minimal course policies below; run fix-courses-rls-recursion.sql if you see error 42P17.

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

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_enrolled_in_course(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.is_enrolled_in_course(uuid) TO authenticated, anon;

-- courses: split FOR ALL policy to avoid RLS recursion on joins
DROP POLICY IF EXISTS "Instructors can manage their courses" ON courses;
DROP POLICY IF EXISTS "Published courses are readable" ON courses;
DROP POLICY IF EXISTS "Instructors can select their courses" ON courses;
DROP POLICY IF EXISTS "Instructors can insert courses" ON courses;
DROP POLICY IF EXISTS "Instructors can update their courses" ON courses;
DROP POLICY IF EXISTS "Instructors can delete their courses" ON courses;
DROP POLICY IF EXISTS "Students can read enrolled courses" ON courses;
DROP POLICY IF EXISTS "Admins can select all courses" ON courses;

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

-- enrollments: allow students to read and create their own
DROP POLICY IF EXISTS "Students can read their enrollments" ON enrollments;
CREATE POLICY "Students can read their enrollments" ON enrollments
  FOR SELECT USING (student_id = auth.uid());

DROP POLICY IF EXISTS "Students can create their enrollments" ON enrollments;
CREATE POLICY "Students can create their enrollments" ON enrollments
  FOR INSERT WITH CHECK (student_id = auth.uid());

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.users (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    'student'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
