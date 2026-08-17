# lms.al-qudwah — Optimization PRD

## Original problem statement
Optimize an existing LMS (Next.js 16 frontend + FastAPI backend + Supabase Postgres + Redis + Bunny Stream video + Twilio). User supplied env keys and two docs (APP_FLOW_WORLD_CLASS.md, LMS_OPTIMIZATION_ROADMAP.md — 32 items across P0–P4). Directive: "work through phases in order, as far as we can get"; both backend & frontend; use the live env values; no new third-party integrations yet.

## Architecture (as adapted to Emergent env)
- Backend: FastAPI. Supervisor runs `server:app` on :8001 (shim `backend/server.py` re-exports `app.main:app`). All routes under `/api/v1/*`; `/health` for status. Connects to live Supabase Postgres (pooler), Redis (cache + rate limit), Bunny Stream.
- Frontend: Next.js dev. Supervisor runs `yarn start` → mapped to `next dev -p 3000`. Browser calls same-origin `/api/v1/*`; Emergent ingress routes `/api` → backend :8001 (Next rewrite to :8001 is fallback).
- Auth: Supabase Auth (email/password + TOTP + phone OTP). JWT (Supabase access token) currently stored in localStorage. Email-first two-step login.
- Env files created: `backend/.env`, `frontend/.env.local`. `requirements.txt` typing-extensions bumped to >=4.14.0.

## User personas
- Student: enroll, watch lessons (HLS via Bunny), track progress, react/comment.
- Admin/Instructor: create courses, upload videos (Bunny TUS), view analytics.

## Implemented — Batch 1 (Performance + Watch/Resume) — 2026-06-09
- **DB performance indexes** (P4 #25): enrollments(student_id|course_id), progress(enrollment_id|lesson_id), lessons(section_id,order_index), sections(course_id,order_index), courses(status,created_at), lesson_reactions(lesson_id), lesson_comments(lesson_id,created_at). Applied via `migrate.py`.
- **DB-backed video resume** (P0 #3 + P1 #5): watch heartbeats now persist to `lesson_watch_sessions` (last_position_seconds, total_watch_seconds). New endpoint `GET /api/v1/student/courses/{cid}/lessons/{lid}/resume-position`. Player seeks to last position on load. (JSON-in-Storage analytics kept for now; DB is source of truth for resume.)
- **Auto-advance to next lesson** (P1 #6): player shows 5s countdown overlay on video end → marks complete + advances. "Play now" / "Stay on this lesson" controls. testids: auto-advance-overlay / -play-now / -cancel.
- **Continue where you left off** (P2 #15): enrollments table gained `last_lesson_id`, `last_watched_at`; updated on heartbeat; exposed in `EnrollmentResponse`; course player opens the last-watched lesson.
- **Free preview lessons** (P1 #12): `is_preview` exposed on public lesson payloads; public `GET /api/v1/courses/public/{cid}/lessons/{lid}/preview-embed` (no auth) returns embed only for preview lessons (404 otherwise).
- **Testability**: data-testid on login form (login-email-input, login-continue-button, login-password-input, login-submit-button) and course player (lesson-item-{id}, mark-complete-button).

### Verification
- Backend: testing agent 7/7 passed (pytest at `/app/backend/tests/test_batch1_optimizations.py`). Resume 0→42 after heartbeat; last_lesson_id/last_watched_at populate; is_preview present; preview-embed 404 for non-preview.
- Frontend: UI email-first login → dashboard verified via backend access logs (login 200, my-enrollments 200). Compiles clean. (HMR websocket 502 in dev is cosmetic only.)

## Prioritized backlog (remaining roadmap)
### P0 (pre-launch security)
- JWT → httpOnly cookies (#1) — REQUIRES integration_expert before coding (auth change).
- Token refresh / 401-retry interceptor (#2) — REQUIRES integration_expert.
- Bunny signed playback URLs with short expiry (#4) — currently embed uses CDN HLS URL; verify/enable token auth.
- Harden Bunny webhook (signature already implemented) + background processing (#31).

### P1 (feature-complete)
- Bunny chapters (#7), captions/subtitles (#8), quizzes/assessments (#9), certificates (#10), course search (full-text #11), lesson resources/downloads (#13).

### P2 (engagement)
- Timestamp lesson notes (#14), course reviews & ratings (#16), streaks/gamification (#17), drip content (#18), bookmarks.

### P3 (admin/instructor ops)
- Server-side course drafts (#19), drag-drop reorder (#20), per-course student management (#21), announcements (#22), coupons (#23).

### P4 (architecture/perf)
- SSE analytics instead of polling (#24), background jobs (#26), email notifications (#27 — needs Resend/SendGrid), Sentry (#28), Bunny DRM (#29), auto thumbnail from frame (#30), quality tiers (#32). Replace remaining JSON-in-Storage analytics with `watch_events`/DB queries fully.

## Next tasks
1. Frontend: surface "Continue where you left off" on the dashboard cards (resume button + last_watched timestamp) and show preview lessons on public course detail page.
2. P0 security: call integration_expert for httpOnly-cookie auth + refresh, then migrate.
3. Then P1 quizzes + certificates (largest learning-value features).

## Test credentials
See `/app/memory/test_credentials.md`.
