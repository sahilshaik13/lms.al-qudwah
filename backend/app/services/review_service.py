from __future__ import annotations

from typing import List
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.models.course import Course
from app.models.course_review import CourseReview
from app.models.enrollment import Enrollment
from app.schemas.course_review import (
    CourseRatingSummary,
    CourseReviewCreate,
    CourseReviewResponse,
)
from app.services.video_service import verify_student_enrollment


def _to_response(review: CourseReview) -> CourseReviewResponse:
    student = review.student
    return CourseReviewResponse(
        id=review.id,
        course_id=review.course_id,
        student_id=review.student_id,
        student_name=(student.full_name or student.email) if student else "Student",
        rating=review.rating,
        review_text=review.review_text,
        created_at=review.created_at,
    )


def get_course_rating_summary(
    db: Session, course_id: UUID, *, limit: int = 20
) -> CourseRatingSummary:
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")

    avg, count = (
        db.query(func.avg(CourseReview.rating), func.count(CourseReview.id))
        .filter(CourseReview.course_id == course_id)
        .one()
    )
    reviews = (
        db.query(CourseReview)
        .options(joinedload(CourseReview.student))
        .filter(CourseReview.course_id == course_id)
        .order_by(CourseReview.created_at.desc())
        .limit(limit)
        .all()
    )
    return CourseRatingSummary(
        avg_rating=round(float(avg or 0), 2),
        total_reviews=int(count or 0),
        reviews=[_to_response(r) for r in reviews],
    )


def create_course_review(
    db: Session, student_id: UUID, course_id: UUID, payload: CourseReviewCreate
) -> CourseReviewResponse:
    enrollment = verify_student_enrollment(db, student_id, course_id)
    progress = float(enrollment.progress_percentage or 0)
    if progress < 20:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Complete at least 20% of the course before leaving a review",
        )

    existing = (
        db.query(CourseReview)
        .filter(CourseReview.course_id == course_id, CourseReview.student_id == student_id)
        .first()
    )
    if existing:
        existing.rating = payload.rating
        existing.review_text = (payload.review_text or "").strip() or None
        db.commit()
        db.refresh(existing)
        existing = (
            db.query(CourseReview)
            .options(joinedload(CourseReview.student))
            .filter(CourseReview.id == existing.id)
            .first()
        )
        return _to_response(existing)

    review = CourseReview(
        course_id=course_id,
        student_id=student_id,
        rating=payload.rating,
        review_text=(payload.review_text or "").strip() or None,
    )
    db.add(review)
    db.commit()
    review = (
        db.query(CourseReview)
        .options(joinedload(CourseReview.student))
        .filter(CourseReview.id == review.id)
        .first()
    )
    return _to_response(review)
