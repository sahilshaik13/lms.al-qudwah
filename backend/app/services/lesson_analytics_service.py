from typing import List, Optional
from uuid import UUID
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.course import Course, Lesson, Section
from app.models.enrollment import Enrollment, Progress
from app.models.lesson_engagement import (
    LessonComment,
    LessonReaction,
    LessonWatchSession,
)
from app.models.user import User
from app.schemas.lesson_analytics import (
    LessonAnalyticsResponse,
    LessonCommentResponse,
    RetentionBucket,
)
from app.services.analytics_storage_service import (
    BUCKET_SIZE_SECONDS,
    load_lesson_watch_snapshot,
    parse_watch_metrics,
    record_watch_heartbeat_storage,
)
from app.services.analytics_cache_invalidate import invalidate_for_course

# Re-export for tests / callers
__all__ = ["BUCKET_SIZE_SECONDS"]


def _get_lesson_in_course(db: Session, course_id: UUID, lesson_id: UUID) -> Optional[Lesson]:
    return (
        db.query(Lesson)
        .join(Section, Lesson.section_id == Section.id)
        .filter(Lesson.id == lesson_id, Section.course_id == course_id)
        .first()
    )


def _verify_course_instructor(db: Session, course_id: UUID, instructor_id: UUID) -> Course:
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    if course.instructor_id != instructor_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")
    return course


def record_watch_heartbeat(
    db: Session,
    user_id: UUID,
    course_id: UUID,
    lesson_id: UUID,
    position_seconds: int,
) -> None:
    lesson = _get_lesson_in_course(db, course_id, lesson_id)
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")

    enrollment = (
        db.query(Enrollment)
        .filter(Enrollment.student_id == user_id, Enrollment.course_id == course_id)
        .first()
    )
    if not enrollment:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not enrolled")

    try:
        record_watch_heartbeat_storage(course_id, lesson_id, user_id, position_seconds)
    except Exception:
        # Storage unavailable — still update enrollment progress below
        pass

    # DB source of truth for resume position + retention (replaces JSON-in-Storage reliance).
    watch_session = (
        db.query(LessonWatchSession)
        .filter(
            LessonWatchSession.lesson_id == lesson_id,
            LessonWatchSession.user_id == user_id,
        )
        .first()
    )
    if watch_session:
        watch_session.last_position_seconds = position_seconds
        watch_session.total_watch_seconds = (watch_session.total_watch_seconds or 0) + 5
    else:
        db.add(
            LessonWatchSession(
                lesson_id=lesson_id,
                user_id=user_id,
                last_position_seconds=position_seconds,
                total_watch_seconds=5,
            )
        )

    # Continue-where-you-left-off: remember the last lesson watched on this enrollment.
    enrollment.last_lesson_id = lesson_id
    enrollment.last_watched_at = datetime.now(timezone.utc)

    progress = (
        db.query(Progress)
        .filter(Progress.enrollment_id == enrollment.id, Progress.lesson_id == lesson_id)
        .first()
    )
    if progress:
        progress.watch_duration_seconds = max(progress.watch_duration_seconds or 0, position_seconds)
    else:
        db.add(
            Progress(
                enrollment_id=enrollment.id,
                lesson_id=lesson_id,
                watch_duration_seconds=position_seconds,
            )
        )

    db.commit()


def set_lesson_reaction(
    db: Session, user_id: UUID, course_id: UUID, lesson_id: UUID, reaction: str
) -> None:
    if not _get_lesson_in_course(db, course_id, lesson_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")

    enrollment = (
        db.query(Enrollment)
        .filter(Enrollment.student_id == user_id, Enrollment.course_id == course_id)
        .first()
    )
    if not enrollment:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not enrolled")

    existing = (
        db.query(LessonReaction)
        .filter(LessonReaction.lesson_id == lesson_id, LessonReaction.user_id == user_id)
        .first()
    )
    if existing:
        if existing.reaction == reaction:
            db.delete(existing)
        else:
            existing.reaction = reaction
    else:
        db.add(LessonReaction(lesson_id=lesson_id, user_id=user_id, reaction=reaction))
    db.commit()
    invalidate_for_course(db, course_id)


def add_lesson_comment(
    db: Session, user_id: UUID, course_id: UUID, lesson_id: UUID, body: str
) -> LessonCommentResponse:
    if not _get_lesson_in_course(db, course_id, lesson_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")

    enrollment = (
        db.query(Enrollment)
        .filter(Enrollment.student_id == user_id, Enrollment.course_id == course_id)
        .first()
    )
    if not enrollment:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not enrolled")

    user = db.query(User).filter(User.id == user_id).first()
    comment = LessonComment(lesson_id=lesson_id, user_id=user_id, body=body.strip())
    db.add(comment)
    db.commit()
    db.refresh(comment)
    invalidate_for_course(db, course_id)

    return LessonCommentResponse(
        id=comment.id,
        lesson_id=comment.lesson_id,
        user_id=comment.user_id,
        user_name=user.full_name or user.email if user else "Student",
        body=comment.body,
        created_at=comment.created_at,
    )


def get_lesson_analytics(
    db: Session, instructor_id: UUID, course_id: UUID, lesson_id: UUID
) -> LessonAnalyticsResponse:
    _verify_course_instructor(db, course_id, instructor_id)
    lesson = _get_lesson_in_course(db, course_id, lesson_id)
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")

    snapshot = load_lesson_watch_snapshot(course_id, lesson_id)
    watch_metrics = parse_watch_metrics(snapshot)

    unique_viewers = watch_metrics["unique_viewers"]
    total_watch_seconds = watch_metrics["total_watch_seconds"]
    retention = [
        RetentionBucket(**row) for row in watch_metrics["retention"]
    ]
    peak_seconds = watch_metrics["peak_seconds"]

    completed_count = (
        db.query(func.count(Progress.id))
        .filter(Progress.lesson_id == lesson_id, Progress.is_completed.is_(True))
        .scalar()
        or 0
    )

    likes = (
        db.query(func.count(LessonReaction.id))
        .filter(LessonReaction.lesson_id == lesson_id, LessonReaction.reaction == "like")
        .scalar()
        or 0
    )

    dislikes = (
        db.query(func.count(LessonReaction.id))
        .filter(LessonReaction.lesson_id == lesson_id, LessonReaction.reaction == "dislike")
        .scalar()
        or 0
    )

    skip_forward = [RetentionBucket(**row) for row in watch_metrics["skip_forward"]]
    skip_backward = [RetentionBucket(**row) for row in watch_metrics["skip_backward"]]
    drop_offs = [RetentionBucket(**row) for row in watch_metrics["drop_offs"]]
    peak_drop_off_seconds = watch_metrics.get("peak_drop_off_seconds")

    comments_rows = (
        db.query(LessonComment, User)
        .join(User, LessonComment.user_id == User.id)
        .filter(LessonComment.lesson_id == lesson_id)
        .order_by(LessonComment.created_at.desc())
        .limit(50)
        .all()
    )

    comments_count = (
        db.query(func.count(LessonComment.id))
        .filter(LessonComment.lesson_id == lesson_id)
        .scalar()
        or 0
    )

    comments = [
        LessonCommentResponse(
            id=comment.id,
            lesson_id=comment.lesson_id,
            user_id=comment.user_id,
            user_name=user.full_name or user.email,
            body=comment.body,
            created_at=comment.created_at,
        )
        for comment, user in comments_rows
    ]

    return LessonAnalyticsResponse(
        lesson_id=lesson.id,
        lesson_title=lesson.title,
        unique_viewers=unique_viewers,
        total_watch_seconds=int(total_watch_seconds),
        completed_count=completed_count,
        likes=likes,
        dislikes=dislikes,
        comments_count=comments_count,
        peak_seconds=peak_seconds,
        peak_drop_off_seconds=peak_drop_off_seconds,
        retention=retention,
        skip_forward=skip_forward,
        skip_backward=skip_backward,
        drop_offs=drop_offs,
        comments=comments,
    )
