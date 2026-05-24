# How to Seed Your Supabase Database

## Step 1: Copy the SQL File Content

The complete SQL seed file is located at: `supabase/seed.sql`

This file includes:
- ✅ All 8 database tables
- ✅ Row Level Security (RLS) policies for Supabase Auth
- ✅ Performance indexes
- ✅ Automatic timestamp updates
- ✅ Useful views for analytics
- ✅ Test data setup (commented out)

## Step 2: Run the SQL in Supabase Dashboard

1. Go to your Supabase project: [supabase.com](https://supabase.com)
2. Click **"SQL Editor"** in the left sidebar
3. Click **"New Query"** button
4. **Copy and paste the entire contents** of `supabase/seed.sql`
5. Click **"Run"** button (green play icon)
6. Wait for completion (takes ~10 seconds)

## Step 3: Verify Everything Was Created

In the Supabase dashboard, click **"Table Editor"** and you should see:
- users
- courses
- sections
- lessons
- enrollments
- progress
- payments
- subscriptions

## Step 4: Add Test Data (Optional)

To add test courses and data:

1. Create a test user in Supabase Auth:
   - Go to **Authentication** > **Users**
   - Click **"Add user"**
   - Enter email: `instructor@faris.com`
   - Set a password
   - Click **"Create user"**
   - Copy the UUID from the user table

2. In SQL Editor, run this query (replace UUID):
```sql
INSERT INTO public.users (id, email, full_name, role)
VALUES (
  'YOUR_INSTRUCTOR_UUID_HERE',
  'instructor@faris.com',
  'Faris Al Hammadi',
  'instructor'
) ON CONFLICT (id) DO NOTHING;
```

3. Create a test course by running:
```sql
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
```

4. Add a test section:
```sql
INSERT INTO public.sections (course_id, title, description, order_index)
SELECT 
  c.id,
  'Module 1: Getting Started',
  'Introduction to web development',
  0
FROM public.courses c
WHERE c.slug = 'complete-web-development'
LIMIT 1;
```

5. Add a test lesson (with YouTube video):
```sql
INSERT INTO public.lessons (
  section_id, 
  title, 
  description, 
  youtube_video_id,
  youtube_embed_url,
  order_index, 
  duration_minutes,
  is_preview
)
SELECT 
  s.id,
  'What is Web Development?',
  'Learn the fundamentals of web development',
  'dQw4w9WgXcQ',
  'https://www.youtube.com/embed/dQw4w9WgXcQ?modestbranding=1&rel=0',
  0,
  10,
  TRUE
FROM public.sections s
LIMIT 1;
```

## Step 5: Create .env.local File

Create a `.env.local` file in your project root with:

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Stripe (optional for testing later)
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_your_key
STRIPE_SECRET_KEY=sk_test_your_key

# Backend
BACKEND_URL=http://localhost:5000
JWT_SECRET=your-random-secret-key-here

# Environment
NODE_ENV=development
```

## Step 6: Start the Application

```bash
# Install dependencies (if not done)
pnpm install

# Start frontend (in terminal 1)
pnpm dev

# Start backend (in terminal 2)
pnpm dev:backend
```

## Step 7: Test Authentication

1. Open http://localhost:3000
2. Click "Sign Up"
3. Create an account with your Supabase user
4. You should be redirected to /dashboard
5. Click "Browse Courses" to see test data

## Database Schema Overview

### Users Table
Extends Supabase `auth.users` with:
- `id` - UUID from Supabase Auth
- `email` - User's email
- `full_name` - Display name
- `role` - 'student', 'instructor', or 'admin'
- `is_active` - Account status
- `created_at`, `updated_at` - Timestamps

### Courses Table
- `id` - UUID
- `title` - Course name
- `slug` - URL-friendly name
- `instructor_id` - FK to users
- `price` - 0 for free courses
- `is_subscription` - TRUE for monthly courses
- `status` - 'draft', 'published', 'archived'

### Sections Table
Course modules/units containing lessons

### Lessons Table
Individual video lessons with YouTube IDs

### Enrollments Table
Student course registrations

### Progress Table
Tracks which lessons each student has completed

### Payments Table
Stripe payment transactions

### Subscriptions Table
Monthly subscription management

## Row Level Security (RLS) Features

All data is protected with RLS policies:
- ✅ Students see only their own enrollments and progress
- ✅ Published courses visible to everyone
- ✅ Instructors manage only their own courses
- ✅ Admins can see everything
- ✅ Progress tracked per student per lesson

## Troubleshooting

**Error: "Function auth.uid() does not exist"**
- Ensure you're running SQL in Supabase dashboard (not local)

**Error: "Table already exists"**
- The seed file uses `CREATE TABLE IF NOT EXISTS`
- You can run it multiple times safely

**Error: "Foreign key constraint failed"**
- Make sure tables are created in order (the seed file does this)
- Don't delete tables manually without removing relationships

**Users not appearing after signup**
- Check Supabase Auth > Users table
- The users table entry is created by auth trigger (should be automatic)
- If missing, run the INSERT statement manually

## Need Help?

Check these files:
- `README.md` - Full project documentation
- `PROJECT_INDEX.md` - Project structure guide
- `ROUTES_REFERENCE.md` - API endpoint documentation
