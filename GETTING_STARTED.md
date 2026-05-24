# Faris LMS - Getting Started Guide

Complete setup instructions for running the LMS in development.

## Step 1: Clone/Download the Project

```bash
cd /path/to/project
```

## Step 2: Create Supabase Project

1. Go to [supabase.com](https://supabase.com)
2. Create a new project
3. Wait for setup (5-10 minutes)
4. Copy your **Project URL** and **Anon Public Key**

## Step 3: Set Up Database

1. Go to Supabase Dashboard → SQL Editor
2. Create a new query
3. Copy the entire SQL from `SUPABASE_SETUP.md`
4. Run the query (this creates all tables and RLS policies)

## Step 4: Configure Environment Variables

1. Create `.env.local` in project root:

```bash
cp .env.example .env.local
```

2. Edit `.env.local` and add:

```
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGc...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGc...

# Stripe (for now, can be dummy values for testing)
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_test_...

# Backend
NEXT_PUBLIC_API_URL=http://localhost:5000/api
PORT=5000
JWT_SECRET=your_random_secret_key_here
```

## Step 5: Install Dependencies

```bash
pnpm install
```

## Step 6: Start Development Servers

You need TWO terminal windows:

### Terminal 1 - Frontend (Next.js)

```bash
pnpm dev
```

Output: `Local: http://localhost:3000`

### Terminal 2 - Backend (Express)

```bash
pnpm dev:backend
```

Output: `[v0] Server running on http://localhost:5000`

## Step 7: Test the Application

### Create a Test User

1. Open `http://localhost:3000`
2. Click "Sign Up"
3. Create account with test email
4. You'll be redirected to dashboard

### Create a Test Course (Admin Mode)

Unfortunately, admin signup isn't automated in this MVP. To create a test course:

1. Add a user as admin manually:
   - Go to Supabase → SQL Editor
   - Run:
     ```sql
     UPDATE users SET role = 'admin' WHERE email = 'your@email.com';
     ```

2. Refresh app and you'll see "Admin" link in header
3. Click "Admin" → "Create New Course"
4. Fill in course details
5. Add sections and lessons with YouTube video URLs
6. Publish the course

### Test as Student

1. Create a different student account
2. Go to "Courses" and see published courses
3. Click course and enroll (free courses auto-enroll)
4. Start learning!

## YouTube Video Setup

For testing video playback:

1. Upload a test video to YouTube
2. Set visibility to **"Unlisted"** (very important!)
3. Get the video ID from the URL: `youtube.com/watch?v=VIDEO_ID`
4. Add to lesson: `https://www.youtube.com/watch?v=VIDEO_ID`

The app embeds videos in a secure iframe.

## Stripe Testing (Optional)

To test payments locally:

1. Get test keys from [stripe.com/dashboard](https://stripe.com/dashboard)
2. Add to `.env.local`:
   - `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...`
   - `STRIPE_SECRET_KEY=sk_test_...`

3. Test card numbers:
   - Success: `4242 4242 4242 4242`
   - Decline: `4000 0000 0000 0002`

## Common Issues

### "Cannot GET /api/courses"
- Backend not running
- Fix: Run `pnpm dev:backend` in another terminal

### "Supabase connection error"
- Wrong environment variables
- Fix: Double-check `NEXT_PUBLIC_SUPABASE_URL` and keys
- Restart with `pnpm dev`

### "Table 'courses' doesn't exist"
- SQL schema not run in Supabase
- Fix: Run entire SQL from `SUPABASE_SETUP.md` in Supabase SQL Editor

### "Authentication fails"
- RLS policies blocking access
- Fix: Verify policies are in Supabase (check under "Policies" tab for each table)

### "Videos not loading"
- YouTube URL format wrong
- Fix: Use full URL: `https://www.youtube.com/watch?v=VIDEO_ID`
- Make sure video is "Unlisted" not "Private"

## Project Structure Overview

```
app/
├── page.tsx              → Landing page
├── courses/
│   ├── page.tsx         → Course list
│   └── [id]/page.tsx    → Course details
├── dashboard/
│   └── course/[courseId]/page.tsx  → Video player
└── admin/
    └── page.tsx         → Admin dashboard

server/
└── index.ts             → Express.js backend (all APIs)

lib/
├── auth-context.tsx     → Auth provider
├── supabase.ts         → Supabase client
├── api.ts              → API client
└── types.ts            → TypeScript interfaces

components/
├── header.tsx          → Navigation
├── hero-section.tsx    → Landing hero
└── footer-section.tsx  → Footer
```

## Next Steps After MVP

Once basic setup works:

1. **Add More Courses**: Click Admin → Create New Course
2. **Customize Design**: Edit `app/globals.css` and component styles
3. **Add Cloudflare R2**: Replace YouTube with R2 video uploads
4. **Email Integration**: Add notifications when students enroll
5. **Admin UI**: Build course management interface
6. **Quizzes**: Add quiz system to lessons

## Database Backup

To backup your Supabase data:

1. Go to Supabase Dashboard
2. Project Settings → Backups
3. Download backup

## Helpful Commands

```bash
# Check if ports are in use
lsof -i :3000      # Frontend
lsof -i :5000      # Backend

# Kill process on port
kill -9 $(lsof -t -i :3000)
kill -9 $(lsof -t -i :5000)

# View backend logs
pnpm dev:backend

# Check dependencies
pnpm list
```

## Documentation Files

- `README.md` - Full project documentation
- `SUPABASE_SETUP.md` - Detailed Supabase configuration
- `.env.example` - Environment variable template

## Support

If you get stuck:

1. Check the error message carefully
2. Search `.env.local` - usually missing/wrong env vars
3. Check terminal logs for backend errors
4. Verify Supabase tables exist in SQL Editor
5. Make sure both servers are running

## You're All Set! 🎉

The LMS is now ready for development. Start with creating courses and testing the student flow!

Questions? Check `README.md` for more details.
