# FastAPI Backend for lms.al-qudwah

This is the FastAPI backend that handles all business logic, authentication, and database operations for lms.al-qudwah.

## Features

- **Authentication**: JWT-based authentication with bcrypt password hashing
- **Database**: SQLAlchemy ORM with PostgreSQL support
- **API**: RESTful API with automatic OpenAPI/Swagger documentation
- **CORS**: Configured for Next.js frontend

## Project Structure

```
backend/
├── app/
│   ├── api/
│   │   ├── deps.py              # Dependency injection (auth)
│   │   └── v1/
│   │       ├── __init__.py      # API router setup
│   │       └── endpoints/
│   │           ├── admin.py       # Admin analytics endpoints
│   │           ├── auth.py        # Auth endpoints (login/register)
│   │           ├── courses.py     # Course CRUD endpoints
│   │           └── enrollments.py # Enrollment & progress endpoints
│   ├── core/
│   │   ├── config.py            # Configuration settings
│   │   └── security.py          # JWT and password hashing
│   ├── db/
│   │   └── base.py              # Database connection and models
│   ├── models/
│   │   ├── course.py            # Course, Section, Lesson models
│   │   ├── enrollment.py        # Enrollment, Progress models
│   │   ├── payment.py           # Payment model
│   │   └── user.py              # User model
│   ├── schemas/
│   │   ├── course.py            # Course Pydantic schemas
│   │   ├── enrollment.py        # Enrollment schemas
│   │   └── user.py              # User schemas
│   ├── services/
│   │   ├── admin_service.py     # Admin analytics logic
│   │   ├── auth_service.py      # Authentication logic
│   │   ├── course_service.py    # Course business logic
│   │   └── enrollment_service.py  # Enrollment business logic
│   └── main.py                  # FastAPI app entry point
├── requirements.txt             # Python dependencies
├── Dockerfile                   # Docker configuration
├── run.py                       # Development runner
└── .env.example                 # Environment variables template

```

## Setup Instructions

### 1. Install Dependencies

```bash
cd backend
pip install -r requirements.txt
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and update the values:

```bash
cp .env.example .env
```

Required environment variables:

| Variable | Description | Default |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://user:password@localhost:5432/lms_db` |
| `SECRET_KEY` | JWT secret key | Generate a secure random string |
| `FRONTEND_URL` | Next.js frontend URL | `http://localhost:3000` |

### 3. Run the Backend

Development mode with auto-reload:

```bash
python run.py
```

Or using uvicorn directly:

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 4. API Documentation

Once running, access the interactive API documentation:

- Swagger UI: http://localhost:8000/docs
- ReDoc: http://localhost:8000/redoc

## Using with Supabase Database

If you're using Supabase PostgreSQL, set your connection string:

```bash
DATABASE_URL=postgresql://postgres.[project_ref]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres?sslmode=require
```

## Using with Docker

```bash
cd backend
docker build -t lms-backend .
docker run -p 8000:8000 --env-file .env lms-backend
```

## API Endpoints Overview

### Authentication
- `POST /api/v1/auth/register` - Register new user
- `POST /api/v1/auth/login` - Login (returns JWT token)
- `GET /api/v1/auth/me` - Get current user info

### Courses (Public)
- `GET /api/v1/courses/public` - List all published courses
- `GET /api/v1/courses/public/website` - List published courses visible on the marketing website
- `GET /api/v1/courses/public/{id}` - Get course details with sections/lessons

### Courses (Admin - requires JWT)
- `GET /api/v1/courses/admin` - List instructor's courses
- `POST /api/v1/courses/admin` - Create new course
- `POST /api/v1/courses/admin/sections` - Add section to course
- `POST /api/v1/courses/admin/lessons` - Add lesson to section
- `PATCH /api/v1/courses/admin/{id}/publish` - Publish a course

### Enrollments (Requires JWT)
- `GET /api/v1/student/my-enrollments` - Get user's enrollments
- `POST /api/v1/student/enroll` - Enroll in a course
- `GET /api/v1/student/{id}/progress` - Get enrollment progress
- `POST /api/v1/student/{enrollment_id}/progress/{lesson_id}/complete` - Mark lesson complete

### Admin Analytics (Requires JWT + admin role)
- `GET /api/v1/admin/analytics` - Get instructor analytics

## Authentication Flow

1. User registers or logs in via `/auth/register` or `/auth/login`
2. Server returns a JWT `access_token`
3. Frontend stores token in `localStorage`
4. Frontend sends token in `Authorization: Bearer {token}` header
5. Server validates token and identifies user from JWT payload
