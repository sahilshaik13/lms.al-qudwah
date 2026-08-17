"""Create/refresh known test accounts and enroll the student in the published course."""
from __future__ import annotations

import sys
from pathlib import Path
from uuid import UUID

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.supabase import get_supabase_admin
from app.db.base import SessionLocal
from app.models.user import User
from app.models.course import Course, CourseStatus
from app.models.enrollment import Enrollment, EnrollmentStatus

ADMIN_EMAIL = "admin@lmsdemo.com"
ADMIN_PASSWORD = "Admin12345!"
STUDENT_EMAIL = "student@lmsdemo.com"
STUDENT_PASSWORD = "Student12345!"
EXISTING_INSTRUCTOR_ID = "6cfb7f40-18a5-4308-9eae-944de461be11"


def upsert_auth_user(supabase, email, password):
    users = supabase.auth.admin.list_users(per_page=200)
    match = next((u for u in users if (u.email or "").lower() == email.lower()), None)
    if match:
        supabase.auth.admin.update_user_by_id(
            str(match.id), {"password": password, "email_confirm": True}
        )
        return str(match.id)
    created = supabase.auth.admin.create_user(
        {"email": email, "password": password, "email_confirm": True}
    )
    return str(created.user.id)


def main():
    supabase = get_supabase_admin()
    db = SessionLocal()
    try:
        # Reuse the existing instructor as the admin so it owns the seeded course.
        supabase.auth.admin.update_user_by_id(
            EXISTING_INSTRUCTOR_ID, {"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD, "email_confirm": True}
        )
        admin = db.query(User).filter(User.id == UUID(EXISTING_INSTRUCTOR_ID)).first()
        if admin:
            admin.email = ADMIN_EMAIL
            admin.role = "admin"
            admin.full_name = admin.full_name or "Test Admin"

        student_id = upsert_auth_user(supabase, STUDENT_EMAIL, STUDENT_PASSWORD)
        student = db.query(User).filter(User.id == UUID(student_id)).first()
        if not student:
            student = User(id=UUID(student_id), email=STUDENT_EMAIL, role="student", full_name="Test Student")
            db.add(student)
        else:
            student.role = "student"
        db.commit()

        course = (
            db.query(Course)
            .filter(Course.status == CourseStatus.PUBLISHED.value)
            .first()
        )
        if course:
            existing = (
                db.query(Enrollment)
                .filter(Enrollment.student_id == UUID(student_id), Enrollment.course_id == course.id)
                .first()
            )
            if not existing:
                db.add(Enrollment(student_id=UUID(student_id), course_id=course.id, status=EnrollmentStatus.ACTIVE.value))
                db.commit()
            print(f"Student enrolled in course: {course.title} ({course.id})")
        else:
            print("No published course found to enroll in.")

        print(f"ADMIN  : {ADMIN_EMAIL} / {ADMIN_PASSWORD}  (id={EXISTING_INSTRUCTOR_ID})")
        print(f"STUDENT: {STUDENT_EMAIL} / {STUDENT_PASSWORD}  (id={student_id})")
    finally:
        db.close()


if __name__ == "__main__":
    main()
