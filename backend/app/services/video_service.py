import logging
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.models.course import Course, CourseStatus, Lesson, Section
from app.models.enrollment import Enrollment
from app.models.lesson_engagement import LessonWatchSession
from app.models.enrollment import Progress
from app.services.bunny_stream_service import caption_tracks_for_video, get_asset_details
from app.schemas.course import _serialize_price

logger = logging.getLogger(__name__)


def _lesson_duration_seconds(lesson: Lesson) -> int:
    if lesson.video_duration_seconds and lesson.video_duration_seconds > 0:
        return int(lesson.video_duration_seconds)
    if lesson.duration_minutes and lesson.duration_minutes > 0:
        return int(lesson.duration_minutes) * 60
    return 0


def backfill_lesson_durations_from_bunny(db: Session, course: Course) -> None:
    """Fill missing lesson lengths from Bunny Stream and persist to the database."""
    changed = False
    for section in course.sections or []:
        for lesson in section.lessons or []:
            if not lesson.video_asset_id:
                continue
            if _lesson_duration_seconds(lesson) > 0:
                continue
            try:
                details = get_asset_details(lesson.video_asset_id)
            except Exception as exc:
                logger.warning(
                    "Could not fetch Bunny duration for lesson %s (%s): %s",
                    lesson.id,
                    lesson.video_asset_id,
                    exc,
                )
                continue
            if not details.duration_seconds or details.duration_seconds <= 0:
                continue
            lesson.video_duration_seconds = int(details.duration_seconds)
            lesson.duration_minutes = max(1, round(details.duration_seconds / 60))
            changed = True
    if changed:
        db.commit()


def _lesson_to_public(lesson: Lesson) -> dict:
    seconds = _lesson_duration_seconds(lesson)
    duration_minutes = lesson.duration_minutes or 0
    if seconds > 0:
        duration_minutes = max(1, round(seconds / 60))
    return {
        "id": lesson.id,
        "section_id": lesson.section_id,
        "title": lesson.title,
        "description": lesson.description,
        "order_index": lesson.order_index,
        "duration_minutes": duration_minutes,
        "video_duration_seconds": seconds or lesson.video_duration_seconds,
        "has_video": bool(lesson.video_asset_id),
        "is_preview": bool(lesson.is_preview),
        "has_quiz": False,
        "chapters": lesson.chapters if isinstance(lesson.chapters, list) else [],
        "captions_available": bool(lesson.captions_available),
        "caption_languages": list(lesson.caption_languages or []),
        "instructor_notes": lesson.instructor_notes,
        "key_takeaways": (
            list(lesson.key_takeaways)
            if isinstance(lesson.key_takeaways, list)
            else []
        ),
        "created_at": lesson.created_at,
    }


def course_to_public_detail(
    course: Course,
    *,
    available_coupons: list | None = None,
) -> dict:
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
                "has_quiz": bool(section.has_quiz),
                "created_at": section.created_at,
                "lessons": [_lesson_to_public(lesson) for lesson in section.lessons],
            }
            for section in sorted(course.sections, key=lambda s: s.order_index)
        ],
        "available_coupons": available_coupons or [],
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

    from app.services.coupon_service import list_available_coupons_for_course

    backfill_lesson_durations_from_bunny(db, course)
    coupons = list_available_coupons_for_course(db, course.id, student_id)
    return course_to_public_detail(
        course,
        available_coupons=[offer.model_dump() for offer in coupons],
    )


def _lesson_embed_payload(
    player_url: str,
    video_id: str,
    video_status: str | None = None,
    max_height: int | None = None,
    *,
    lesson: Lesson | None = None,
) -> dict:
    payload: dict = {
        "player_url": player_url,
        "video_id": video_id,
        "video_status": video_status,
        "max_height": max_height,
        "captions": [],
    }
    if lesson and lesson.captions_available and lesson.caption_languages:
        payload["captions"] = caption_tracks_for_video(
            video_id, list(lesson.caption_languages or [])
        )
    return payload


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
        lesson=lesson,
    )


def get_lesson_resume_position(
    db: Session, student_id: UUID, course_id: UUID, lesson_id: UUID
) -> int:
    """Last watched position for a lesson (DB-backed). Powers video resume."""
    verify_student_enrollment(db, student_id, course_id)

    session = (
        db.query(LessonWatchSession)
        .filter(
            LessonWatchSession.lesson_id == lesson_id,
            LessonWatchSession.user_id == student_id,
        )
        .first()
    )
    raw_position = 0
    if session and session.last_position_seconds:
        raw_position = int(session.last_position_seconds)
    else:
        progress = (
            db.query(Progress)
            .join(Enrollment, Progress.enrollment_id == Enrollment.id)
            .filter(
                Enrollment.student_id == student_id,
                Enrollment.course_id == course_id,
                Progress.lesson_id == lesson_id,
            )
            .first()
        )
        if progress and progress.watch_duration_seconds:
            raw_position = int(progress.watch_duration_seconds)

    return max(0, raw_position - 5)


def get_lesson_watch_progress(
    db: Session, student_id: UUID, course_id: UUID, lesson_id: UUID
) -> dict:
    """Resume position plus watched/remaining seconds for the student player."""
    verify_student_enrollment(db, student_id, course_id)
    lesson = (
        db.query(Lesson)
        .join(Section, Lesson.section_id == Section.id)
        .filter(Section.course_id == course_id, Lesson.id == lesson_id)
        .first()
    )
    duration = int(lesson.video_duration_seconds or 0) if lesson else 0
    position = get_lesson_resume_position(db, student_id, course_id, lesson_id)

    session = (
        db.query(LessonWatchSession)
        .filter(
            LessonWatchSession.lesson_id == lesson_id,
            LessonWatchSession.user_id == student_id,
        )
        .first()
    )
    watched = int(session.total_watch_seconds or 0) if session else position
    if duration > 0:
        watched = min(watched, duration)
        remaining = max(0, duration - watched)
    else:
        remaining = 0

    return {
        "position_seconds": position,
        "watched_seconds": watched,
        "remaining_seconds": remaining,
        "duration_seconds": duration,
    }


def get_preview_lesson_embed(db: Session, course_id: UUID, lesson_id: UUID) -> dict:
    """Embed URL for a lesson marked is_preview — no enrollment required."""
    lesson = (
        db.query(Lesson)
        .join(Section, Lesson.section_id == Section.id)
        .filter(
            Lesson.id == lesson_id,
            Section.course_id == course_id,
            Lesson.is_preview.is_(True),
        )
        .first()
    )
    if not lesson or not lesson.video_asset_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Preview not available for this lesson",
        )

    details = get_asset_details(lesson.video_asset_id)
    return _lesson_embed_payload(
        player_url=details.playback_hls_url,
        video_id=details.video_id,
        video_status=details.status,
        max_height=details.max_height,
        lesson=lesson,
    )


def search_enrolled_course_lessons(
    db: Session,
    student_id: UUID,
    course_id: UUID,
    query_text: str,
    limit: int = 30,
) -> list[dict]:
    """Full-text-ish search across lesson titles/descriptions within an enrolled course."""
    verify_student_enrollment(db, student_id, course_id)
    term = (query_text or "").strip()
    if not term:
        return []

    pattern = f"%{term}%"
    rows = (
        db.query(Lesson, Section)
        .join(Section, Lesson.section_id == Section.id)
        .filter(
            Section.course_id == course_id,
            or_(
                Lesson.title.ilike(pattern),
                Lesson.description.ilike(pattern),
            ),
        )
        .order_by(Section.order_index.asc(), Lesson.order_index.asc())
        .limit(limit)
        .all()
    )
    return [
        {
            "lesson_id": lesson.id,
            "section_id": section.id,
            "section_title": section.title,
            "lesson_title": lesson.title,
            "order_index": lesson.order_index,
        }
        for lesson, section in rows
    ]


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
        lesson=lesson,
    )
