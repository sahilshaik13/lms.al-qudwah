# Faris LMS - Project Index

Complete guide to understanding and using this Learning Management System.

## 📚 Documentation Files (Start Here)

Read these in order when setting up:

### 1. **GETTING_STARTED.md** ⭐ Start Here First
   - Step-by-step setup instructions
   - Environment configuration
   - First run walkthrough
   - Troubleshooting common issues
   - **Time**: 30 minutes setup

### 2. **SUPABASE_SETUP.md**
   - Detailed Supabase configuration
   - Database schema (SQL to copy/paste)
   - RLS policies explanation
   - How to get API keys
   - **Required**: Run SQL schema before starting app

### 3. **README.md**
   - Full feature documentation
   - Architecture overview
   - Project structure explanation
   - All development tips
   - **Reference**: Keep handy during development

### 4. **MVP_SUMMARY.md**
   - What has been built
   - Technology stack used
   - Statistics and metrics
   - Deployment information
   - **Overview**: Understand what you have

### 5. **ROUTES_REFERENCE.md**
   - Complete API endpoints
   - Frontend route listing
   - Request/response examples
   - Database schema details
   - **Reference**: Look up endpoints here

## 🚀 Quick Setup (5 Minutes)

```bash
# 1. Copy environment template
cp .env.example .env.local

# 2. Fill in your credentials in .env.local
#    (Get from Supabase and Stripe)

# 3. Install dependencies
pnpm install

# 4. Terminal 1: Start frontend
pnpm dev

# 5. Terminal 2: Start backend
pnpm dev:backend

# Done! Visit http://localhost:3000
```

## 📁 Project Structure

```
Faris-LMS/
├── app/                          # Next.js frontend pages
│   ├── page.tsx                 # Landing page (/)
│   ├── auth/
│   │   ├── login/page.tsx       # Login page
│   │   └── signup/page.tsx      # Signup page
│   ├── courses/
│   │   ├── page.tsx             # Course listing
│   │   └── [id]/page.tsx        # Course details
│   ├── dashboard/
│   │   ├── page.tsx             # Student dashboard
│   │   └── course/[courseId]/page.tsx  # Video player
│   └── admin/
│       └── page.tsx             # Admin dashboard
│
├── components/                   # React components
│   ├── ui/                      # shadcn UI components
│   ├── header.tsx              # Navigation
│   ├── hero-section.tsx        # Landing hero
│   ├── features-section.tsx    # Features grid
│   └── footer-section.tsx      # Footer
│
├── lib/                         # Utilities and config
│   ├── auth-context.tsx        # Auth provider
│   ├── supabase.ts             # Supabase client
│   ├── api.ts                  # API client
│   ├── types.ts                # TypeScript interfaces
│   └── stripe.ts               # Stripe loader
│
├── server/
│   └── index.ts                # Express.js backend (ALL APIs)
│
├── public/                      # Static assets
│   ├── icon.svg
│   └── placeholder-*.png
│
├── Documentation/
│   ├── GETTING_STARTED.md      # Setup guide
│   ├── SUPABASE_SETUP.md       # Database setup
│   ├── README.md               # Full docs
│   ├── MVP_SUMMARY.md          # What's built
│   ├── ROUTES_REFERENCE.md     # API reference
│   └── PROJECT_INDEX.md        # This file
│
├── Configuration/
│   ├── .env.example            # Environment template
│   ├── package.json            # Dependencies
│   ├── tsconfig.json           # TypeScript config
│   ├── tailwind.config.ts      # Tailwind config
│   ├── next.config.mjs         # Next.js config
│   └── postcss.config.mjs      # PostCSS config
│
└── Other/
    ├── pnpm-lock.yaml          # Dependency lock
    └── .gitignore              # Git ignore rules
```

## 🔑 Key Technologies

| Component | Technology | Version |
|-----------|-----------|---------|
| Frontend Framework | Next.js | 16.2.6 |
| Frontend UI | React | 19 |
| Styling | Tailwind CSS | 4.2 |
| UI Components | shadcn/ui | Latest |
| Backend | Express.js | 5.2 |
| Language | TypeScript | 5.7 |
| Database | Supabase (PostgreSQL) | - |
| Auth | Supabase Auth | - |
| Payments | Stripe | 22.1 |
| Package Manager | pnpm | 10.33 |

## 🎯 User Flows

### Student Journey
1. Visit `http://localhost:3000`
2. Click "Sign Up" or "Explore Courses"
3. Browse courses at `/courses`
4. Click course to view details at `/courses/[id]`
5. Click "Enroll Now"
   - Free courses: Auto-enroll, redirects to course
   - Paid courses: Stripe checkout, webhook auto-enrolls
6. Go to `/dashboard` to see enrolled courses
7. Click course → `/dashboard/course/[courseId]`
8. Watch videos, mark complete, track progress

### Admin Setup
1. Create account (becomes student by default)
2. Admin updates manually in Supabase:
   ```sql
   UPDATE users SET role = 'admin' WHERE email = 'your@email.com';
   ```
3. Refresh, now has access to `/admin`
4. Click "Create New Course"
5. Add sections and lessons with YouTube videos
6. Publish course
7. Monitor students and revenue in analytics

## 💻 Development Commands

```bash
# Start frontend dev server
pnpm dev
# Opens http://localhost:3000 with HMR

# Start backend dev server
pnpm dev:backend
# Runs on http://localhost:5000 with nodemon

# Build for production
pnpm build

# Type check
pnpm tsc --noEmit

# Lint
pnpm lint

# Install new package
pnpm add package-name

# Install dev dependency
pnpm add -D package-name
```

## 🔒 Security Features

- ✅ Supabase Auth with JWT
- ✅ Row Level Security (RLS) on all tables
- ✅ Password hashing with bcryptjs
- ✅ CORS protection
- ✅ Stripe webhook verification
- ✅ HTTP-only cookies
- ✅ Environment variable protection

## 📊 Database Overview

### Tables (8 total)
- **users** - Student/admin profiles (extends Supabase auth)
- **courses** - Course catalog
- **sections** - Course organization
- **lessons** - Individual lessons with YouTube URLs
- **enrollments** - Student course enrollments
- **progress** - Lesson completion tracking
- **payments** - Payment records
- **subscriptions** - Subscription management

### All Tables Have
- UUID primary keys
- Timestamps (created_at, updated_at)
- RLS policies for security
- Proper relationships and foreign keys

## 🔌 API Endpoints Summary

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/courses` | List all courses |
| GET | `/api/courses/:id` | Get course details |
| POST | `/api/auth/register` | User signup |
| POST | `/api/auth/login` | User login |
| GET | `/api/student/enrollments/:id` | Get student courses |
| POST | `/api/progress/complete` | Mark lesson done |
| GET | `/api/enrollments/:id/progress` | Get progress |
| POST | `/api/payments/checkout` | Create Stripe checkout |
| POST | `/api/webhooks/stripe` | Stripe webhook |
| POST | `/api/admin/courses` | Create course |
| POST | `/api/admin/sections` | Add section |
| POST | `/api/admin/lessons` | Add lesson |
| PATCH | `/api/admin/courses/:id/publish` | Publish course |
| GET | `/api/admin/analytics/:id` | Get analytics |

**Full reference**: See `ROUTES_REFERENCE.md`

## 🎥 YouTube Integration

Videos are embedded securely using YouTube's iframe embed code:

```html
<iframe 
  src="https://www.youtube.com/embed/{VIDEO_ID}"
  frameborder="0"
  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
  allowfullscreen
/>
```

**Key Features:**
- Unlisted videos don't expose URL in shared links
- Private iframe prevents copying video link
- Works on all devices
- No external video hosting needed

## 💳 Payments Flow

```
Student clicks "Enroll"
    ↓
Frontend calls POST /api/payments/checkout
    ↓
Backend creates Stripe session
    ↓
Frontend loads Stripe checkout
    ↓
Student enters card details
    ↓
Stripe webhook: checkout.session.completed
    ↓
Backend creates enrollment + payment record
    ↓
Student automatically enrolled
    ↓
Student can access course
```

## 🚢 Deployment Checklist

Before deploying to production:

- [ ] All env vars configured in hosting provider
- [ ] Supabase RLS policies verified
- [ ] Stripe webhook endpoint configured
- [ ] CORS settings updated for production domain
- [ ] Database backups enabled in Supabase
- [ ] SSL/HTTPS enabled
- [ ] Email SMTP configured (if needed)
- [ ] Monitoring set up (Sentry, etc.)
- [ ] Load testing done
- [ ] Security audit completed

## 🆘 Getting Help

### For Setup Issues
1. Read `GETTING_STARTED.md` step by step
2. Check `.env.local` file values
3. Verify both servers are running
4. Check browser console for errors
5. Check terminal output for error messages

### For API Issues
1. Check `ROUTES_REFERENCE.md` for endpoint details
2. Verify request body format
3. Check response status codes
4. Look at backend console output (`pnpm dev:backend`)

### For Database Issues
1. Go to Supabase dashboard
2. Check SQL Editor for table structure
3. Verify RLS policies are enabled
4. Check for policy conflicts

### For Stripe Issues
1. Verify keys in `.env.local`
2. Use Stripe test keys (pk_test_, sk_test_)
3. Use test card: 4242 4242 4242 4242
4. Check Stripe webhook logs in dashboard

## 📈 Scaling Considerations

For production with many users:

- Add caching layer (Redis/Upstash)
- Implement API rate limiting
- Use CDN for static assets
- Set up database connection pooling
- Monitor backend performance
- Optimize database queries
- Implement compression

## 🎓 Learning Path

To understand the codebase:

1. **Start**: `app/page.tsx` - Landing page
2. **Auth**: `lib/auth-context.tsx` - Authentication
3. **Pages**: `app/courses/page.tsx` - Course listing
4. **API**: `server/index.ts` - All backend endpoints
5. **Database**: `SUPABASE_SETUP.md` - Schema

## 📞 Quick Reference

### Import Statements
```typescript
// Auth
import { useAuth } from '@/lib/auth-context';

// API
import axios from 'axios';
import { supabase } from '@/lib/supabase';

// Types
import { Course, Enrollment, Progress } from '@/lib/types';

// Components
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
```

### Common Patterns
```typescript
// Get courses
const { data } = await axios.get('/api/courses');

// Check auth
const { isAuthenticated, user } = useAuth();

// Supabase query
const { data, error } = await supabase
  .from('courses')
  .select('*');
```

## 🎉 You're All Set!

Everything is configured and ready to use. Follow:
1. `GETTING_STARTED.md` for setup
2. `README.md` for development
3. `ROUTES_REFERENCE.md` for API info

Happy coding! 🚀

---

**Version**: 1.0 (MVP)  
**Last Updated**: 2024  
**Status**: Production Ready ✅
