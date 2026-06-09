# lms.al-qudwah — Application Flow

How the app works today: architecture, request paths, auth, student/admin journeys, video, and analytics.

---

## 1. High-level architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│  Browser (http://localhost:3000)                                      │
│  Next.js 16 App Router + React + shadcn/ui                              │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │
          fetch("/api/v1/...")  │  same-origin in dev (Next.js rewrite)
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  Next.js proxy (next.config.mjs)                                        │
│  /api/v1/*  →  http://127.0.0.1:8000/api/v1/*                           │
│  /health    →  http://127.0.0.1:8000/health                             │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  FastAPI REST API (:8000) — all browser traffic                         │
│  app/main.py → routers → services → PostgreSQL (Supabase)               │
└───────┬─────────────────┬──────────────────┬────────────────────────────┘
        │                 │                  │
        ▼                 ▼                  ▼
  Supabase Auth     Bunny Stream        Redis (optional)
  (login/JWT)       (video upload/      (analytics cache +
                    playback HLS)        rate limiting)
        │
        ▼
  Supabase Storage
  (thumbnails, watch-analytics JSON)
```

---

## 2. Repository layout

| Path | Role |
|------|------|
| `frontend/` | Next.js UI — pages, components, hooks, API client |
| `backend/` | FastAPI — endpoints, services, models, migrations |
| `docs/` | Documentation (this file, setup guides) |
| `run.ps1` | Starts REST (:8000) + frontend (:3000) in two terminals |

---

## 3. Local development

```powershell
.\run.ps1 -KillExisting
```

| Terminal | Port | Purpose |
|----------|------|---------|
| LMS REST API | 8000 | Python `backend/run.py` — watch `[lms.rest]` logs |
| LMS Frontend | 3000 | `npm run dev` — Next.js + browser |

**Health check:** `http://localhost:8000/health` → `{"api":"rest","rest_port":8000,...}`

If the backend is not running, the frontend proxy fails with `ECONNREFUSED` and API calls show 500/connection errors.

---

## 4. How the frontend talks to the backend

### 4.1 API base URL

`frontend/lib/backend-health.ts` → `getApiBaseUrl()`:

- **Development:** browser uses `/api/v1` (same origin, proxied by Next.js).
- **Production:** uses `NEXT_PUBLIC_API_URL` or `BACKEND_URL`.

### 4.2 HTTP client stack

```
Page / Hook
    → lib/data-api.ts      (domain functions: getCourses, createCourseWithContent, …)
    → lib/api-client.ts    (apiFetch: Authorization header, errors, redirects)
    → GET/POST /api/v1/...
```

- **Token storage:** `localStorage` key `token` (`lib/auth-session.ts`).
- **User cache:** `localStorage` key `lms:user`.
- **401 handling:** protected admin calls use `skipAuthRedirect: false` → redirect to `/auth/login`.

### 4.3 Auth state

`frontend/lib/auth-context.tsx` (`AuthProvider`):

1. On load, calls `GET /api/v1/auth/me` with stored Bearer token.
2. Sets `sessionValidated=true` only after `/me` succeeds.
3. `isAuthenticated = !!user && sessionValidated` (no stale-cache false positives).
4. Hooks use `useAuthReady()` to wait for a validated session before API calls.

### 4.4 Caching pattern (frontend)

Many hooks use **localStorage cache + background refresh + Supabase Realtime**:

| Hook | Cache module | Data source |
|------|--------------|-------------|
| `use-public-courses` | `courses-supabase.ts` | REST + Supabase realtime on `courses` |
| `use-student-enrollments` | `enrollments-supabase.ts` | REST + realtime on `enrollments` |
| `use-admin-courses` | `courses-supabase.ts` | REST |
| `use-admin-analytics` | `admin-analytics-cache.ts` | REST |
| `use-analytics-timeseries` | `analytics-cache.ts` | REST + poll every 30s |

---

## 5. Authentication flow

### 5.1 Sign up

```
/auth/signup
  → POST /api/v1/auth/register
  → auth_service.register_user()
  → Supabase Auth (create user) + app `users` row
```

### 5.2 Sign in

```
/auth/login
  → GET /api/v1/auth/login-methods?email=...
  → POST /api/v1/auth/login  { email, method, password, totp_code, phone_otp }
  → auth_service.login_user()
```

| Method | Token source |
|--------|----------------|
| Email + password | Supabase `session.access_token` |
| Email + password + TOTP | Same, after TOTP verify |
| Phone OTP | Backend-signed JWT via `create_supabase_access_token()` |

Frontend stores `access_token` → `localStorage.token`, then loads user from login response.

### 5.3 Token validation (every protected request)

```
Authorization: Bearer <token>
  → deps.get_current_user()
  → auth_service.get_user_from_token()
       1. Try supabase.auth.get_user(token)
       2. Fallback: decode JWT with SUPABASE_JWT_SECRET (aud=authenticated)
       3. Load User from PostgreSQL `users` table
```

### 5.4 Roles

- `users.role`: `"student"` | `"admin"`
- Admin routes call `_require_admin()` → 403 if not admin.
- Root `/` redirects: admin → `/admin`, student → `/dashboard`, guest → `/auth/login`.

### 5.5 Password reset

```
/auth/forgot-password → POST /api/v1/auth/forgot-password
/auth/reset-password  → POST /api/v1/auth/reset-password (Supabase tokens)
```

### 5.6 Settings

`/settings` → `PATCH /api/v1/auth/settings` (profile, MFA flags, login methods).

---

## 6. Data model (PostgreSQL / Supabase)

```
users
  └── courses (instructor_id)
        └── sections
              └── lessons (bunny video_asset_id, video_status, …)
        └── enrollments (student_id)
              └── progress (per lesson)

lesson_reactions, lesson_comments  (engagement)
payments                           (revenue analytics)
phone_otp_codes                    (OTP login)
```

**Video:** Bunny Stream only (`video_provider=bunny`). Legacy YouTube columns removed.

**Migrations:** `backend/app/db/migrate.py` runs on startup (`ensure_schema()`).

---

## 7. Page map & user journeys

### 7.1 Public / marketing

| Route | File | Flow |
|-------|------|------|
| `/` | `app/page.tsx` | Redirect by role (see §5.4) |
| `/courses` | `app/courses/page.tsx` | `GET /courses/public` — catalog |
| `/courses/[id]` | `app/courses/[id]/page.tsx` | `GET /courses/public/{id}` — detail, enroll CTA |

### 7.2 Student journey

```
Sign up / Login
  → /dashboard
       useStudentEnrollments → GET /student/my-enrollments

Browse /courses/[id]
  → POST /student/enroll { course_id }

/dashboard/course/[courseId]
  → GET /student/courses/{id}        (curriculum, no raw video URLs)
  → GET /student/{enrollment}/progress
  → VideoPlayer:
       GET /student/courses/{id}/lessons/{lessonId}/embed  → Bunny HLS player_url
       POST .../watch  (heartbeat → analytics storage)
       POST .../react, .../comments  (engagement)
  → POST /student/{enrollment}/progress/{lessonId}/complete
```

### 7.3 Admin journey

```
/admin
  → useAdminAnalytics → GET /admin/analytics
  → useAdminCourses   → GET /courses/admin

/admin/create-course
  → CourseVideoEditor: Bunny TUS upload (see §8)
  → localStorage draft (create-course-draft.ts)
  → POST /courses/admin/with-content  (course + lessons in one call)
  → optional POST /courses/admin/{id}/thumbnail

/admin/courses
  → list instructor courses

/admin/courses/[courseId]
  → GET /courses/admin/{id}
  → edit metadata, sync content, publish/unpublish
  → PUT /courses/admin/{id}/content
  → PATCH /courses/admin/{id}/publish | unpublish

/admin/courses/[courseId]/view
  → student-like preview for admin

/admin/analytics
  → timeseries charts (overall / course / lesson)
  → GET /admin/analytics/timeseries
  → GET /admin/analytics/courses/{id}/timeseries
  → GET /admin/analytics/videos
```

---

## 8. Video pipeline (Bunny Stream)

Admin upload flow (`components/course-video-editor.tsx`):

```
1. POST /courses/admin/videos/upload-session { filename }
     → bunny_stream_service.create_direct_upload()
     → returns asset_id, upload_url, signature, library_id, expiration

2. Browser TUS upload → Bunny CDN (uploadToBunnyTus in data-api.ts)
     → direct to Bunny, not through your server

3. Poll GET /courses/admin/videos/{asset_id}/status
     → bunny_stream_service.get_asset_details()
     → status: preparing → uploading → processing → ready

4. On create/save course:
     lesson.video_asset_id = asset_id
     lesson.video_status = "ready"

5. Bunny webhook (optional):
     POST /courses/admin/videos/webhook
     → updates lesson video_status in DB

Student playback:
     GET /student/.../embed → video_service.get_lesson_embed_url()
     → signed/protected HLS URL from Bunny CDN
```

---

## 9. Analytics pipeline

### 9.1 Watch heartbeats (student)

```
POST /student/courses/{courseId}/lessons/{lessonId}/watch
  { position_seconds }
  → lesson_analytics_service.record_watch_heartbeat()
  → analytics_storage_service → Supabase Storage bucket `analytics`
     JSON per lesson: buckets, skip_forward, skip_backward, drop_offs, daily
```

### 9.2 Admin dashboards

```
GET /admin/analytics
  → analytics_cache.get_admin_analytics_cached()  (Redis TTL)

GET /admin/analytics/timeseries?period=monthly|weekly|…
GET /admin/analytics/courses/{id}/timeseries
GET /admin/analytics/courses/{id}/lessons/{id}/timeseries
  → admin_timeseries_service (reads storage + DB)
  → cached in Redis

GET /admin/analytics/videos
  → per-video lifetime stats

GET /courses/admin/{courseId}/lessons/{lessonId}/analytics
  → lesson-level panel (retention, reactions, comments)
```

Frontend polls every **30s** and subscribes to Supabase Realtime on `enrollments`, `progress`, `lesson_reactions`, etc.

---

## 10. REST API reference (summary)

Base: `/api/v1`

### Auth — `endpoints/auth.py`

| Method | Path | Auth |
|--------|------|------|
| POST | `/auth/register` | Public |
| GET | `/auth/login-methods` | Public |
| POST | `/auth/login` | Public |
| POST | `/auth/send-phone-otp` | Public |
| POST | `/auth/forgot-password` | Public |
| POST | `/auth/reset-password` | Public |
| GET | `/auth/totp/setup` | Public |
| GET | `/auth/me` | Bearer |
| PATCH | `/auth/settings` | Bearer |

### Courses — `endpoints/courses.py`

| Method | Path | Auth |
|--------|------|------|
| GET | `/courses/public` | Public |
| GET | `/courses/public/{id}` | Public |
| GET | `/courses/admin` | Admin |
| POST | `/courses/admin` | Admin |
| POST | `/courses/admin/with-content` | Admin |
| GET/PATCH/DELETE | `/courses/admin/{id}` | Admin |
| PUT | `/courses/admin/{id}/content` | Admin |
| PATCH | `/courses/admin/{id}/publish` | Admin |
| PATCH | `/courses/admin/{id}/unpublish` | Admin |
| POST | `/courses/admin/{id}/thumbnail` | Admin |
| POST | `/courses/admin/videos/upload-session` | Admin |
| GET | `/courses/admin/videos/{asset_id}/status` | Admin |
| POST | `/courses/admin/videos/webhook` | Bunny signature |
| GET | `/courses/admin/{id}/lessons/{id}/analytics` | Admin |

### Student — `endpoints/enrollments.py` (prefix `/student`)

| Method | Path | Auth |
|--------|------|------|
| GET | `/student/my-enrollments` | Bearer |
| POST | `/student/enroll` | Bearer |
| GET | `/student/courses/{id}` | Bearer |
| GET | `/student/courses/{id}/lessons/{id}/embed` | Bearer |
| GET | `/student/{enrollment_id}/progress` | Bearer |
| POST | `/student/{enrollment_id}/progress/{id}/complete` | Bearer |
| POST | `/student/courses/.../watch` | Bearer |
| POST | `/student/courses/.../react` | Bearer |
| POST | `/student/courses/.../comments` | Bearer |

### Admin analytics — `endpoints/admin.py`

| Method | Path | Auth |
|--------|------|------|
| GET | `/admin/analytics` | Admin |
| GET | `/admin/analytics/timeseries` | Admin |
| GET | `/admin/analytics/videos` | Admin |
| GET | `/admin/analytics/courses/{id}/timeseries` | Admin |
| GET | `/admin/analytics/courses/{id}/lessons/{id}/timeseries` | Admin |

### Other

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/health` | Redis, rate limit status |

---

## 11. Backend internals

### 11.1 Request pipeline

```
HTTP request
  → RequestLoggingMiddleware   ([lms.rest] logs)
  → RateLimitMiddleware        (Redis, per-path limits)
  → CORSMiddleware
  → Router → endpoint
  → Depends(get_current_active_user)  (if protected)
  → service layer
  → SQLAlchemy → PostgreSQL
```

### 11.2 Services

| Service | Responsibility |
|---------|----------------|
| `auth_service.py` | Register, login, token validation, settings |
| `course_service.py` | CRUD, content sync, publish, thumbnails |
| `enrollment_service.py` | Enroll, progress, completion |
| `video_service.py` | Public/enrolled course views, embed URLs |
| `bunny_stream_service.py` | Upload session, asset status, webhooks |
| `storage_service.py` | Thumbnail upload to Supabase Storage |
| `lesson_analytics_service.py` | Reactions, comments, watch heartbeats |
| `analytics_storage_service.py` | JSON watch data in Storage |
| `analytics_cache.py` | Redis-cached admin summaries |
| `admin_timeseries_service.py` | Time-series aggregation |
| `mfa_service.py` | TOTP generate/verify |
| `rate_limit_service.py` | Redis sliding window limits |

### 11.3 External services

| Service | Config (backend/.env) | Used for |
|---------|----------------------|----------|
| Supabase PostgreSQL | `DATABASE_URL` | Primary DB |
| Supabase Auth | `SUPABASE_*` | Login, JWT |
| Supabase Storage | service key | Thumbnails, analytics JSON |
| Bunny Stream | `BUNNY_STREAM_*` | Video upload/playback |
| Redis | `REDIS_URL` | Cache + rate limits |
| Twilio | `TWILIO_*` | Phone OTP (optional) |

---

## 12. Next.js API routes (legacy / auxiliary)

| Route | Purpose |
|-------|---------|
| `app/api/auth/sync-profile/route.ts` | Upsert `users` row from Supabase session (legacy path) |
| `app/api/student/enrollments/route.ts` | Server-side enrollment helper |

**Primary data path is FastAPI**, not these routes.

---

## 13. Key frontend files (quick index)

| File | Purpose |
|------|---------|
| `lib/api-client.ts` | Low-level HTTP, errors, login/register |
| `lib/data-api.ts` | All domain API functions |
| `lib/auth-context.tsx` | Global auth state |
| `lib/auth-session.ts` | Token localStorage helpers |
| `lib/backend-health.ts` | API URL + health check |
| `lib/create-course-draft.ts` | Create-course localStorage draft |
| `components/course-video-editor.tsx` | Bunny upload UI |
| `components/video-player.tsx` | HLS playback + watch heartbeats |
| `components/analytics-timeseries-section.tsx` | Admin charts |
| `hooks/use-auth-ready.ts` | Gate API hooks on validated session |

---

## 14. Sequence diagrams

### 14.1 Login → student watches a lesson

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Next.js :3000
  participant A as FastAPI :8000
  participant S as Supabase Auth
  participant Y as Bunny CDN

  B->>N: POST /api/v1/auth/login
  N->>A: proxy
  A->>S: sign_in_with_password
  S-->>A: access_token
  A-->>B: token + user
  B->>B: localStorage.token

  B->>N: GET /api/v1/student/courses/{id}/lessons/{lid}/embed
  N->>A: Bearer token
  A->>A: verify enrollment + lesson
  A-->>B: player_url (HLS)

  B->>Y: stream video
  B->>N: POST .../watch { position_seconds }
  N->>A: heartbeat
  A->>A: analytics_storage (Supabase Storage)
```

### 14.2 Admin creates a course with video

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Next.js
  participant A as FastAPI
  participant Y as Bunny Stream

  B->>N: POST /api/v1/courses/admin/videos/upload-session
  N->>A: proxy
  A->>Y: create video + TUS credentials
  A-->>B: asset_id, upload_url, signature

  B->>Y: TUS upload (direct)
  loop until ready
    B->>N: GET .../videos/{asset_id}/status
    N->>A: proxy
    A->>Y: get asset details
  end

  B->>N: POST /api/v1/courses/admin/with-content
  N->>A: course + lessons JSON
  A->>A: course_service.create_course_with_content
  A-->>B: 201 CourseResponse
```

---

## 15. Troubleshooting (common)

| Symptom | Likely cause |
|---------|----------------|
| `ECONNREFUSED 127.0.0.1:8000` | Backend not running — use `.\run.ps1` |
| 500 on create-course | Stale Python on :8000 — `.\run.ps1 -KillExisting` |
| 401 on analytics | Expired token — sign out and sign in again |
| Video upload stuck | Bunny env vars missing in `backend/.env` |
| Empty analytics | No watch heartbeats yet; Storage bucket `analytics` |

---

## 16. Related docs

- `docs/GETTING_STARTED.md` — setup
- `docs/ROUTES_REFERENCE.md` — route list
- `docs/SUPABASE_SETUP.md` — database
- `PROJECT_STRUCTURE.md` — folder layout
