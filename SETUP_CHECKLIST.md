# Faris LMS - Quick Setup Checklist

## ✅ Before Running the App

### 1. Supabase Setup
- [ ] Create Supabase account at [supabase.com](https://supabase.com)
- [ ] Create a new PostgreSQL project
- [ ] Go to **Settings > API** and copy:
  - `NEXT_PUBLIC_SUPABASE_URL` (Project URL)
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Anon/Public Key)
  - `SUPABASE_SERVICE_ROLE_KEY` (Service Role Key - for backend)

### 2. Create .env.local File
Create `/vercel/share/v0-project/.env.local`:
```env
# Supabase Keys
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJxxx...
SUPABASE_SERVICE_ROLE_KEY=eyJxxx...

# Stripe (optional - test later)
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_xxx
STRIPE_SECRET_KEY=sk_test_xxx

# Backend
BACKEND_URL=http://localhost:5000
JWT_SECRET=your-random-secret-key-12345

# Environment
NODE_ENV=development
```

### 3. Seed Database
- [ ] Open Supabase SQL Editor
- [ ] Copy entire contents of `supabase/seed.sql`
- [ ] Paste into SQL Editor and click "Run"
- [ ] Wait for completion (~10 seconds)
- [ ] Verify tables in Table Editor:
  - users, courses, sections, lessons
  - enrollments, progress, payments, subscriptions

### 4. Install Dependencies
```bash
cd /vercel/share/v0-project
pnpm install
```

### 5. Start the Application

**Terminal 1 - Frontend:**
```bash
pnpm dev
# Opens http://localhost:3000
```

**Terminal 2 - Backend:**
```bash
pnpm dev:backend
# Runs on http://localhost:5000
```

### 6. Test the App
- [ ] Open http://localhost:3000 in browser
- [ ] Click "Sign Up"
- [ ] Create a test account
- [ ] Verify you can log in
- [ ] Check /dashboard page loads

---

## 🎯 After Setup - First Steps

### Add Test Course Data
1. Create instructor user in Supabase Auth
2. Create a course in database
3. Add sections and lessons with YouTube videos
4. Enroll a student
5. Test the video player

### Set Up Stripe (Optional)
1. Create Stripe account
2. Get test keys
3. Add to `.env.local`
4. Test checkout flow

---

## 📁 Key Files Reference

| File | Purpose |
|------|---------|
| `supabase/seed.sql` | Database schema + RLS policies |
| `SEED_DATABASE.md` | Detailed seeding instructions |
| `.env.local` | Environment variables (create this!) |
| `app/page.tsx` | Landing page |
| `app/auth/login/page.tsx` | Login page |
| `app/auth/signup/page.tsx` | Sign up page |
| `app/courses/page.tsx` | Course catalog |
| `app/dashboard/page.tsx` | Student dashboard |
| `server/index.ts` | Express backend APIs |

---

## 🚨 Common Issues

### "NEXT_PUBLIC_SUPABASE_URL is undefined"
**Fix:** Create `.env.local` file with Supabase keys

### "Connection refused on port 5000"
**Fix:** Run `pnpm dev:backend` in second terminal

### "Table does not exist"
**Fix:** Run `supabase/seed.sql` in Supabase SQL Editor

### "Authentication failed"
**Fix:** Ensure Supabase keys are correct in `.env.local`

### "Videos not playing"
**Fix:** Use valid YouTube video IDs (e.g., `dQw4w9WgXcQ`)

---

## 📞 Need Help?

Check these documentation files:
- `README.md` - Complete project guide
- `GETTING_STARTED.md` - Step-by-step setup
- `ROUTES_REFERENCE.md` - API documentation
- `PROJECT_INDEX.md` - File structure guide

---

## 🎉 You're Ready!

Once you've completed all checkboxes, your Faris LMS is ready to use!

Start at: **http://localhost:3000**
