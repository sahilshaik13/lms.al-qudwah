# Faris Al Hammadi LMS — Product Requirements Document

---

## 1. Product Overview

| Field        | Detail                                                                 |
|--------------|------------------------------------------------------------------------|
| Name         | Faris Al Hammadi LMS                                                   |
| Type         | Online Course Marketplace                                              |
| Stack        | React (Next.js 14), Node.js/Express or FastAPI, PostgreSQL, Supabase (Auth + Storage), Stripe (Payments), Cloudflare R2 or S3 (Video) |
| Purpose      | A private-label online course platform where Faris Al Hammadi creates and sells courses. Students can access content via monthly subscription or individual course purchase. |
| Owner/Admin  | Faris Al Hammadi (sole admin)                                          |
| End Users    | Students — learners who browse, purchase, and complete courses         |

---

## 2. Problem Statement

Faris Al Hammadi needs a dedicated, branded platform to monetize his knowledge. Current alternatives (Teachable, Udemy) take heavy commissions, lack full branding control, and do not support a flexible hybrid model (subscription + per-course purchase). A custom LMS gives full ownership of content, revenue, and student relationships.

---

## 3. Goals

- Allow Faris to create, manage, and publish video-based courses from an admin dashboard.
- Allow students to register, browse, and access courses either through a monthly subscription or one-time purchase.
- Track each student's progress per course (chapter-level completion).
- Deliver quizzes and assessments per course with auto-grading.
- Issue branded certificates upon course completion.
- Give Faris full revenue and student analytics in one place.

---

## 4. Non-Goals

- No multi-instructor support — Faris is the sole content creator.
- No live streaming or real-time class sessions.
- No community forum or peer messaging.
- No mobile app (web-only, responsive).
- No affiliate or referral system.
- No AI-generated content features.

---

## 5. User Flow (ASCII Diagram)

### Student Flow

```
[Landing Page]
      |
      v
[Browse Course Catalog] ──────────────────────────────────┐
      |                                                    |
      v                                                    v
[Course Detail Page]                             [Pricing / Subscribe Page]
      |                                                    |
   ┌──┴──────────────────────────┐                        v
   |                             |              [Choose: Monthly Plan]
[Buy This Course]        [Already Enrolled]              |
   |                             |              [Stripe Checkout]
   v                             v                        |
[Stripe Checkout]        [Course Player]        [Subscription Active]
   |                      |         |                     |
[Payment OK]         [Watch Video] [Take Quiz]    [Full Catalog Unlocked]
   |                      |         |
   v                      v         v
[Enrolled]          [Mark Complete] [Auto-Grade]
   |                      |         |
   v                      v         v
[Course Player]    [Progress Saved] [Pass → Certificate]
                                    |
                                 [Download PDF]
```

### Admin Flow (Faris)

```
[Admin Login]
      |
      v
[Admin Dashboard]
   |     |       |         |
   v     v       v         v
[Courses][Students][Revenue][Analytics]
   |
   v
[Create Course]
   |
   ├── Add Title, Description, Thumbnail
   ├── Set Price + Subscription Inclusion
   ├── Add Sections → Add Video Lessons
   ├── Add Quiz per Section
   └── Publish / Unpublish
```

---

## 6. API Reference

| Method | Endpoint                              | Auth         | Description                                 |
|--------|---------------------------------------|--------------|---------------------------------------------|
| POST   | /api/auth/register                    | Public       | Student registration                        |
| POST   | /api/auth/login                       | Public       | Student / Admin login                       |
| GET    | /api/courses                          | Public       | List all published courses                  |
| GET    | /api/courses/:id                      | Public       | Get single course detail + curriculum       |
| POST   | /api/courses                          | Admin        | Create new course                           |
| PUT    | /api/courses/:id                      | Admin        | Update course                               |
| DELETE | /api/courses/:id                      | Admin        | Delete course                               |
| POST   | /api/courses/:id/sections             | Admin        | Add section to course                       |
| POST   | /api/sections/:id/lessons             | Admin        | Add video lesson to section                 |
| POST   | /api/sections/:id/quiz                | Admin        | Create quiz for section                     |
| POST   | /api/enroll/:courseId                 | Student      | Enroll student in a course (after purchase) |
| GET    | /api/enroll/my-courses                | Student      | List enrolled courses                       |
| POST   | /api/progress/:lessonId               | Student      | Mark lesson as complete                     |
| GET    | /api/progress/:courseId               | Student      | Get course progress                         |
| POST   | /api/quiz/:quizId/submit              | Student      | Submit quiz answers                         |
| GET    | /api/quiz/:quizId/result              | Student      | Get quiz result                             |
| GET    | /api/certificate/:courseId            | Student      | Generate/download certificate (PDF)         |
| POST   | /api/payments/checkout                | Student      | Create Stripe checkout session              |
| POST   | /api/payments/webhook                 | Stripe       | Handle Stripe payment events                |
| POST   | /api/subscriptions/checkout           | Student      | Create Stripe subscription checkout         |
| GET    | /api/admin/students                   | Admin        | List all students with status               |
| GET    | /api/admin/students/:id               | Admin        | View single student details                 |
| GET    | /api/admin/revenue                    | Admin        | Revenue summary and breakdown               |
| GET    | /api/admin/analytics                  | Admin        | Platform-wide analytics data                |

---

## 7. Code Structure

```
faris-lms/
├── frontend/                         # Next.js 14 App Router
│   ├── app/
│   │   ├── (public)/                 # Unauthenticated routes
│   │   │   ├── page.tsx              # Landing page
│   │   │   ├── courses/
│   │   │   │   ├── page.tsx          # Course catalog
│   │   │   │   └── [id]/page.tsx     # Course detail + preview
│   │   │   ├── pricing/page.tsx      # Subscription pricing page
│   │   │   └── auth/
│   │   │       ├── login/page.tsx
│   │   │       └── register/page.tsx
│   │   ├── (student)/                # Authenticated student routes
│   │   │   ├── dashboard/page.tsx    # Student home + enrolled courses
│   │   │   ├── learn/[courseId]/
│   │   │   │   ├── page.tsx          # Course player wrapper
│   │   │   │   └── [lessonId]/page.tsx # Video lesson + quiz
│   │   │   ├── certificates/page.tsx # My certificates
│   │   │   └── billing/page.tsx      # Manage subscription
│   │   └── (admin)/                  # Admin-only routes
│   │       ├── admin/
│   │       │   ├── dashboard/page.tsx
│   │       │   ├── courses/
│   │       │   │   ├── page.tsx      # Course list
│   │       │   │   ├── new/page.tsx  # Create course form
│   │       │   │   └── [id]/page.tsx # Edit course + curriculum builder
│   │       │   ├── students/page.tsx
│   │       │   ├── revenue/page.tsx
│   │       │   └── analytics/page.tsx
│   ├── components/
│   │   ├── ui/                       # Shared UI primitives (buttons, inputs, modals)
│   │   ├── course/                   # CourseCard, CurriculumList, VideoPlayer
│   │   ├── quiz/                     # QuizRenderer, ResultCard
│   │   ├── progress/                 # ProgressBar, CompletionBadge
│   │   ├── certificate/              # CertificatePreview
│   │   ├── admin/                    # AdminSidebar, CourseBuilder, StudentTable
│   │   └── layout/                   # Navbar, Footer, AuthWrapper
│   ├── lib/
│   │   ├── api.ts                    # Axios/fetch API client
│   │   ├── auth.ts                   # Supabase auth helpers
│   │   └── stripe.ts                 # Stripe client utils
│   └── types/                        # Shared TypeScript types
│
├── backend/                          # FastAPI or Node/Express
│   ├── routes/
│   │   ├── auth.py                   # Register, login, JWT
│   │   ├── courses.py                # CRUD for courses, sections, lessons
│   │   ├── enrollment.py             # Enroll, my-courses
│   │   ├── progress.py               # Lesson completion tracking
│   │   ├── quiz.py                   # Quiz creation, submission, grading
│   │   ├── certificate.py            # PDF certificate generation
│   │   ├── payments.py               # Stripe checkout + webhook
│   │   └── admin.py                  # Students, revenue, analytics
│   ├── models/
│   │   ├── user.py
│   │   ├── course.py
│   │   ├── enrollment.py
│   │   ├── progress.py
│   │   ├── quiz.py
│   │   └── payment.py
│   ├── middleware/
│   │   ├── auth_guard.py             # JWT verification middleware
│   │   └── admin_guard.py            # Admin role check
│   ├── services/
│   │   ├── stripe_service.py         # Stripe API calls
│   │   ├── certificate_service.py    # PDF generation logic
│   │   └── storage_service.py        # Video/file upload to R2/S3
│   └── main.py                       # App entry point
│
└── database/
    └── schema.sql                    # Full PostgreSQL schema
```

---

## 8. Backend Function Map

### `routes/auth.py`

| Function         | Route / Input                      | Output                        | Responsibility                         |
|------------------|------------------------------------|-------------------------------|----------------------------------------|
| register()       | POST /auth/register — name, email, password | User object + JWT  | Create student account, hash password  |
| login()          | POST /auth/login — email, password | JWT + user role               | Authenticate user, return token        |
| get_me()         | GET /auth/me — JWT header          | Current user profile          | Verify token, return user              |

### `routes/courses.py`

| Function            | Route / Input                          | Output                  | Responsibility                        |
|---------------------|----------------------------------------|-------------------------|---------------------------------------|
| list_courses()      | GET /courses                           | Array of course objects | Return all published courses          |
| get_course()        | GET /courses/:id                       | Full course + sections  | Return course details and curriculum  |
| create_course()     | POST /courses — title, desc, price, etc.| Created course object  | Admin: create course record           |
| update_course()     | PUT /courses/:id                       | Updated course          | Admin: edit course fields             |
| delete_course()     | DELETE /courses/:id                    | Success message         | Admin: remove course                  |
| add_section()       | POST /courses/:id/sections             | Section object          | Admin: add section to course          |
| add_lesson()        | POST /sections/:id/lessons             | Lesson object           | Admin: add video lesson               |

### `routes/enrollment.py`

| Function          | Route / Input              | Output                     | Responsibility                           |
|-------------------|----------------------------|----------------------------|------------------------------------------|
| enroll_student()  | POST /enroll/:courseId     | Enrollment record          | Create enrollment after payment verified |
| my_courses()      | GET /enroll/my-courses     | Array of enrolled courses  | Return student's enrolled courses        |
| check_access()    | Internal — userId, courseId| Boolean                    | Check if student can access course       |

### `routes/progress.py`

| Function            | Route / Input                 | Output              | Responsibility                        |
|---------------------|-------------------------------|---------------------|---------------------------------------|
| mark_complete()     | POST /progress/:lessonId      | Progress record     | Mark lesson done, calculate % complete|
| get_progress()      | GET /progress/:courseId       | Progress summary    | Return completion % per course        |

### `routes/quiz.py`

| Function          | Route / Input                          | Output              | Responsibility                         |
|-------------------|----------------------------------------|---------------------|----------------------------------------|
| create_quiz()     | POST /sections/:id/quiz — questions[]  | Quiz object         | Admin: create quiz with answer keys    |
| submit_quiz()     | POST /quiz/:id/submit — answers[]      | Score + feedback    | Grade answers, store result            |
| get_result()      | GET /quiz/:id/result                   | Score, pass/fail    | Return student's quiz result           |

### `routes/certificate.py`

| Function              | Route / Input              | Output         | Responsibility                               |
|-----------------------|----------------------------|----------------|----------------------------------------------|
| generate_certificate()| GET /certificate/:courseId | PDF file       | Check 100% completion, render branded PDF    |

### `routes/payments.py`

| Function              | Route / Input                    | Output                  | Responsibility                             |
|-----------------------|----------------------------------|-------------------------|--------------------------------------------|
| create_checkout()     | POST /payments/checkout          | Stripe checkout URL     | One-time course purchase session           |
| create_subscription() | POST /subscriptions/checkout     | Stripe checkout URL     | Monthly plan session                       |
| stripe_webhook()      | POST /payments/webhook           | 200 OK                  | Confirm payment, trigger enrollment        |

### `routes/admin.py`

| Function            | Route / Input               | Output                   | Responsibility                        |
|---------------------|-----------------------------|--------------------------|---------------------------------------|
| list_students()     | GET /admin/students         | Array of student records | All students with enrollment + status |
| get_student()       | GET /admin/students/:id     | Student detail object    | Single student profile + history      |
| revenue_summary()   | GET /admin/revenue          | Revenue breakdown        | Total, monthly, per-course earnings   |
| analytics()         | GET /admin/analytics        | Analytics object         | Enrollments, completions, quiz stats  |

---

## 9. Frontend Function / Component Map

### `components/course/`

| Component        | Props / Input                          | Output / Behavior                              |
|------------------|----------------------------------------|------------------------------------------------|
| CourseCard       | course object                          | Renders title, thumbnail, price, CTA button    |
| CurriculumList   | sections[], userProgress               | Accordion list of sections and lessons         |
| VideoPlayer      | lessonId, videoUrl                     | Embedded video with completion trigger on end  |
| CourseHero       | course object                          | Large banner with title, description, enroll CTA|

### `components/quiz/`

| Component     | Props / Input            | Output / Behavior                                   |
|---------------|--------------------------|-----------------------------------------------------|
| QuizRenderer  | quiz object              | Renders questions, accepts answers, submit button   |
| ResultCard    | score, pass, feedback[]  | Shows score, pass/fail badge, question breakdown    |

### `components/progress/`

| Component        | Props / Input         | Output / Behavior                              |
|------------------|-----------------------|------------------------------------------------|
| ProgressBar      | percent (0–100)       | Visual progress bar                            |
| CompletionBadge  | isComplete            | Shows "Completed" badge if true                |

### `components/admin/`

| Component       | Props / Input             | Output / Behavior                                    |
|-----------------|---------------------------|------------------------------------------------------|
| CourseBuilder   | courseId (optional)       | Full course creation/edit form with section manager  |
| StudentTable    | students[]                | Sortable table of students with enrollment details   |
| RevenueChart    | revenueData[]             | Bar/line chart of monthly revenue                    |
| AnalyticsCards  | analyticsData             | KPI cards: total students, completions, revenue      |

### Page-level functions (Next.js App Router)

| Page                      | Data Fetching                              | Key Actions                                 |
|---------------------------|--------------------------------------------|---------------------------------------------|
| /courses                  | Fetch all published courses                | Filter, search, navigate to detail          |
| /courses/[id]             | Fetch course + check enrollment            | Preview, enroll, or continue                |
| /learn/[courseId]/[lessonId]| Fetch lesson + progress                  | Watch video, mark complete, take quiz       |
| /dashboard (student)      | Fetch enrolled courses + progress          | Resume learning, view certificates          |
| /admin/courses            | Fetch all courses (admin)                  | Create, edit, publish/unpublish             |
| /admin/students           | Fetch all students                         | View profiles, filter by status             |
| /admin/revenue            | Fetch revenue data                         | View charts, export data                    |

---

## 10. Data Flow Diagram (ASCII)

```
STUDENT PURCHASE FLOW
─────────────────────
[Student] ──clicks Enroll──► [Frontend Checkout Page]
                                        │
                              POST /payments/checkout
                                        │
                                        ▼
                               [Backend: Stripe API]
                                        │
                              Returns checkout_url
                                        │
                                        ▼
                           [Stripe Hosted Checkout]
                                        │
                           Payment success / failure
                                        │
                    ┌───────────────────┘
                    ▼
          [Stripe Webhook → POST /payments/webhook]
                    │
          Verify event signature
                    │
                    ▼
          [Trigger: enroll_student()]
                    │
                    ▼
          [PostgreSQL: enrollments table]
                    │
                    ▼
          [Student can now access course]


LESSON COMPLETION FLOW
──────────────────────
[Student watches video]
        │
  Video ends (onEnded)
        │
        ▼
POST /progress/:lessonId
        │
        ▼
[Backend saves progress record]
        │
        ▼
[Check: all lessons complete?]
   │              │
  No             Yes
   │              │
   ▼              ▼
[Update %]   [Unlock Certificate]
                  │
                  ▼
       GET /certificate/:courseId
                  │
                  ▼
       [Generate branded PDF]
                  │
                  ▼
       [Student downloads certificate]


ADMIN COURSE CREATION FLOW
──────────────────────────
[Faris logs in as Admin]
        │
        ▼
[Admin Dashboard → New Course]
        │
        ▼
[Fill form: title, desc, price, thumbnail]
        │
        ▼
POST /courses → [Course record created in DB]
        │
        ▼
[Add Sections → Add Lessons]
        │
POST /sections/:id/lessons
        │
[Upload video → Storage (R2/S3)]
        │
[Video URL saved to lesson record]
        │
        ▼
[Add Quiz per Section]
POST /sections/:id/quiz
        │
        ▼
[Publish Course → visible in catalog]
```

---

## 11. Implementation Plan

### Phase 1 — Foundation
- [ ] Set up Next.js 14 project with App Router
- [ ] Set up FastAPI/Node backend with PostgreSQL
- [ ] Supabase Auth integration (student registration + login)
- [ ] Admin auth with role-based route protection
- [ ] Database schema: users, courses, sections, lessons, enrollments, progress, quizzes, payments
- [ ] Cloud storage setup (Cloudflare R2 or AWS S3) for video uploads

### Phase 2 — Course Management (Admin)
- [ ] Admin dashboard layout and sidebar
- [ ] Course creation form (title, description, thumbnail, price)
- [ ] Section and lesson manager (add/edit/reorder)
- [ ] Video upload flow → stored to R2/S3, URL saved to DB
- [ ] Publish / unpublish toggle per course

### Phase 3 — Student-Facing Catalog
- [ ] Landing page with featured courses
- [ ] Course catalog page with search/filter
- [ ] Course detail page with curriculum preview
- [ ] Pricing page with subscription vs. per-course options

### Phase 4 — Payments
- [ ] Stripe one-time checkout for individual course purchase
- [ ] Stripe Subscription checkout for monthly plan
- [ ] Webhook handler → auto-enroll on payment success
- [ ] Student billing page (manage / cancel subscription)

### Phase 5 — Learning Experience
- [ ] Course player (video + curriculum sidebar)
- [ ] Lesson completion tracking (mark on video end)
- [ ] Chapter/section progress bar
- [ ] Quiz renderer per section
- [ ] Auto-grading quiz submission
- [ ] Quiz result display

### Phase 6 — Certificates & Progress
- [ ] Course completion detection (100% lessons done)
- [ ] Branded PDF certificate generation
- [ ] Student certificates page (list + download)
- [ ] Student dashboard (enrolled courses + overall progress)

### Phase 7 — Admin Analytics
- [ ] Revenue dashboard (total, monthly, per-course)
- [ ] Student table with enrollment and progress status
- [ ] Completion rate and quiz performance charts
- [ ] Export data (CSV)

### Phase 8 — Polish & Launch
- [ ] Responsive design across all pages
- [ ] Email notifications (welcome, enrollment, certificate)
- [ ] SEO metadata for course pages
- [ ] Final QA and security review
- [ ] Deploy to Vercel (frontend) + Cloud Run / Railway (backend)

---

## 12. Tech Decisions & Rationale

| Decision                     | Choice                          | Rationale                                                                 |
|------------------------------|---------------------------------|---------------------------------------------------------------------------|
| Frontend framework           | Next.js 14 (App Router)         | SSR for SEO on course pages, fast routing, industry standard              |
| Backend                      | FastAPI (Python)                | Familiar to Sahil's stack, fast, great for structured APIs                |
| Database                     | PostgreSQL via Supabase         | Relational data fits LMS perfectly (courses → sections → lessons)         |
| Auth                         | Supabase Auth                   | Built-in JWT, social login, easy role management                          |
| Video storage                | Cloudflare R2 or AWS S3         | Cost-effective, scalable, signed URL delivery for access control          |
| Payments                     | Stripe                          | Industry standard, supports both one-time and subscriptions out of the box|
| Subscription model           | Stripe Billing (monthly)        | Automated billing, webhook-driven enrollment, easy to cancel              |
| Certificate generation       | ReportLab (Python) or PDFKit    | Server-side branded PDF, no third-party dependency                        |
| Deployment (frontend)        | Vercel                          | Zero-config Next.js deployment, global CDN                                |
| Deployment (backend)         | Cloud Run or Railway            | Containerized, auto-scaling, Sahil's GCP familiarity                      |
| State management             | Zustand or React Context        | Lightweight for this scale, avoids Redux overhead                         |
| Styling                      | Tailwind CSS                    | Rapid UI development, consistent design system                            |
