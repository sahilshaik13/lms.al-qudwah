from sqlalchemy.orm import Session
from sqlalchemy import func, or_
from typing import Dict, Any
from uuid import UUID
from app.models.course import Course
from app.models.enrollment import Enrollment
from app.models.payment import Payment


def get_admin_analytics(db: Session, instructor_id: UUID) -> Dict[str, Any]:
    # Get all courses by instructor
    courses = db.query(Course).filter(Course.instructor_id == instructor_id).all()
    course_ids = [c.id for c in courses]

    total_courses = len(courses)

    if not course_ids:
        total_revenue = (
            db.query(func.sum(Payment.amount))
            .filter(
                Payment.instructor_id == instructor_id,
                Payment.status == "completed",
            )
            .scalar()
            or 0.0
        )
        return {
            "total_courses": 0,
            "total_students": 0,
            "total_revenue": float(total_revenue),
        }

    # Get total students (unique enrollments across all courses)
    total_students = (
        db.query(func.count(Enrollment.id.distinct()))
        .filter(Enrollment.course_id.in_(course_ids))
        .scalar()
        or 0
    )

    # Include completed payments for active and deleted courses.
    total_revenue = (
        db.query(func.sum(Payment.amount))
        .filter(
            Payment.status == "completed",
            or_(
                Payment.instructor_id == instructor_id,
                Payment.course_id.in_(course_ids),
                Payment.deleted_course_id.in_(course_ids),
            ),
        )
        .scalar()
        or 0.0
    )

    return {
        "total_courses": total_courses,
        "total_students": total_students,
        "total_revenue": float(total_revenue),
    }
