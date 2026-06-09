# Supabase Setup Guide for lms.al-qudwah

## 1. Create Supabase Project
1. Go to [supabase.com](https://supabase.com)
2. Create a new project
3. Copy your **Project URL** and **Anon Public Key** to `.env.local`

## 2. Run Database Schema

Go to your Supabase dashboard → SQL Editor and run this SQL:

```sql
-- Create users table (extends Supabase auth)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT,
  role TEXT CHECK (role IN ('student', 'admin')) DEFAULT 'student',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create courses table
CREATE TABLE IF NOT EXISTS courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  instructor_id UUID NOT NULL REFERENCES users(id),
  price DECIMAL(10, 2) DEFAULT 0,
  is_subscription BOOLEAN DEFAULT FALSE,
  thumbnail_url TEXT,
  status TEXT CHECK (status IN ('draft', 'published')) DEFAULT 'draft',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create sections table
CREATE TABLE IF NOT EXISTS sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  order_index INTEGER NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create lessons table
CREATE TABLE IF NOT EXISTS lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id UUID NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  video_provider TEXT DEFAULT 'bunny',
  video_asset_id TEXT,
  video_status TEXT DEFAULT 'pending_upload',
  order_index INTEGER NOT NULL,
  duration_minutes INTEGER,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create enrollments table
CREATE TABLE IF NOT EXISTS enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  enrollment_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  status TEXT CHECK (status IN ('active', 'completed')) DEFAULT 'active',
  UNIQUE(student_id, course_id)
);

-- Create progress table
CREATE TABLE IF NOT EXISTS progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id UUID NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  is_completed BOOLEAN DEFAULT FALSE,
  completed_at TIMESTAMP WITH TIME ZONE,
  UNIQUE(enrollment_id, lesson_id)
);

-- Create payments table
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id),
  course_id UUID NOT NULL REFERENCES courses(id),
  stripe_payment_intent_id TEXT UNIQUE,
  amount DECIMAL(10, 2) NOT NULL,
  currency TEXT DEFAULT 'usd',
  status TEXT CHECK (status IN ('pending', 'completed', 'failed')) DEFAULT 'pending',
  payment_date TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create subscriptions table
CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stripe_subscription_id TEXT UNIQUE,
  status TEXT CHECK (status IN ('active', 'paused', 'canceled')) DEFAULT 'active',
  current_period_start TIMESTAMP WITH TIME ZONE,
  current_period_end TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS on all tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;

-- RLS Policies - Users can read their own data
CREATE POLICY "Users can read their own profile" ON users
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "Users can insert their own profile" ON users
  FOR INSERT WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update their own profile" ON users
  FOR UPDATE USING (auth.uid() = id);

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

-- Courses - Everyone can read published courses
-- Helper functions avoid infinite RLS recursion (courses <-> enrollments)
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

-- Sections - Readable if course is published
CREATE POLICY "Sections of published courses readable" ON sections
  FOR SELECT USING (public.is_published_course(course_id));

-- Lessons - Readable if section's course is published
CREATE POLICY "Lessons of published courses readable" ON lessons
  FOR SELECT USING (public.is_section_in_published_course(section_id));

-- Enrollments - Students can read and create their own enrollments
CREATE POLICY "Students can read their enrollments" ON enrollments
  FOR SELECT USING (auth.uid() = student_id);

CREATE POLICY "Students can create their enrollments" ON enrollments
  FOR INSERT WITH CHECK (auth.uid() = student_id);

-- Progress - Students can read/write their own progress
CREATE POLICY "Students can manage their progress" ON progress
  FOR ALL USING (public.owns_enrollment(enrollment_id));

-- Payments - Users can read their own payments
CREATE POLICY "Users can read their payments" ON payments
  FOR SELECT USING (auth.uid() = student_id);

-- Subscriptions - Users can read their subscriptions
CREATE POLICY "Users can read their subscriptions" ON subscriptions
  FOR SELECT USING (auth.uid() = student_id);
```

## 3. Set up .env.local

Create a `.env.local` file in your project root:

```
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
STRIPE_SECRET_KEY=your_stripe_secret_key
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=your_stripe_public_key
JWT_SECRET=your_jwt_secret_key
BACKEND_URL=http://127.0.0.1:8000
```

## 4. Set up Stripe

1. Go to [stripe.com](https://stripe.com)
2. Create a Stripe account
3. Get your **Secret Key** and **Publishable Key**
4. Add to `.env.local`

## 5. Done!

Your database is now ready. The app will handle creating the `users` table entry when students sign up.
