# lms.al-qudwah - Project Structure

This document describes the organized project structure after the refactor.

## Directory Layout

```
lms.al-qudwah/
├── frontend/                  # Next.js Frontend Application
│   ├── app/                   # Next.js App Router
│   │   ├── api/              # API routes (auth sync, etc.)
│   │   ├── auth/             # Login & signup pages
│   │   │   ├── login/
│   │   │   └── signup/
│   │   ├── courses/          # Course catalog
│   │   ├── dashboard/        # Student dashboard & video player
│   │   └── admin/            # Admin dashboard
│   ├── components/           # React components
│   │   ├── ui/              # shadcn/ui components
│   │   ├── header.tsx
│   │   ├── hero-section.tsx
│   │   └── ...
│   ├── hooks/               # Custom React hooks
│   ├── lib/                 # Utilities & API clients
│   │   ├── api-client.ts   # FastAPI HTTP client
│   │   ├── auth-context.tsx # Auth state management
│   │   ├── data-api.ts     # Data fetching functions
│   │   ├── supabase.ts     # Supabase client (legacy)
│   │   ├── types.ts        # TypeScript types
│   │   └── ...
│   ├── public/              # Static assets
│   ├── scripts/             # Utility scripts
│   ├── styles/              # Global styles
│   ├── .env.local           # Frontend environment variables
│   ├── components.json      # shadcn/ui config
│   ├── next.config.mjs      # Next.js configuration
│   ├── package.json         # Frontend dependencies
│   ├── postcss.config.mjs   # PostCSS configuration
│   └── tsconfig.json        # TypeScript configuration
│
├── backend/                   # FastAPI Backend Application
│   ├── app/
│   │   ├── api/
│   │   │   ├── deps.py              # Authentication dependencies
│   │   │   └── v1/
│   │   │       ├── endpoints/
│   │   │       │   ├── admin.py     # Admin analytics endpoints
│   │   │       │   ├── auth.py      # JWT authentication endpoints
│   │   │       │   ├── courses.py   # Course CRUD endpoints
│   │   │       │   └── enrollments.py # Enrollment & progress endpoints
│   │   │       └── __init__.py      # API router setup
│   │   ├── core/
│   │   │   ├── config.py           # Environment configuration
│   │   │   └── security.py         # JWT & password hashing
│   │   ├── db/
│   │   │   └── base.py             # SQLAlchemy database setup
│   │   ├── models/
│   │   │   ├── user.py             # User model
│   │   │   ├── course.py           # Course, Section, Lesson models
│   │   │   ├── enrollment.py       # Enrollment & Progress models
│   │   │   ├── payment.py          # Payment model
│   │   │   └── __init__.py         # Model relationships
│   │   ├── schemas/
│   │   │   ├── user.py             # User Pydantic schemas
│   │   │   ├── course.py           # Course schemas
│   │   │   ├── enrollment.py       # Enrollment schemas
│   │   │   └── __init__.py
│   │   ├── services/
│   │   │   ├── auth_service.py     # Authentication logic
│   │   │   ├── course_service.py   # Course business logic
│   │   │   ├── enrollment_service.py # Enrollment logic
│   │   │   ├── admin_service.py    # Admin analytics logic
│   │   │   └── __init__.py
│   │   └── main.py                 # FastAPI entry point
│   ├── .env                        # Backend environment variables
│   ├── .env.example                # Environment template
│   ├── Dockerfile                  # Docker configuration
│   ├── README.md                   # Backend documentation
│   ├── requirements.txt            # Python dependencies
│   └── run.py                      # Development runner
│
├── docs/                      # Documentation
│   ├── BUILD_SUMMARY.txt
│   ├── FILES_CREATED.md
│   ├── GETTING_STARTED.md
│   ├── MVP_SUMMARY.md
│   ├── PROJECT_INDEX.md
│   ├── README-BACKEND.md
│   ├── ROUTES_REFERENCE.md
│   ├── START_HERE.md
│   └── SUPABASE_SETUP.md
│
├── .gitignore                 # Git ignore rules
├── package.json              # Root package with workspace scripts
└── README.md                 # Main project documentation
```

## Key Design Decisions

### Separation of Concerns
- **Frontend**: Pure presentation layer, no business logic
- **Backend**: All business logic, authentication, database operations
- **API**: RESTful JSON API with JWT authentication

### Authentication
- JWT tokens stored in browser localStorage
- Backend validates tokens on every request
- No Supabase Auth - pure JWT-based auth via FastAPI

### Database Access
- Backend uses SQLAlchemy ORM with PostgreSQL
- No Row Level Security (RLS) issues - backend uses service role
- Frontend never touches database directly

### API Communication
- Frontend calls `http://localhost:8000/api/v1/*`
- Backend CORS configured to allow frontend origin
- All data flows through typed API endpoints

## Running the Project

```bash
# Install all dependencies
npm run install:all

# Run both services
npm run dev

# Or separately:
npm run dev:backend   # FastAPI on :8000
npm run dev:frontend  # Next.js on :3000
```

## Environment Variables

### Frontend (.env.local)
```
NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
```

### Backend (backend/.env)
```
DATABASE_URL=postgresql://...
SECRET_KEY=your-jwt-secret
FRONTEND_URL=http://localhost:3000
```
