"""
Backend tests for Iteration 2:
- Cookie auth: login sets httpOnly access_token + refresh_token cookies
- /auth/me works with cookie only (no Authorization header)
- /auth/refresh returns new access token; protected endpoint works after
- /auth/logout returns 200 and emits Set-Cookie deletions (Max-Age=0)
- Public preview-embed: 200 for is_preview lesson, 404 for non-preview
- Progress recompute: mark_lesson_complete updates progress + status
"""
import os
import re
import pytest
import requests

BASE_URL = os.environ.get(
    "REACT_APP_BACKEND_URL",
    "https://770a1a9f-bfc0-48d6-bff2-f0afe500d7df.preview.emergentagent.com",
).rstrip("/")
API = f"{BASE_URL}/api/v1"

COURSE_ID = "8f301964-1493-4c24-9441-295018d291fa"
PREVIEW_LESSON_ID = "3d232b78-9748-4357-8fce-6d8d0da5a017"

STUDENT_EMAIL = "student@lmsdemo.com"
STUDENT_PASSWORD = "Student12345!"


def _login_session(email=STUDENT_EMAIL, password=STUDENT_PASSWORD):
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    r = s.post(
        f"{API}/auth/login",
        json={"email": email, "password": password, "method": "email_password"},
    )
    assert r.status_code == 200, f"Login failed: {r.status_code} {r.text}"
    return s, r


# ---------- Cookie auth ----------
class TestCookieAuth:
    def test_login_sets_httpOnly_cookies(self):
        s, r = _login_session()
        # Set-Cookie header should contain access_token and refresh_token marked HttpOnly
        set_cookies = r.headers.get("set-cookie", "")
        # requests folds multiple Set-Cookies into one string with raw multi headers via .raw
        raw_headers = r.raw.headers.getlist("Set-Cookie") if hasattr(r.raw.headers, "getlist") else [set_cookies]
        joined = "\n".join(raw_headers)
        assert "access_token=" in joined, f"access_token not set: {joined}"
        assert "refresh_token=" in joined, f"refresh_token not set: {joined}"
        # HttpOnly for each
        access_line = next((h for h in raw_headers if h.lower().startswith("access_token=")), "")
        refresh_line = next((h for h in raw_headers if h.lower().startswith("refresh_token=")), "")
        assert "httponly" in access_line.lower(), f"access_token missing HttpOnly: {access_line}"
        assert "httponly" in refresh_line.lower(), f"refresh_token missing HttpOnly: {refresh_line}"
        # refresh_token must be scoped to /api/v1/auth
        assert "path=/api/v1/auth" in refresh_line.lower(), f"refresh_token path wrong: {refresh_line}"
        # access_token scoped to /
        assert re.search(r"path=/(?:;|$)", access_line.lower()), f"access_token path wrong: {access_line}"
        # Session also has the cookies populated
        assert s.cookies.get("access_token"), "access_token not in session cookies"
        assert s.cookies.get("refresh_token"), "refresh_token not in session cookies"

    def test_auth_me_with_cookie_only(self):
        s, _ = _login_session()
        # Strip any Authorization header; rely on cookie only
        bare = requests.Session()
        bare.cookies.update(s.cookies)
        r = bare.get(f"{API}/auth/me")
        assert r.status_code == 200, f"/auth/me failed with cookie: {r.status_code} {r.text}"
        body = r.json()
        assert body.get("email") == STUDENT_EMAIL

    def test_protected_endpoint_with_cookie_only(self):
        s, _ = _login_session()
        bare = requests.Session()
        bare.cookies.update(s.cookies)
        r = bare.get(f"{API}/student/my-enrollments")
        assert r.status_code == 200, f"my-enrollments cookie-only failed: {r.status_code} {r.text}"
        assert isinstance(r.json(), list)


# ---------- Refresh ----------
class TestAuthRefresh:
    def test_refresh_returns_new_access_token(self):
        s, _ = _login_session()
        old_access = s.cookies.get("access_token")
        assert old_access
        # Call refresh — only refresh_token cookie needed (it's scoped to /api/v1/auth)
        r = s.post(f"{API}/auth/refresh")
        assert r.status_code == 200, f"refresh failed: {r.status_code} {r.text}"
        body = r.json()
        assert "access_token" in body, f"no access_token in body: {body}"
        assert isinstance(body["access_token"], str) and len(body["access_token"]) > 10
        new_access = s.cookies.get("access_token")
        assert new_access, "access_token cookie not refreshed"

    def test_protected_works_after_refresh(self):
        s, _ = _login_session()
        r1 = s.post(f"{API}/auth/refresh")
        assert r1.status_code == 200
        # cookie-only call works after refresh
        bare = requests.Session()
        bare.cookies.update(s.cookies)
        r2 = bare.get(f"{API}/auth/me")
        assert r2.status_code == 200, f"protected after refresh failed: {r2.status_code} {r2.text}"

    def test_refresh_without_cookie_fails(self):
        empty = requests.Session()
        r = empty.post(f"{API}/auth/refresh")
        assert r.status_code in (401, 403), f"Expected 401/403, got {r.status_code} {r.text}"


# ---------- Logout ----------
class TestAuthLogout:
    def test_logout_emits_cookie_deletions(self):
        s, _ = _login_session()
        r = s.post(f"{API}/auth/logout")
        assert r.status_code == 200, f"logout failed: {r.status_code} {r.text}"
        raw_headers = r.raw.headers.getlist("Set-Cookie") if hasattr(r.raw.headers, "getlist") else [r.headers.get("set-cookie", "")]
        joined = "\n".join(raw_headers).lower()
        # Both cookies must be cleared with Max-Age=0
        access_clear = next((h for h in raw_headers if h.lower().startswith("access_token=")), "")
        refresh_clear = next((h for h in raw_headers if h.lower().startswith("refresh_token=")), "")
        assert access_clear, f"access_token cookie not cleared: {joined}"
        assert refresh_clear, f"refresh_token cookie not cleared: {joined}"
        assert "max-age=0" in access_clear.lower(), f"access_token Max-Age=0 missing: {access_clear}"
        assert "path=/" in access_clear.lower() and "path=/api/v1/auth" not in access_clear.lower(), f"access path: {access_clear}"
        assert "max-age=0" in refresh_clear.lower(), f"refresh_token Max-Age=0 missing: {refresh_clear}"
        assert "path=/api/v1/auth" in refresh_clear.lower(), f"refresh_token Path=/api/v1/auth missing: {refresh_clear}"


# ---------- Preview-embed ----------
class TestPreviewEmbed:
    def test_preview_embed_for_preview_lesson(self):
        # No auth required
        r = requests.get(
            f"{API}/courses/public/{COURSE_ID}/lessons/{PREVIEW_LESSON_ID}/preview-embed"
        )
        # The seeded lesson is expected to be is_preview=true per the request
        assert r.status_code == 200, f"Expected 200 for preview lesson, got {r.status_code} {r.text}"
        body = r.json()
        assert "player_url" in body and isinstance(body["player_url"], str) and body["player_url"], f"no player_url: {body}"

    def test_preview_embed_404_for_non_preview(self):
        # Pick a non-preview lesson from public course payload
        cr = requests.get(f"{API}/courses/public/{COURSE_ID}")
        assert cr.status_code == 200
        data = cr.json()
        lessons = []
        for s in (data.get("sections") or data.get("modules") or []):
            lessons.extend(s.get("lessons", []))
        lessons = lessons or data.get("lessons", [])
        non_preview = [l for l in lessons if not l.get("is_preview")]
        if not non_preview:
            pytest.skip("No non-preview lesson available in seeded course")
        bad_id = non_preview[0]["id"]
        r = requests.get(
            f"{API}/courses/public/{COURSE_ID}/lessons/{bad_id}/preview-embed"
        )
        assert r.status_code == 404, f"Expected 404 for non-preview, got {r.status_code} {r.text}"


# ---------- Progress recompute ----------
class TestProgressRecompute:
    def test_mark_lesson_complete_updates_progress(self):
        s, _ = _login_session()
        # Find this student's enrollment for the seeded course
        r = s.get(f"{API}/student/my-enrollments")
        assert r.status_code == 200, r.text
        enrolls = r.json()
        match = [e for e in enrolls if str(e.get("course_id")) == COURSE_ID]
        assert match, f"enrollment not found: {enrolls}"
        enrollment = match[0]
        enrollment_id = enrollment["id"]
        initial_progress = enrollment.get("progress_percentage")

        # Mark the preview lesson complete (idempotent)
        r2 = s.post(
            f"{API}/student/{enrollment_id}/progress/{PREVIEW_LESSON_ID}/complete"
        )
        assert r2.status_code in (200, 201, 204), f"complete failed: {r2.status_code} {r2.text}"

        # Re-fetch
        r3 = s.get(f"{API}/student/my-enrollments")
        assert r3.status_code == 200
        e3 = [e for e in r3.json() if str(e.get("course_id")) == COURSE_ID][0]
        new_progress = e3.get("progress_percentage")
        assert new_progress is not None, f"progress_percentage missing on enrollment: {e3}"
        # progress must be >= initial and > 0
        assert float(new_progress) > 0, f"progress not > 0 after completing a lesson: {new_progress}"
        if initial_progress is not None:
            assert float(new_progress) >= float(initial_progress) - 0.001, (
                f"progress regressed: {initial_progress} -> {new_progress}"
            )

    def test_completing_all_lessons_sets_status_completed(self):
        s, _ = _login_session()
        # Fetch the course lessons
        cr = requests.get(f"{API}/courses/public/{COURSE_ID}")
        assert cr.status_code == 200
        data = cr.json()
        lessons = []
        for sec in (data.get("sections") or data.get("modules") or []):
            lessons.extend(sec.get("lessons", []))
        lessons = lessons or data.get("lessons", [])
        assert lessons, "no lessons in seeded course"

        r = s.get(f"{API}/student/my-enrollments")
        assert r.status_code == 200
        enr = [e for e in r.json() if str(e.get("course_id")) == COURSE_ID][0]
        enrollment_id = enr["id"]

        # Complete every lesson (idempotent)
        for l in lessons:
            rc = s.post(
                f"{API}/student/{enrollment_id}/progress/{l['id']}/complete"
            )
            assert rc.status_code in (200, 201, 204), f"complete {l['id']} failed: {rc.status_code} {rc.text}"

        r3 = s.get(f"{API}/student/my-enrollments")
        assert r3.status_code == 200
        e3 = [e for e in r3.json() if str(e.get("course_id")) == COURSE_ID][0]
        assert float(e3.get("progress_percentage", 0)) == 100.0, f"expected 100, got {e3.get('progress_percentage')}"
        # status should be 'completed'
        assert str(e3.get("status", "")).lower() == "completed", f"expected status=completed got: {e3.get('status')}"
