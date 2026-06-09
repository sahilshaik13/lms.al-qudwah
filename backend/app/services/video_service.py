from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.models.course import Course, CourseStatus, Lesson, Section
from app.models.enrollment import Enrollment
from app.services.bunny_stream_service import get_asset_details
from app.schemas.course import _serialize_price


def _lesson_to_public(lesson: Lesson) -> dict:
    return {
        "id": lesson.id,
        "section_id": lesson.section_id,
        "title": lesson.title,
        "description": lesson.description,
        "order_index": lesson.order_index,
        "duration_minutes": lesson.duration_minutes,
        "has_video": bool(lesson.video_asset_id),
        "created_at": lesson.created_at,
    }


def course_to_public_detail(course: Course) -> dict:
    return {
        "id": course.id,
        "title": course.title,
        "description": course.description,
        "instructor_id": course.instructor_id,
        "price": _serialize_price(course.price),
        "is_subscription": course.is_subscription,
        "thumbnail_url": course.thumbnail_url,
        "status": course.status,
        "created_at": course.created_at,
        "updated_at": course.updated_at,
        "sections": [
            {
                "id": section.id,
                "course_id": section.course_id,
                "title": section.title,
                "order_index": section.order_index,
                "created_at": section.created_at,
                "lessons": [_lesson_to_public(lesson) for lesson in section.lessons],
            }
            for section in sorted(course.sections, key=lambda s: s.order_index)
        ],
    }


def verify_student_enrollment(
    db: Session, student_id: UUID, course_id: UUID
) -> Enrollment:
    enrollment = (
        db.query(Enrollment)
        .filter(
            Enrollment.student_id == student_id,
            Enrollment.course_id == course_id,
        )
        .first()
    )
    if not enrollment:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You must be enrolled to access this course",
        )
    return enrollment


def get_enrolled_course(db: Session, student_id: UUID, course_id: UUID) -> dict:
    verify_student_enrollment(db, student_id, course_id)

    course = (
        db.query(Course)
        .options(joinedload(Course.sections).joinedload(Section.lessons))
        .filter(Course.id == course_id, Course.status == CourseStatus.PUBLISHED.value)
        .first()
    )
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found",
        )

    return course_to_public_detail(course)


def _lesson_embed_payload(
    player_url: str,
    video_id: str,
    video_status: str | None = None,
    max_height: int | None = None,
) -> dict:
    return {
        "player_url": player_url,
        "video_id": video_id,
        "video_status": video_status,
        "max_height": max_height,
    }


def get_lesson_embed_url(
    db: Session, student_id: UUID, course_id: UUID, lesson_id: UUID
) -> dict:
    verify_student_enrollment(db, student_id, course_id)

    lesson = (
        db.query(Lesson)
        .join(Section, Lesson.section_id == Section.id)
        .filter(Lesson.id == lesson_id, Section.course_id == course_id)
        .first()
    )
    if not lesson or not lesson.video_asset_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lesson video not found",
        )

    details = get_asset_details(lesson.video_asset_id)
    return _lesson_embed_payload(
        player_url=details.playback_hls_url,
        video_id=details.video_id,
        video_status=details.status,
        max_height=details.max_height,
    )


def get_admin_lesson_embed(
    db: Session, instructor_id: UUID, course_id: UUID, lesson_id: UUID
) -> dict:
    course = (
        db.query(Course)
        .filter(Course.id == course_id, Course.instructor_id == instructor_id)
        .first()
    )
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found",
        )

    lesson = (
        db.query(Lesson)
        .join(Section, Lesson.section_id == Section.id)
        .filter(Lesson.id == lesson_id, Section.course_id == course_id)
        .first()
    )
    if not lesson or not lesson.video_asset_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lesson video not found",
        )

    details = get_asset_details(lesson.video_asset_id)
    return _lesson_embed_payload(
        player_url=details.playback_hls_url,
        video_id=details.video_id,
        video_status=details.status,
        max_height=details.max_height,
    )
