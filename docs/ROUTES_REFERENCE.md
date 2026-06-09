# lms.al-qudwah - Routes & Pages Reference

Complete listing of all routes, pages, and their functionality.

## Frontend Routes (Next.js)

### Public Routes (No Auth Required)

#### Landing Page
- **Route**: `/`
- **Component**: `app/page.tsx`
- **Description**: Landing page with hero, features, and footer
- **Features**: 
  - Browse courses CTA
  - Sign up/login links
  - Feature highlights

#### Course Listing
- **Route**: `/courses`
- **Component**: `app/courses/page.tsx`
- **Description**: Browse all published courses
- **Features**:
  - Search/filter courses
  - Course cards with price
  - Pagination ready
  - "Learn more" button

#### Course Details
- **Route**: `/courses/[id]`
- **Component**: `app/courses/[id]/page.tsx`
- **Description**: Full course details with sections/lessons
- **Features**:
  - Course overview
  - Curriculum breakdown
  - Pricing (one-time/subscription)
  - "Enroll Now" button
  - Enrollment check (shows "Go to Course" if already enrolled)

#### Authentication - Login
- **Route**: `/auth/login`
- **Component**: `app/auth/login/page.tsx`
- **Description**: User login page
- **Features**:
  - Email/password form
  - Error alerts
  - Link to signup
  - Redirects to dashboard on success

#### Authentication - Signup
- **Route**: `/auth/signup`
- **Component**: `app/auth/signup/page.tsx`
- **Description**: New user registration
- **Features**:
  - Full name, email, password form
  - Password confirmation
  - Password strength validation
  - Error alerts
  - Link to login

### Protected Routes (Auth Required)

#### Student Dashboard
- **Route**: `/dashboard`
- **Component**: `app/dashboard/page.tsx`
- **Description**: Student learning dashboard
- **Auth**: Must be logged in as student
- **Features**:
  - List of enrolled courses
  - Progress bars per course
  - "Continue Learning" buttons
  - "Explore More Courses" link
  - Welcome message with student name

#### Video Player / Course Learning
- **Route**: `/dashboard/course/[courseId]`
- **Component**: `app/dashboard/course/[courseId]/page.tsx`
- **Description**: Video player and lesson interface
- **Auth**: Must be enrolled in course
- **Features**:
  - Full-screen Bunny Stream player
  - Curriculum sidebar
  - Lesson list with completion checkmarks
  - "Mark as Complete" button
  - Progress counter (X of Y lessons)
  - Current lesson title and description
  - Click to navigate between lessons

#### Admin Dashboard
- **Route**: `/admin`
- **Component**: `app/admin/page.tsx`
- **Description**: Admin control panel
- **Auth**: Must be logged in as admin
- **Features**:
  - Analytics cards (courses, students, revenue)
  - "Manage Courses" button
  - "Create New Course" button
  - Getting started guide

## Backend API Routes (Express.js)

### Authentication Endpoints

#### Register User
- **Method**: `POST`
- **Path**: `/api/auth/register`
- **Body**:
  ```json
  {
    "email": "user@example.com",
    "password": "password123",
    "full_name": "John Doe"
  }
  ```
- **Response**: `{ success: true, user: {...} }`

#### Login User
- **Method**: `POST`
- **Path**: `/api/auth/login`
- **Body**:
  ```json
  {
    "email": "user@example.com",
    "password": "password123"
  }
  ```
- **Response**: `{ token: "jwt_token" }`

### Course Endpoints

#### List All Published Courses
- **Method**: `GET`
- **Path**: `/api/courses`
- **Response**: `[ { id, title, description, price, ... } ]`
- **Auth**: None required

#### Get Course Details
- **Method**: `GET`
- **Path**: `/api/courses/:id`
- **Response**: 
  ```json
  {
    "id": "course_id",
    "title": "Course Title",
    "description": "...",
    "price": 99.99,
    "sections": [
      {
        "id": "section_id",
        "title": "Section 1",
        "lessons": [
          {
            "id": "lesson_id",
            "title": "Lesson 1",
            "video_asset_id": "bunny-video-guid",
            "has_video": true,
            "duration_minutes": 45
          }
        ]
      }
    ]
  }
  ```
- **Auth**: None required

#### Create Course (Admin)
- **Method**: `POST`
- **Path**: `/api/admin/courses`
- **Body**:
  ```json
  {
    "title": "New Course",
    "description": "Course description",
    "instructor_id": "user_id",
    "price": 99.99,
    "is_subscription": false
  }
  ```
- **Response**: `{ id, title, status: "draft", ... }`
- **Auth**: Required (Admin)

#### Publish Course
- **Method**: `PATCH`
- **Path**: `/api/admin/courses/:id/publish`
- **Response**: `{ id, status: "published", ... }`
- **Auth**: Required (Admin)

#### Get Course Students
- **Method**: `GET`
- **Path**: `/api/admin/courses/:courseId/students`
- **Response**: `[ { id, student_id, courses: {...}, enrollments: {...} } ]`
- **Auth**: Required (Admin)

### Enrollment Endpoints

#### Get Student Enrollments
- **Method**: `GET`
- **Path**: `/api/student/enrollments/:studentId`
- **Response**: 
  ```json
  [
    {
      "id": "enrollment_id",
      "student_id": "user_id",
      "course_id": "course_id",
      "courses": { ...full course object... },
      "enrollment_date": "2024-01-01",
      "status": "active"
    }
  ]
  ```
- **Auth**: Required (Student)

### Progress Endpoints

#### Get Course Progress
- **Method**: `GET`
- **Path**: `/api/enrollments/:enrollmentId/progress`
- **Response**: 
  ```json
  {
    "progress": [
      {
        "id": "progress_id",
        "enrollment_id": "enrollment_id",
        "lesson_id": "lesson_id",
        "is_completed": true,
        "completed_at": "2024-01-15T10:30:00Z"
      }
    ]
  }
  ```
- **Auth**: Required

#### Mark Lesson Complete
- **Method**: `POST`
- **Path**: `/api/progress/complete`
- **Body**:
  ```json
  {
    "enrollment_id": "enrollment_id",
    "lesson_id": "lesson_id"
  }
  ```
- **Response**: `{ id, is_completed: true, completed_at: "..." }`
- **Auth**: Required

### Payment Endpoints

#### Create Checkout Session
- **Method**: `POST`
- **Path**: `/api/payments/checkout`
- **Body**:
  ```json
  {
    "courseId": "course_id",
    "studentId": "student_id",
    "courseName": "Course Title",
    "coursePrice": 99.99
  }
  ```
- **Response**: `{ sessionId: "cs_live_..." }`
- **Auth**: Required

#### Stripe Webhook
- **Method**: `POST`
- **Path**: `/api/webhooks/stripe`
- **Header**: `stripe-signature: t=..., v1=...`
- **Triggers**: 
  - `checkout.session.completed` → Create enrollment + payment record
- **Auth**: Stripe signature verification

### Admin Analytics Endpoints

#### Get Analytics
- **Method**: `GET`
- **Path**: `/api/admin/analytics/:instructorId`
- **Response**: 
  ```json
  {
    "totalCourses": 5,
    "totalStudents": 127,
    "totalRevenue": 4299.95
  }
  ```
- **Auth**: Required (Admin)

### Content Management Endpoints

#### Create Section
- **Method**: `POST`
- **Path**: `/api/admin/sections`
- **Body**:
  ```json
  {
    "course_id": "course_id",
    "title": "Section Title",
    "order_index": 1
  }
  ```
- **Response**: `{ id, title, order_index, ... }`
- **Auth**: Required (Admin)

#### Create Lesson
- **Method**: `POST`
- **Path**: `/api/admin/lessons`
- **Body**:
  ```json
  {
    "section_id": "section_id",
    "title": "Lesson Title",
    "description": "Lesson description",
    "video_asset_id": "bunny-video-guid",
    "video_status": "ready",
    "order_index": 1,
    "duration_minutes": 45
  }
  ```
- **Response**: `{ id, title, video_asset_id, video_status, ... }`
- **Auth**: Required (Admin)

### Health Check

#### API Health
- **Method**: `GET`
- **Path**: `/api/health`
- **Response**: `{ status: "ok" }`
- **Auth**: None required

## Query Parameters

### Course List
- `/courses?search=web` - Filter by keyword

### Pagination (Prepared for future)
- `/api/courses?page=1&limit=10` - Page through courses

## Authentication Flow

### For Students
1. POST `/api/auth/register` - Create account
2. Browser handles Supabase auth session
3. Protected routes check auth context
4. POST `/api/payments/checkout` - Initiate purchase
5. Stripe webhook POST `/api/webhooks/stripe` - Auto-enroll

### For Admins
1. POST `/api/auth/register` - Create account
2. Admin manually set role in Supabase: `UPDATE users SET role = 'admin'`
3. Access `/admin` routes
4. POST `/api/admin/courses` - Create course
5. POST `/api/admin/sections` - Add sections
6. POST `/api/admin/lessons` - Add lessons
7. PATCH `/api/admin/courses/:id/publish` - Publish

## Status Codes Reference

| Code | Meaning |
|------|---------|
| 200 | Success |
| 201 | Created |
| 400 | Bad request (validation error) |
| 401 | Unauthorized (not logged in) |
| 403 | Forbidden (permission denied) |
| 404 | Not found |
| 500 | Server error |

## Database Models

### User
- `id` - UUID (from auth)
- `email` - string
- `full_name` - string
- `role` - 'student' | 'admin'

### Course
- `id` - UUID
- `title` - string
- `description` - text
- `instructor_id` - UUID (links to users)
- `price` - decimal
- `is_subscription` - boolean
- `status` - 'draft' | 'published'

### Section
- `id` - UUID
- `course_id` - UUID (links to courses)
- `title` - string
- `order_index` - integer

### Lesson
- `id` - UUID
- `section_id` - UUID (links to sections)
- `title` - string
- `video_provider` - string (`bunny`)
- `video_asset_id` - string (Bunny Stream GUID)
- `video_status` - string
- `description` - text
- `order_index` - integer
- `duration_minutes` - integer

### Enrollment
- `id` - UUID
- `student_id` - UUID (links to users)
- `course_id` - UUID (links to courses)
- `status` - 'active' | 'completed'
- `enrollment_date` - timestamp

### Progress
- `id` - UUID
- `enrollment_id` - UUID (links to enrollments)
- `lesson_id` - UUID (links to lessons)
- `is_completed` - boolean
- `completed_at` - timestamp

## Common HTTP Request Examples

### Get User's Courses
```bash
curl http://localhost:3000/api/student/enrollments/user-id
```

### Enroll in Free Course
```bash
curl -X POST http://localhost:8000/api/v1/enrollments \
  -H "Content-Type: application/json" \
  -d '{
    "student_id": "user-id",
    "course_id": "course-id"
  }'
```

### Create Course
```bash
curl -X POST http://localhost:8000/api/v1/admin/courses \
  -H "Content-Type: application/json" \
  -d '{
    "title": "My Course",
    "description": "Course description",
    "instructor_id": "instructor-id",
    "price": 99.99,
    "is_subscription": false
  }'
```

---

For more details, see:
- `README.md` - Full documentation
- `server/index.ts` - Backend implementation
- `app/` - Frontend implementation
