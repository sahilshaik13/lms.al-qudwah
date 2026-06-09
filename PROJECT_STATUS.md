# lms.al-qudwah — Optimization Status

_Last updated: 2026-06-09_

This document tracks the LMS optimization work: what is **done & verified**, what is
**in progress**, and what is **left** (the remaining roadmap). It is the single source of
truth for handoff.

---

## How the app runs in this environment
- **Backend** (FastAPI) is served by supervisor as `server:app` on **:8001** (shim
  `backend/server.py` re-exports `app.main:app`). All routes are under `/api/v1/*`.
  Connected to the **live** Supabase Postgres, Redis, and Bunny Stream.
- **Frontend** (Next.js dev / Turbopack) on **:3000** (`yarn start` → `next dev`).
- Browser calls same-origin `/api/v1/*`; the Emergent ingress routes `/api` → backend :8001.
- External URL: `https://770a1a9f-bfc0-48d6-bff2-f0afe500d7df.preview.emergentagent.com`
- Re-seed test accounts: `cd /app/backend && /root/.venv/bin/python scripts/setup_test_accounts.py`
- Create the owner admin: `/root/.venv/bin/python /tmp/mkadmin.py` (already run).

## Accounts
| Role | Email | Password |
|------|-------|----------|
| Owner Admin | `sk.mohammadsahil786@gmail.com` | `Admin@123456!` |
| Demo Admin (owns seeded course) | `admin@lmsdemo.com` | `Admin12345!` |
| Demo Student (enrolled) | `student@lmsdemo.com` | `Student12345!` |

---

## ✅ DONE & VERIFIED

### Batch 1 — Performance + Watch/Resume (backend 7/7 tests passed)
- **DB performance indexes** (enrollments, progress, lessons, sections, courses, reactions, comments).
- **DB-backed video resume**: watch heartbeats persist to `lesson_watch_sessions`
  (`last_position_seconds`); endpoint `GET /student/courses/{cid}/lessons/{lid}/resume-position`;
  player seeks to last position on load.
- **Auto-advance** to the next lesson with a 5s countdown overlay + auto-complete.
- **Continue where you left off**: `enrollments.last_lesson_id` / `last_watched_at`; the
  course player opens the last-watched lesson.
- **Free preview lessons**: public `is_preview` flag; no-auth endpoint
  `GET /courses/public/{cid}/lessons/{lid}/preview-embed`.

### Task 1 — Dashboard progress + Resume / Public preview (verified)
- Dashboard course cards show **real progress %** (recomputed on lesson completion;
  `progress_percentage` in `EnrollmentResponse`), a **Resume / Start Learning / Review** button,
  and a **Completed** badge at 100%.
- `mark_lesson_complete` recomputes progress and flips status → `completed` when all lessons done.
- Public course page shows a **Preview** button on preview lessons that opens a dialog player
  (uses the public no-auth preview-embed endpoint).

### Task 2 — SECURITY: httpOnly cookies + token refresh (backend 10/10 tests passed; browser-verified)
- **httpOnly cookies**: login sets `access_token` (Path=/) and `refresh_token`
  (Path=/api/v1/auth) as **httpOnly, Secure, SameSite=Lax** cookies. Verified via CDP that
  `document.cookie` cannot read them.
- **`POST /auth/refresh`**: exchanges the refresh cookie for a fresh access token (Supabase
  `refresh_session`) and rotates both cookies. `apiFetch` auto-refreshes on a 401 and retries
  once → **no more mid-session logouts**.
- **`POST /auth/logout`**: clears both cookies (Max-Age=0). `signOut` calls it.
- **Cookie-first backend auth**: `get_current_user` reads the httpOnly cookie first, then an
  `Authorization: Bearer` header (kept for API clients/backward-compat).
- **Frontend is now fully cookie-driven — the JWT is NO LONGER stored in localStorage**
  (removes the XSS token-theft vector). `getStoredToken()` returns a non-sensitive session
  *sentinel*; `apiFetch` sends only `credentials:'include'`. The Supabase **browser client is
  disabled** (no JS token), so all dashboards/catalog/analytics load via the cookie-authenticated
  backend API; Supabase realtime is gracefully turned off (data still loads on mount/refresh).
- Browser-log verified: `login → /auth/me → /student/my-enrollments → /auth/refresh` all 200; the
  dashboard hydrates and loads data with cookie-only auth.

### Hardening / housekeeping
- No literal auth "bypass"/mock/dev-login backdoor exists in the codebase (audited).
- Added `data-testid`s: login form, course player lessons, `sign-out-button`, dashboard cards,
  preview buttons, auto-advance overlay.
- Login form `noValidate` to remove the native-validation E2E race.

---

## ⏳ KNOWN TRADEOFFS / NOTES
- **Realtime disabled**: removing the client-side Supabase token disabled Supabase Postgres
  *realtime* (live auto-refresh) on dashboards/catalog/analytics. Data still loads on
  mount and on manual refresh. If live updates are needed, add **SSE** (already on the roadmap,
  P4 #24) from the backend instead of client-side Supabase.
- `/auth/login` still returns `access_token` in the JSON body (now **unused** by the client and
  not persisted). It can be removed from the body entirely in a follow-up for belt-and-suspenders.
- `COOKIE_SECURE=true` (HTTPS). For pure-localhost http dev, set `COOKIE_SECURE=false` in
  `backend/.env`.

---

## ❌ LEFT TO DO (remaining roadmap, prioritized)

### P1 — Learning features (highest learning value) — **NOT STARTED**
- **Quizzes / assessments** (#9): tables `quizzes`, `quiz_questions`, `quiz_options`,
  `quiz_attempts`; admin quiz builder UI; student quiz-taking UI; auto-grading; gate lesson/course
  completion on passing.
- **Certificates** (#10): `certificates` table; auto-issue a certificate (PDF) on 100% course
  completion (and/or passing the final quiz); student certificate view + shareable/downloadable link.
- Course **full-text search** (#11), **chapters** (#7), **captions/subtitles** (#8),
  lesson **resources/downloads** (#13).

### P0 — Security remainder
- **Bunny signed playback URLs** with short expiry (#4): currently embeds use the CDN HLS URL;
  enable token-authenticated playback + short TTL.
- Optionally drop `access_token` from the login response body; add `supabase.auth.sign_out` on logout
  for server-side session revocation.

### P2 — Engagement
- Timestamped lesson **notes** (#14), course **reviews & ratings** (#16),
  **streaks/gamification** (#17), **drip content** (#18), bookmarks.

### P3 — Admin / instructor ops
- Server-side course **drafts** (#19), **drag-drop reorder** (#20),
  per-course **student management** (#21), **announcements** (#22), **coupons** (#23).

### P4 — Architecture / perf
- **SSE** analytics + live updates to replace removed Supabase realtime (#24),
- Replace remaining **JSON-in-Storage** watch analytics with full DB/`watch_events` queries,
- **Background jobs** (#26), **email** notifications (Resend/SendGrid, #27), **Sentry** (#28),
  Bunny **DRM** (#29), auto **thumbnail** from frame (#30), webhook background processing (#31),
  quality **tiers** (#32).

---

## Recommended next step
Start **Quizzes + Certificates** (P1 #9 + #10) — the biggest learning-value gap. Suggested order:
1. Backend: models + migrations + CRUD (admin) + take/submit/grade (student) endpoints.
2. Auto-issue certificate on course completion (reuse the `progress_percentage == 100` signal that
   already flips enrollment status to `completed`).
3. Frontend: quiz builder (admin), quiz player (student), certificate page with PDF download.

## Test artifacts
- `/app/backend/tests/test_batch1_optimizations.py` (7 passed)
- `/app/backend/tests/test_cookie_auth_and_progress.py` (10 passed)
- `/app/test_reports/iteration_1.json`, `/app/test_reports/iteration_2.json`
