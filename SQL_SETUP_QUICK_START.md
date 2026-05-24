# SQL Setup - Quick Start (5 Minutes)

## What You Need

1. Supabase project created
2. Your Supabase credentials:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`

## Step 1: Run the SQL Seed File (2 minutes)

1. Open your Supabase project dashboard
2. Click **SQL Editor** (left sidebar)
3. Click **New Query** button
4. Open the file: `supabase/seed.sql`
5. Copy ALL the contents
6. Paste into the SQL Editor
7. Click the green **Run** button
8. Wait for the green checkmark ✅

**That's it!** All 8 tables are now created with:
- ✅ Full schema with relationships
- ✅ Row Level Security (RLS) policies
- ✅ Performance indexes
- ✅ Helper views and functions

## Step 2: Create .env.local File (1 minute)

Create a file named `.env.local` in the root directory:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
BACKEND_URL=http://localhost:5000
JWT_SECRET=any-random-string-here
NODE_ENV=development
```

Get these values from Supabase: **Settings > API > Project API keys**

## Step 3: Add Test Data (Optional - 2 minutes)

### Create an Instructor User

1. In Supabase, go to **Authentication > Users**
2. Click **"Add user"** button
3. Email: `instructor@example.com`
4. Password: `password123`
5. Click **Create user**
6. **Copy the UUID** from the user row

### Add Instructor to Database

In **SQL Editor**, run:

```sql
INSERT INTO public.users (id, email, full_name, role)
VALUES (
  'PASTE_UUID_HERE',
  'instructor@example.com',
  'Your Name',
  'instructor'
) ON CONFLICT (id) DO NOTHING;
```

Replace `PASTE_UUID_HERE` with the UUID you copied.

### Create a Test Course

```sql
INSERT INTO public.courses (id, title, slug, description, instructor_id, category, level, price, status)
SELECT
  gen_random_uuid(),
  'Web Development Basics',
  'web-dev-basics',
  'Learn the fundamentals of web development',
  id,
  'Technology',
  'beginner',
  29.99,
  'published'
FROM public.users 
WHERE email = 'instructor@example.com'
LIMIT 1;
```

### Add a Section

```sql
INSERT INTO public.sections (course_id, title, description, order_index)
SELECT 
  id,
  'Module 1: Introduction',
  'Get started with the basics',
  0
FROM public.courses 
WHERE slug = 'web-dev-basics' 
LIMIT 1;
```

### Add a Lesson with YouTube Video

```sql
INSERT INTO public.lessons (section_id, title, description, youtube_video_id, youtube_embed_url, order_index, duration_minutes, is_preview)
SELECT 
  id,
  'What is Web Development?',
  'Understanding web development fundamentals',
  'dQw4w9WgXcQ',
  'https://www.youtube.com/embed/dQw4w9WgXcQ?modestbranding=1&rel=0',
  0,
  10,
  TRUE
FROM public.sections 
LIMIT 1;
```

## Step 4: Start the App (1 minute)

```bash
# Terminal 1: Frontend
pnpm install
pnpm dev
# Opens http://localhost:3000

# Terminal 2: Backend (in new terminal)
pnpm dev:backend
# Runs on http://localhost:5000
```

## Step 5: Test It! (1 minute)

1. Go to http://localhost:3000
2. Click **"Sign Up"**
3. Enter your test email and password
4. Verify login works
5. Check you land on dashboard
6. Click **"Browse Courses"** to see test data

## 🎉 You're Done!

Your Faris LMS is fully operational with:
- ✅ Supabase authentication
- ✅ Database with 8 tables
- ✅ Row Level Security
- ✅ Test course data

## What Each SQL Section Does

| Section | What It Creates |
|---------|-----------------|
| Tables | 8 core LMS tables |
| Indexes | Performance optimization |
| RLS | Security policies |
| Functions | Auto-update timestamps |
| Views | Analytics dashboards |
| Seed Data | Test courses (commented) |

## Database Tables Explained

```
users (from Supabase Auth)
├── courses (created by instructors)
│   ├── sections (modules)
│   │   └── lessons (videos)
│   ├── enrollments (student signups)
│   │   └── progress (lesson completion tracking)
│   └── payments (purchase records)
└── subscriptions (monthly billing)
```

## Need More Info?

- **Detailed Setup**: See `SETUP_CHECKLIST.md`
- **Database Help**: See `SEED_DATABASE.md`
- **Auth Info**: See `AUTH_GUIDE.md`
- **Full Docs**: See `README.md`

## That's All!

Your database is ready. The app handles everything else automatically.

**Time spent**: ~5 minutes
**Next step**: Start building your courses!
