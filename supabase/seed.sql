-- ============================================================================
-- FARIS LMS - COMPLETE SUPABASE SQL SEED FILE
-- ============================================================================
-- This file contains:
-- 1. All database tables with proper relationships
-- 2. Row Level Security (RLS) policies for Supabase Auth
-- 3. Indexes for performance
-- 4. Seed data for testing
-- ============================================================================

-- ============================================================================
-- 1. CREATE TABLES
-- ============================================================================

-- Users table (extends Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin', 'instructor')),
  bio TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Courses table
CREATE TABLE IF NOT EXISTS public.courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  slug TEXT UNIQUE,
  description TEXT,
  instructor_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  category TEXT,
  level TEXT CHECK (level IN ('beginner', 'intermediate', 'advanced')) DEFAULT 'beginner',
  price DECIMAL(10, 2) DEFAULT 0,
  is_subscription BOOLEAN DEFAULT FALSE,
  thumbnail_url TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  total_students INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Sections (modules within courses)
CREATE TABLE IF NOT EXISTS public.sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  order_index INTEGER NOT NULL DEFAULT 0,
  is_locked BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Lessons (individual video lessons)
CREATE TABLE IF NOT EXISTS public.lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id UUID NOT NULL REFERENCES public.sections(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  youtube_video_id TEXT NOT NULL,
  youtube_embed_url TEXT,
  order_index INTEGER NOT NULL DEFAULT 0,
  duration_minutes INTEGER DEFAULT 0,
  is_preview BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enrollments (student course enrollment)
CREATE TABLE IF NOT EXISTS public.enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  enrollment_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled')),
  progress_percentage DECIMAL(5, 2) DEFAULT 0,
  completed_at TIMESTAMP WITH TIME ZONE,
  UNIQUE(student_id, course_id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Progress tracking for lessons
CREATE TABLE IF NOT EXISTS public.progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id UUID NOT NULL REFERENCES public.enrollments(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  is_completed BOOLEAN DEFAULT FALSE,
  watch_duration_seconds INTEGER DEFAULT 0,
  completed_at TIMESTAMP WITH TIME ZONE,
  UNIQUE(enrollment_id, lesson_id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Payments (one-time course purchases)
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  stripe_payment_intent_id TEXT UNIQUE,
  amount DECIMAL(10, 2) NOT NULL,
  currency TEXT DEFAULT 'usd',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed', 'refunded')),
  payment_method TEXT,
  metadata JSONB,
  payment_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Subscriptions (monthly subscription)
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  stripe_subscription_id TEXT UNIQUE,
  stripe_customer_id TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'canceled', 'expired')),
  plan_type TEXT CHECK (plan_type IN ('monthly', 'yearly')) DEFAULT 'monthly',
  current_period_start TIMESTAMP WITH TIME ZONE,
  current_period_end TIMESTAMP WITH TIME ZONE,
  cancel_at_period_end BOOLEAN DEFAULT FALSE,
  metadata JSONB,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ============================================================================
-- 2. CREATE INDEXES FOR PERFORMANCE
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_courses_instructor_id ON public.courses(instructor_id);
CREATE INDEX IF NOT EXISTS idx_courses_status ON public.courses(status);
CREATE INDEX IF NOT EXISTS idx_courses_slug ON public.courses(slug);
CREATE INDEX IF NOT EXISTS idx_sections_course_id ON public.sections(course_id);
CREATE INDEX IF NOT EXISTS idx_lessons_section_id ON public.lessons(section_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_student_id ON public.enrollments(student_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_course_id ON public.enrollments(course_id);
CREATE INDEX IF NOT EXISTS idx_progress_enrollment_id ON public.progress(enrollment_id);
CREATE INDEX IF NOT EXISTS idx_progress_lesson_id ON public.progress(lesson_id);
CREATE INDEX IF NOT EXISTS idx_payments_student_id ON public.payments(student_id);
CREATE INDEX IF NOT EXISTS idx_payments_course_id ON public.payments(course_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments(status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_student_id ON public.subscriptions(student_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON public.subscriptions(status);

-- ============================================================================
-- 3. ENABLE ROW LEVEL SECURITY (RLS)
-- ============================================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 4. ROW LEVEL SECURITY POLICIES
-- ============================================================================

-- ===== USERS TABLE POLICIES =====
-- All authenticated users can read their own profile
CREATE POLICY "Users can read own profile" ON public.users
  FOR SELECT USING (auth.uid() = id);

-- Admins can read all user profiles
CREATE POLICY "Admins can read all users" ON public.users
  FOR SELECT USING (
    EXISTS(SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
  );

-- Users can update their own profile
CREATE POLICY "Users can update own profile" ON public.users
  FOR UPDATE USING (auth.uid() = id);

-- Service role can insert new users (from auth.users trigger)
CREATE POLICY "Service role can insert users" ON public.users
  FOR INSERT WITH CHECK (true);

-- ===== COURSES TABLE POLICIES =====
-- Anyone can read published courses
CREATE POLICY "Published courses are readable" ON public.courses
  FOR SELECT USING (status = 'published' OR auth.uid() = instructor_id);

-- Instructors can read their own courses
CREATE POLICY "Instructors can read own courses" ON public.courses
  FOR SELECT USING (auth.uid() = instructor_id);

-- Admins can read all courses
CREATE POLICY "Admins can read all courses" ON public.courses
  FOR SELECT USING (
    EXISTS(SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
  );

-- Instructors can insert courses
CREATE POLICY "Instructors can create courses" ON public.courses
  FOR INSERT WITH CHECK (auth.uid() = instructor_id);

-- Instructors can update their own courses
CREATE POLICY "Instructors can update own courses" ON public.courses
  FOR UPDATE USING (auth.uid() = instructor_id);

-- Instructors can delete their own courses
CREATE POLICY "Instructors can delete own courses" ON public.courses
  FOR DELETE USING (auth.uid() = instructor_id);

-- ===== SECTIONS TABLE POLICIES =====
-- Sections of published courses are readable
CREATE POLICY "Sections of published courses readable" ON public.sections
  FOR SELECT USING (
    EXISTS(
      SELECT 1 FROM public.courses 
      WHERE id = course_id AND (status = 'published' OR instructor_id = auth.uid())
    )
  );

-- Instructors can manage sections of their courses
CREATE POLICY "Instructors can manage sections" ON public.sections
  FOR ALL USING (
    EXISTS(
      SELECT 1 FROM public.courses 
      WHERE id = course_id AND instructor_id = auth.uid()
    )
  );

-- ===== LESSONS TABLE POLICIES =====
-- Lessons of published courses are readable to enrolled students
CREATE POLICY "Lessons readable to enrolled students" ON public.lessons
  FOR SELECT USING (
    EXISTS(
      SELECT 1 FROM public.sections s
      JOIN public.courses c ON s.course_id = c.id
      JOIN public.enrollments e ON c.id = e.course_id
      WHERE s.id = section_id 
      AND c.status = 'published' 
      AND e.student_id = auth.uid()
    )
    OR
    EXISTS(
      SELECT 1 FROM public.sections s
      JOIN public.courses c ON s.course_id = c.id
      WHERE s.id = section_id AND c.status = 'published' AND is_preview = TRUE
    )
    OR
    EXISTS(
      SELECT 1 FROM public.sections s
      JOIN public.courses c ON s.course_id = c.id
      WHERE s.id = section_id AND c.instructor_id = auth.uid()
    )
  );

-- Instructors can manage lessons in their courses
CREATE POLICY "Instructors can manage lessons" ON public.lessons
  FOR ALL USING (
    EXISTS(
      SELECT 1 FROM public.sections s
      JOIN public.courses c ON s.course_id = c.id
      WHERE s.id = section_id AND c.instructor_id = auth.uid()
    )
  );

-- ===== ENROLLMENTS TABLE POLICIES =====
-- Students can read their own enrollments
CREATE POLICY "Students can read own enrollments" ON public.enrollments
  FOR SELECT USING (auth.uid() = student_id);

-- Instructors can read enrollments for their courses
CREATE POLICY "Instructors can read course enrollments" ON public.enrollments
  FOR SELECT USING (
    EXISTS(
      SELECT 1 FROM public.courses 
      WHERE id = course_id AND instructor_id = auth.uid()
    )
  );

-- Admins can read all enrollments
CREATE POLICY "Admins can read all enrollments" ON public.enrollments
  FOR SELECT USING (
    EXISTS(SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
  );

-- Students can create their own enrollments (via payment webhook)
CREATE POLICY "Students can create enrollments" ON public.enrollments
  FOR INSERT WITH CHECK (auth.uid() = student_id);

-- Students can update their own enrollments
CREATE POLICY "Students can update own enrollments" ON public.enrollments
  FOR UPDATE USING (auth.uid() = student_id);

-- ===== PROGRESS TABLE POLICIES =====
-- Students can read/write their own progress
CREATE POLICY "Students can manage own progress" ON public.progress
  FOR ALL USING (
    EXISTS(
      SELECT 1 FROM public.enrollments 
      WHERE id = enrollment_id AND student_id = auth.uid()
    )
  );

-- Instructors can read progress for their course students
CREATE POLICY "Instructors can read student progress" ON public.progress
  FOR SELECT USING (
    EXISTS(
      SELECT 1 FROM public.enrollments e
      JOIN public.courses c ON e.course_id = c.id
      WHERE e.id = enrollment_id AND c.instructor_id = auth.uid()
    )
  );

-- ===== PAYMENTS TABLE POLICIES =====
-- Students can read their own payments
CREATE POLICY "Students can read own payments" ON public.payments
  FOR SELECT USING (auth.uid() = student_id);

-- Instructors can read payments for their courses
CREATE POLICY "Instructors can read course payments" ON public.payments
  FOR SELECT USING (
    EXISTS(
      SELECT 1 FROM public.courses 
      WHERE id = course_id AND instructor_id = auth.uid()
    )
  );

-- Admins can read all payments
CREATE POLICY "Admins can read all payments" ON public.payments
  FOR SELECT USING (
    EXISTS(SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
  );

-- Service role can insert/update payments (from webhook)
CREATE POLICY "Service role can insert payments" ON public.payments
  FOR INSERT WITH CHECK (true);

CREATE POLICY "Service role can update payments" ON public.payments
  FOR UPDATE WITH CHECK (true);

-- ===== SUBSCRIPTIONS TABLE POLICIES =====
-- Students can read their own subscriptions
CREATE POLICY "Students can read own subscriptions" ON public.subscriptions
  FOR SELECT USING (auth.uid() = student_id);

-- Admins can read all subscriptions
CREATE POLICY "Admins can read all subscriptions" ON public.subscriptions
  FOR SELECT USING (
    EXISTS(SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
  );

-- Service role can insert/update subscriptions (from webhook)
CREATE POLICY "Service role can insert subscriptions" ON public.subscriptions
  FOR INSERT WITH CHECK (true);

CREATE POLICY "Service role can update subscriptions" ON public.subscriptions
  FOR UPDATE WITH CHECK (true);

-- ============================================================================
-- 5. SEED DATA FOR TESTING
-- ============================================================================

-- Insert a test admin user (you'll need to use actual Supabase user IDs)
-- Example: Create user with email 'admin@faris.com' in Supabase Auth first
-- Then uncomment and update the UUID below:
/*
INSERT INTO public.users (id, email, full_name, role)
VALUES (
  'REPLACE_WITH_ACTUAL_ADMIN_UUID',
  'admin@faris.com',
  'Admin User',
  'admin'
) ON CONFLICT (id) DO NOTHING;
*/

-- Insert a test instructor user
-- Example: Create user with email 'instructor@faris.com' in Supabase Auth first
/*
INSERT INTO public.users (id, email, full_name, role)
VALUES (
  'REPLACE_WITH_ACTUAL_INSTRUCTOR_UUID',
  'instructor@faris.com',
  'Faris Al Hammadi',
  'instructor'
) ON CONFLICT (id) DO NOTHING;
*/

-- Insert test courses (only if instructor exists)
/*
INSERT INTO public.courses (
  id, 
  title, 
  slug, 
  description, 
  instructor_id, 
  category, 
  level, 
  price, 
  thumbnail_url, 
  status
)
SELECT
  gen_random_uuid(),
  'Complete Web Development Course',
  'complete-web-development',
  'Learn full-stack web development from basics to advanced',
  id,
  'Technology',
  'beginner',
  49.99,
  '/placeholder.svg?height=400&width=600',
  'published'
FROM public.users 
WHERE email = 'instructor@faris.com'
ON CONFLICT DO NOTHING;

INSERT INTO public.courses (
  id, 
  title, 
  slug, 
  description, 
  instructor_id, 
  category, 
  level, 
  price, 
  is_subscription,
  thumbnail_url, 
  status
)
SELECT
  gen_random_uuid(),
  'Advanced JavaScript Patterns',
  'advanced-javascript-patterns',
  'Master advanced JavaScript patterns and best practices',
  id,
  'Technology',
  'advanced',
  29.99,
  TRUE,
  '/placeholder.svg?height=400&width=600',
  'published'
FROM public.users 
WHERE email = 'instructor@faris.com'
ON CONFLICT DO NOTHING;
*/

-- ============================================================================
-- 6. CREATE USEFUL VIEWS
-- ============================================================================

-- View: Course statistics for instructors
CREATE OR REPLACE VIEW public.course_stats AS
SELECT 
  c.id,
  c.title,
  c.instructor_id,
  COUNT(DISTINCT e.id) as total_students,
  COUNT(DISTINCT CASE WHEN e.status = 'completed' THEN e.id END) as completed_students,
  COUNT(DISTINCT p.id) as total_lessons_completed,
  COALESCE(SUM(CASE WHEN pay.status = 'completed' THEN pay.amount ELSE 0 END), 0) as total_revenue
FROM public.courses c
LEFT JOIN public.enrollments e ON c.id = e.course_id
LEFT JOIN public.progress p ON e.id = p.enrollment_id AND p.is_completed = TRUE
LEFT JOIN public.payments pay ON c.id = pay.course_id AND pay.status = 'completed'
GROUP BY c.id, c.title, c.instructor_id;

-- View: Student progress for courses
CREATE OR REPLACE VIEW public.student_course_progress AS
SELECT 
  e.id as enrollment_id,
  e.student_id,
  c.id as course_id,
  c.title,
  COUNT(DISTINCT l.id) as total_lessons,
  COUNT(DISTINCT CASE WHEN p.is_completed THEN l.id END) as completed_lessons,
  ROUND(
    COUNT(DISTINCT CASE WHEN p.is_completed THEN l.id END)::numeric 
    / NULLIF(COUNT(DISTINCT l.id), 0) * 100, 
    2
  ) as progress_percentage
FROM public.enrollments e
JOIN public.courses c ON e.course_id = c.id
JOIN public.sections s ON c.id = s.course_id
JOIN public.lessons l ON s.id = l.section_id
LEFT JOIN public.progress p ON e.id = p.enrollment_id AND l.id = p.lesson_id
GROUP BY e.id, e.student_id, c.id, c.title;

-- ============================================================================
-- 7. ADDITIONAL CONFIGURATION
-- ============================================================================

-- Allow public read access for published courses (for landing page)
ALTER TABLE public.courses ALTER COLUMN status SET DEFAULT 'draft';

-- Ensure timestamps are updated automatically
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply update trigger to all tables
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_courses_updated_at BEFORE UPDATE ON public.courses
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_sections_updated_at BEFORE UPDATE ON public.sections
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_lessons_updated_at BEFORE UPDATE ON public.lessons
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_enrollments_updated_at BEFORE UPDATE ON public.enrollments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_progress_updated_at BEFORE UPDATE ON public.progress
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_payments_updated_at BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_subscriptions_updated_at BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================================
-- END OF SEED FILE
-- ============================================================================
-- To use this file:
-- 1. Go to your Supabase project dashboard
-- 2. Click "SQL Editor" in the left sidebar
-- 3. Click "New Query"
-- 4. Copy and paste this entire file
-- 5. Click "Run" to execute
-- 6. Once complete, uncomment the seed data sections and insert actual user UUIDs
-- ============================================================================
