"""
Backend tests for Batch 1 LMS optimizations:
- resume-position GET/POST flow
- last_lesson_id / last_watched_at on my-enrollments
- is_preview field on public course lessons
- preview-embed endpoint (404 for non-preview lessons)
"""
import os
import pytest
import requests

BASE_URL = os.environ.get("TEST_API_BASE_URL", "http://localhost:8000").rstrip("/")
API = f"{BASE_URL}/api/v1"

COURSE_ID = "8f301964-1493-4c24-9441-295018d291fa"
LESSON_ID = "3d232b78-9748-4357-8fce-6d8d0da5a017"

STUDENT_EMAIL = "student@lmsdemo.com"
STUDENT_PASSWORD = "Student12345!"
ADMIN_EMAIL = "admin@lmsdemo.com"
ADMIN_PASSWORD = "Admin12345!"


@pytest.fixture(scope="session")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


def _login(session, email, password):
    r = session.post(
        f"{API}/auth/login",
        json={"email": email, "password": password, "method": "email_password"},
    )
    assert r.status_code == 200, f"Login failed {r.status_code}: {r.text}"
    data = r.json()
    assert "access_token" in data, f"No access_token: {data}"
    return data["access_token"]


@pytest.fixture(scope="session")
def student_token(session):
    return _login(session, STUDENT_EMAIL, STUDENT_PASSWORD)


@pytest.fixture(scope="session")
def admin_token(session):
    return _login(session, ADMIN_EMAIL, ADMIN_PASSWORD)


@pytest.fixture()
def student_client(session, student_token):
    s = requests.Session()
    s.headers.update({
        "Content-Type": "application/json",
        "Authorization": f"Bearer {student_token}",
    })
    return s


# ---------- Auth / health ----------
class TestHealth:
    def test_health(self, session):
        r = session.get(f"{BASE_URL}/health")
        assert r.status_code == 200

    def test_student_login(self, session):
        token = _login(session, STUDENT_EMAIL, STUDENT_PASSWORD)
        assert isinstance(token, str) and len(token) > 10

    def test_admin_login(self, session):
        token = _login(session, ADMIN_EMAIL, ADMIN_PASSWORD)
        assert isinstance(token, str) and len(token) > 10


# ---------- Public course / is_preview / preview-embed ----------
class TestPublicCourse:
    def test_public_course_lessons_have_is_preview(self, session):
        r = session.get(f"{API}/courses/public/{COURSE_ID}")
        assert r.status_code == 200, r.text
        data = r.json()
        # Collect lessons from modules or top-level lessons
        lessons = []
        if "sections" in data and data["sections"]:
            for s in data["sections"]:
                lessons.extend(s.get("lessons", []))
        elif "modules" in data and data["modules"]:
            for m in data["modules"]:
                lessons.extend(m.get("lessons", []))
        elif "lessons" in data:
            lessons = data["lessons"]
        assert lessons, f"No lessons in public course payload: keys={list(data.keys())}"
        for l in lessons:
            assert "is_preview" in l, f"Lesson missing is_preview: {l}"
            assert isinstance(l["is_preview"], bool)

    def test_preview_embed_returns_200_for_preview_lesson(self, session):
        # Seeded LESSON_ID is is_preview=true — public preview embed should succeed
        r = session.get(f"{API}/courses/public/{COURSE_ID}/lessons/{LESSON_ID}/preview-embed")
        assert r.status_code == 200, f"Expected 200, got {r.status_code}: {r.text}"
        body = r.json()
        assert "player_url" in body


# ---------- Resume position + heartbeat ----------
class TestResumeAndHeartbeat:
    def test_resume_then_heartbeat_then_resume(self, student_client):
        # Initial resume position (could be > 0 if previous tests ran; just verify shape)
        r1 = student_client.get(
            f"{API}/student/courses/{COURSE_ID}/lessons/{LESSON_ID}/resume-position"
        )
        assert r1.status_code == 200, r1.text
        body = r1.json()
        assert "position_seconds" in body
        assert isinstance(body["position_seconds"], (int, float))

        # POST heartbeat with position 42
        r2 = student_client.post(
            f"{API}/student/courses/{COURSE_ID}/lessons/{LESSON_ID}/watch",
            json={"position_seconds": 42},
        )
        assert r2.status_code in (200, 204), f"Heartbeat failed: {r2.status_code} {r2.text}"

        # Resume position should now be 42
        r3 = student_client.get(
            f"{API}/student/courses/{COURSE_ID}/lessons/{LESSON_ID}/resume-position"
        )
        assert r3.status_code == 200
        pos = r3.json()["position_seconds"]
        assert int(pos) == 42, f"Expected 42, got {pos}"


# ---------- my-enrollments shape ----------
class TestMyEnrollments:
    def test_my_enrollments_has_last_lesson_fields(self, student_client):
        # Trigger heartbeat first so last_lesson_id is populated
        student_client.post(
            f"{API}/student/courses/{COURSE_ID}/lessons/{LESSON_ID}/watch",
            json={"position_seconds": 15},
        )
        r = student_client.get(f"{API}/student/my-enrollments")
        assert r.status_code == 200, r.text
        enrollments = r.json()
        assert isinstance(enrollments, list) and len(enrollments) > 0

        # Find the seeded course enrollment
        match = [e for e in enrollments if str(e.get("course_id")) == COURSE_ID]
        assert match, f"Seeded course enrollment not found. Got: {enrollments}"
        e = match[0]
        assert "last_lesson_id" in e, f"missing last_lesson_id: {e}"
        assert "last_watched_at" in e, f"missing last_watched_at: {e}"
        # After heartbeat, these should be populated
        assert e["last_lesson_id"] is not None, "last_lesson_id should be populated after heartbeat"
        assert e["last_watched_at"] is not None, "last_watched_at should be populated after heartbeat"
        assert str(e["last_lesson_id"]) == LESSON_ID
