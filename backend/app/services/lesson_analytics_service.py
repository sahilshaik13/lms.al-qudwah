import uuid
from typing import List, Optional
from uuid import UUID
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert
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
from app.services.watch_analytics_service import (
    BUCKET_SIZE_SECONDS,
    get_lesson_watch_metrics_db,
    record_watch_heartbeat_db,
)
from app.services.analytics_cache_invalidate import invalidate_for_course
from app.core.config import settings
from app.services.bunny_stream_service import get_video_statistics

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

    record_watch_heartbeat_db(db, user_id, lesson_id, position_seconds)

    from app.services.learning_activity_service import record_watch_minutes

    record_watch_minutes(db, user_id, position_seconds=position_seconds)

    # DB source of truth for resume position + retention.
    # Upsert avoids duplicate-key races when concurrent heartbeats arrive (player polls + timeupdate).
    now = datetime.now(timezone.utc)
    watch_insert = insert(LessonWatchSession).values(
        id=uuid.uuid4(),
        lesson_id=lesson_id,
        user_id=user_id,
        last_position_seconds=position_seconds,
        last_reported_position=position_seconds,
        total_watch_seconds=BUCKET_SIZE_SECONDS,
        updated_at=now,
    )
    db.execute(
        watch_insert.on_conflict_do_update(
            index_elements=["lesson_id", "user_id"],
            set_={
                "last_position_seconds": position_seconds,
                "last_reported_position": position_seconds,
                "total_watch_seconds": LessonWatchSession.total_watch_seconds
                + BUCKET_SIZE_SECONDS,
                "updated_at": now,
            },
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
    if existing and existing.reaction == reaction:
        db.query(LessonReaction).filter(
            LessonReaction.lesson_id == lesson_id,
            LessonReaction.user_id == user_id,
        ).delete(synchronize_session=False)
        db.commit()
        invalidate_for_course(db, course_id)
        return

    # Upsert avoids duplicate-key races when the user double-clicks Like/Dislike.
    reaction_insert = insert(LessonReaction).values(
        id=uuid.uuid4(),
        lesson_id=lesson_id,
        user_id=user_id,
        reaction=reaction,
    )
    db.execute(
        reaction_insert.on_conflict_do_update(
            index_elements=["lesson_id", "user_id"],
            set_={"reaction": reaction},
        )
    )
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

    watch_metrics = get_lesson_watch_metrics_db(db, lesson_id)

    unique_viewers = watch_metrics["unique_viewers"]
    total_watch_seconds = watch_metrics["total_watch_seconds"]
    bunny_views = None
    bunny_total_watch_seconds = None
    bunny_average_watch_seconds = None
    if lesson.video_asset_id and settings.bunny_stream_enabled:
        try:
            bunny_stats = get_video_statistics(lesson.video_asset_id)
            bunny_views = bunny_stats.views or None
            bunny_total_watch_seconds = bunny_stats.total_watch_time or None
            bunny_average_watch_seconds = bunny_stats.average_watch_time or None
            if bunny_stats.views:
                unique_viewers = max(unique_viewers, bunny_stats.views)
            if bunny_stats.total_watch_time:
                total_watch_seconds = max(total_watch_seconds, bunny_stats.total_watch_time)
        except Exception:
            pass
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
        bunny_views=bunny_views,
        bunny_total_watch_seconds=bunny_total_watch_seconds,
        bunny_average_watch_seconds=bunny_average_watch_seconds,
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
