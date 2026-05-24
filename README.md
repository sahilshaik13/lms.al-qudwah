# Faris LMS - Learning Management System

A full-stack learning management system built with Next.js, Express.js, Supabase, and Stripe. Features course management, video streaming with YouTube, student progress tracking, and integrated payments.

## 📋 Features (MVP)

### Student Features
- ✅ User authentication (signup/login)
- ✅ Browse published courses
- ✅ Enroll in courses (free & paid)
- ✅ Watch YouTube videos (unlisted, no URL exposure)
- ✅ Track learning progress
- ✅ Personal dashboard
- ✅ Stripe payment integration

### Admin Features
- ✅ Create and manage courses
- ✅ Add sections and lessons
- ✅ Upload videos to YouTube (unlisted)
- ✅ Publish/unpublish courses
- ✅ View student list per course
- ✅ Basic analytics (revenue, students, courses)

## 🚀 Quick Start

### 1. Prerequisites

- Node.js 18+ (pnpm recommended)
- Supabase account
- Stripe account

### 2. Environment Setup

```bash
cp .env.example .env.local
```

Edit `.env.local` with your credentials:

```
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=your_stripe_key
STRIPE_SECRET_KEY=your_stripe_secret
STRIPE_WEBHOOK_SECRET=your_webhook_secret
```

### 3. Supabase Setup

**Important:** Follow the detailed setup guide in `SUPABASE_SETUP.md` to:
1. Create your Supabase project
2. Run the SQL schema in Supabase SQL Editor
3. Set up Row Level Security (RLS) policies

### 4. Install Dependencies

```bash
pnpm install
```

### 5. Run the Application

**Terminal 1 - Frontend (Next.js):**
```bash
pnpm dev
```
Opens at `http://localhost:3000`

**Terminal 2 - Backend (Express.js):**
```bash
pnpm dev:backend
```
Runs at `http://localhost:5000`

## 🎯 Project Structure

```
/app                          # Next.js App Router
  /auth                       # Authentication pages
  /courses                    # Course listing & details
  /dashboard                  # Student dashboard
  /admin                      # Admin panel (MVP)
/components
  /ui                         # shadcn components
  header.tsx                  # Navigation header
  hero-section.tsx            # Landing page hero
  features-section.tsx        # Landing page features
  footer-section.tsx          # Footer
/lib
  auth-context.tsx            # Auth context provider
  supabase.ts                 # Supabase client
  api.ts                      # API client
  types.ts                    # TypeScript types
  stripe.ts                   # Stripe loader
/server
  index.ts                    # Express backend
/public                       # Static assets
```

## 🎥 Setting Up YouTube Videos

To use unlisted YouTube videos (prevents URL exposure):

1. Upload your video to YouTube
2. Set visibility to **"Unlisted"**
3. Copy the video ID (format: `11-character ID`)
4. In admin, use the full URL: `https://www.youtube.com/watch?v=VIDEO_ID`

The app will embed it securely in an iframe that doesn't expose the URL.

## 💳 Stripe Integration

### Setup Webhook (for production)

1. Go to Stripe Dashboard → Webhooks
2. Add webhook endpoint: `https://yourdomain.com/api/webhooks/stripe`
3. Select events: `checkout.session.completed`
4. Copy webhook secret to `.env.local`

For local testing with Stripe CLI:

```bash
stripe listen --forward-to localhost:5000/api/webhooks/stripe
```

## 🗄️ Database Schema

### Key Tables
- **users** - Student and admin profiles
- **courses** - Course metadata
- **sections** - Course sections
- **lessons** - Individual lessons with YouTube URLs
- **enrollments** - Student course enrollments
- **progress** - Lesson completion tracking
- **payments** - Payment records
- **subscriptions** - Subscription tracking

## 📱 Pages & Routes

### Public Routes
- `/` - Landing page
- `/courses` - Course catalog
- `/courses/[id]` - Course detail
- `/auth/login` - Login
- `/auth/signup` - Sign up

### Protected Routes (Students)
- `/dashboard` - My learning
- `/dashboard/course/[courseId]` - Video player

### Protected Routes (Admins)
- `/admin` - Admin dashboard
- `/admin/courses` - Course management (Phase 2)
- `/admin/create-course` - Create course (Phase 2)

## 🔐 Security Features

- Row Level Security (RLS) on all tables
- JWT authentication
- Secure password hashing (bcryptjs)
- HTTP-only cookies for sessions
- CORS protection
- Stripe webhook validation

## 📊 API Endpoints

### Authentication
- `POST /api/auth/register` - User signup
- `POST /api/auth/login` - User login (Supabase handled)

### Courses
- `GET /api/courses` - List published courses
- `GET /api/courses/:id` - Get course with sections/lessons
- `POST /api/admin/courses` - Create course

### Enrollments & Progress
- `GET /api/student/enrollments/:studentId` - Get enrollments
- `POST /api/progress/complete` - Mark lesson complete
- `GET /api/enrollments/:enrollmentId/progress` - Get progress

### Payments
- `POST /api/payments/checkout` - Create checkout session
- `POST /api/webhooks/stripe` - Stripe webhook

### Admin
- `GET /api/admin/analytics/:instructorId` - Get analytics
- `POST /api/admin/sections` - Create section
- `POST /api/admin/lessons` - Create lesson
- `PATCH /api/admin/courses/:id/publish` - Publish course

## 🚧 Phase 2 Features (Future)

- Quiz system with grading
- Certificate generation
- Advanced admin dashboard (bulk uploads, analytics)
- Subscription management UI
- Email notifications
- Discussion forums
- Cloudflare R2 integration for video uploads
- Advanced analytics and reporting

## 🛠️ Development Tips

### Debug Mode
Add console logs with `[v0]` prefix:
```typescript
console.log('[v0] Debug message:', data);
```

### Hot Reload
- Frontend: Next.js HMR works automatically
- Backend: nodemon watches for changes

### Database Queries
All Supabase queries use the `@supabase/supabase-js` SDK. Check `lib/supabase.ts` for client setup.

## 📝 Notes

- YouTube videos must be unlisted for security (prevents direct URL access)
- For production, always use HTTPS
- Set strong JWT_SECRET in production
- Configure Stripe webhook endpoints for payment automation
- RLS policies protect student data by default

## 🆘 Troubleshooting

**"Cannot find module '@supabase/supabase-js'"**
- Run `pnpm install` again

**"API_URL is undefined"**
- Check `.env.local` has `NEXT_PUBLIC_API_URL=http://localhost:5000/api`
- Restart frontend with `pnpm dev`

**"Enrollment not creating"**
- Ensure backend is running (`pnpm dev:backend`)
- Check Supabase RLS policies in SQL editor
- Verify student_id matches auth user ID

**"Stripe checkout not working"**
- Ensure `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` is set
- Check network tab for API errors
- Verify STRIPE_SECRET_KEY on backend

## 📄 License

MIT License - Feel free to use and modify for your projects.

## 🤝 Support

For issues or questions:
1. Check `SUPABASE_SETUP.md` for detailed setup
2. Review backend logs: `pnpm dev:backend`
3. Check browser console for frontend errors
4. Verify all environment variables are set

---

**Built with ❤️ for Faris Al Hammadi**
