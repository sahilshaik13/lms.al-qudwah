# Test Credentials — lms.al-qudwah

Login is email-first: enter email → "Continue" → enter password → submit.

## Owner Admin (requested)
- Email: `sk.mohammadsahil786@gmail.com`
- Password: `Admin@123456!`
- Role: admin
- Create/reset: `cd /app/backend && /root/.venv/bin/python /tmp/mkadmin.py`

## Admin (owns the seeded "Test Bunny Stream" course)
- Email: `admin@lmsdemo.com`
- Password: `Admin12345!`
- Supabase/user id: 6cfb7f40-18a5-4308-9eae-944de461be11

## Student (enrolled in the seeded course)
- Email: `student@lmsdemo.com`
- Password: `Student12345!`
- Supabase/user id: d0c70d29-c9a9-467b-87ca-d1c5a5c71adb

## Seeded data
- Course: "Test Bunny Stream" — id `8f301964-1493-4c24-9441-295018d291fa` (published)
- Lesson (ready Bunny video): id `3d232b78-9748-4357-8fce-6d8d0da5a017`

## Environment notes
- Backend (FastAPI) served as `server:app` on :8001 (supervisor). Routes under `/api/v1/*`.
- Frontend (Next.js dev) on :3000 via `yarn start` → `next dev`.
- Browser calls same-origin `/api/v1/*`; Emergent ingress routes `/api` → backend :8001.
- External URL: https://770a1a9f-bfc0-48d6-bff2-f0afe500d7df.preview.emergentagent.com
- Re-seed test accounts: `cd /app/backend && /root/.venv/bin/python scripts/setup_test_accounts.py`
