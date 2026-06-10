# lms.al-qudwah - Learning Management System

A full-stack learning management system with FastAPI backend and Next.js frontend.

## 🏗️ Architecture

```
lms.al-qudwah/
├── frontend/          # Next.js 16 + React 19 + TypeScript
├── backend/           # FastAPI + SQLAlchemy + PostgreSQL
├── docs/              # Documentation files
└── README.md          # This file
```

- **Frontend**: Next.js 16 with App Router, React Server Components, Tailwind CSS, shadcn/ui
- **Backend**: FastAPI with SQLAlchemy ORM, JWT authentication, PostgreSQL database
- **Database**: PostgreSQL (can use Supabase or local PostgreSQL)

## 🚀 Quick Start

### Prerequisites

- Node.js 18+
- Python 3.11+
- PostgreSQL (or Supabase account)

### 1. Install All Dependencies

```bash
# Install root dependencies (runs both frontend and backend)
npm run install:all

# Or install separately:
cd frontend && npm install
cd backend && pip install -r requirements.txt
```

### 2. Environment Setup

**Frontend** (`frontend/.env.local`):
```env
NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
```

**Backend** — copy `backend/.env.example` → `backend/.env` and fill in Supabase, Bunny, Redis, etc. (see `docs/GETTING_STARTED.md`).

### 3. Run Both Services

```powershell
# Windows (recommended)
.\run.ps1

# Or via npm (calls run.ps1)
npm run dev
```

Or run separately:

```bash
# Terminal 1 - Backend
npm run dev:backend
# Runs at http://localhost:8000

# Terminal 2 - Frontend  
npm run dev:frontend
# Runs at http://localhost:3000
```

## 📁 Project Structure

### Frontend (`frontend/`)
```
frontend/
├── app/                    # Next.js App Router
│   ├── auth/              # Login & signup pages
│   ├── courses/           # Course catalog & details
│   ├── dashboard/         # Student dashboard & video player
│   └── admin/             # Admin panel
├── components/            # React components
│   ├── ui/               # shadcn/ui components
│   ├── header.tsx
│   ├── hero-section.tsx
│   └── ...
├── lib/                   # Utilities & API clients
│   ├── auth-context.tsx   # Auth state management
│   ├── api-client.ts     # FastAPI client
│   ├── data-api.ts       # Data fetching functions
│   └── types.ts          # TypeScript types
├── public/               # Static assets
└── package.json
```

### Backend (`backend/`)
```
backend/
├── app/
│   ├── api/v1/endpoints/  # API route handlers
│   │   ├── auth.py       # JWT login/register
│   │   ├── courses.py    # Course CRUD
│   │   ├── enrollments.py
│   │   └── admin.py
│   ├── core/             # Config & security
│   ├── db/               # Database setup
│   ├── models/           # SQLAlchemy models
│   ├── schemas/          # Pydantic schemas
│   ├── services/         # Business logic
│   └── main.py           # FastAPI entry point
├── requirements.txt
└── .env
```

## 📚 Documentation

- `docs/APP_FLOW.md` - End-to-end application flow
- `docs/GETTING_STARTED.md` - Setup guide
- `docs/SUPABASE_SETUP.md` - Supabase database setup
- `docs/ROUTES_REFERENCE.md` - API routes reference
- `backend/README.md` - Backend API documentation

## 🔒 Security (before pushing to GitHub)

- **Never commit** `backend/.env`, `frontend/.env.local`, or any file with real API keys.
- Use `backend/.env.example` and `frontend/.env.example` as templates only (placeholders, no secrets).
- `.gitignore` blocks `.env*`, `backend/data/`, OAuth token files, and credentials JSON.
- If a key was ever committed, **rotate it** in Supabase/Bunny/Twilio/Redis dashboards, then purge from git history.

## 🔐 Authentication Flow

1. User logs in via `/auth/login` page
2. Frontend calls `POST /api/v1/auth/login`
3. Backend validates credentials and returns JWT token
4. Frontend stores token in `localStorage`
5. Frontend sends `Authorization: Bearer {token}` with all API requests
6. Backend extracts user from JWT and processes requests

## 🎯 Key Features

### Student
- Browse published courses
- Enroll in free/paid courses
- Watch Bunny Stream videos (protected playback)
- Track progress
- Dashboard with enrolled courses

### Admin
- Create courses with sections & lessons
- Publish/unpublish courses
- View analytics (revenue, students)
- Manage course content

## 🛠️ Development

### Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Run frontend + backend |
| `npm run dev:frontend` | Run frontend only |
| `npm run dev:backend` | Run backend only |
| `npm run build` | Build frontend for production |
| `npm run lint` | Run ESLint |
| `npm run install:all` | Install all dependencies |

### API Documentation

When backend is running:
- **Swagger UI**: http://localhost:8000/docs
- **ReDoc**: http://localhost:8000/redoc

## 📊 Database

Uses PostgreSQL with SQLAlchemy ORM. Main tables:
- `users` - User accounts
- `courses` - Course metadata
- `sections` - Course sections
- `lessons` - Individual lessons
- `enrollments` - Student enrollments
- `progress` - Lesson completion tracking

## 🚧 Phase 2 Features (Future)

- Quiz system with grading
- Certificate generation
- Advanced analytics
- Subscription management
- Email notifications
- Discussion forums
- Video uploads (Bunny Stream)

## Deploying to Vercel

The Next.js app lives in **`frontend/`**. Vercel must use that folder as the project root — do **not** deploy from the repository root (that breaks `.next` / serverless paths).

Use **one** of these Vercel setups (not both):

### Option A — Recommended (Root Directory = `frontend`)

| Setting | Value |
|---------|--------|
| **Root Directory** | `frontend` |
| **Framework Preset** | Next.js |
| **Output Directory** | *(empty)* |

### Option B — Monorepo root (Root Directory empty)

| Setting | Value |
|---------|--------|
| **Root Directory** | *(empty)* |
| **Framework Preset** | Next.js |
| **Build Command** | `npm run build` |
| **Install Command** | `npm install` |
| **Output Directory** | *(empty — never copy `.next` manually)* |

The repo root `package.json` includes `next` so Vercel can detect the framework; the build runs in `frontend/` via npm workspaces. **Do not** add a post-build step that copies `frontend/.next` to the repo root.

After changing settings, redeploy with **Clear build cache**.

Required environment variables (Vercel → Settings → Environment Variables):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (if using paid checkout)
- `BACKEND_URL` — production FastAPI URL (used by `next.config.mjs` to proxy `/api/v1/*`)

Deploy the FastAPI backend separately (Railway, Render, Fly.io, etc.); it is not built from this Vercel project.

## 📝 License

MIT License

---

**Built for Al-Qudwah**
