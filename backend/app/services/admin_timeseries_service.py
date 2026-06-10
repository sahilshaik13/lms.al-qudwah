"""Admin analytics time-series — monthly, quarterly, half-yearly, annual."""

from __future__ import annotations

from calendar import month_abbr
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Iterable, Optional
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.course import Course, Lesson, Section
from app.models.enrollment import Enrollment, Progress
from app.models.lesson_engagement import LessonComment, LessonReaction
from app.models.payment import Payment
from app.schemas.timeseries_analytics import (
    AnalyticsPeriod,
    TimeseriesPoint,
    TimeseriesResponse,
    VideoAnalyticsListResponse,
    VideoAnalyticsSummary,
)
from app.services.watch_analytics_service import (
    get_daily_watch_metrics_db,
    get_lesson_watch_metrics_db,
)

PERIOD_COUNTS = {
    AnalyticsPeriod.MONTHLY: 12,
    AnalyticsPeriod.QUARTERLY: 8,
    AnalyticsPeriod.HALF_YEARLY: 6,
    AnalyticsPeriod.ANNUAL: 5,
}


def _subtract_months(dt: datetime, months: int) -> datetime:
    month = dt.month - months
    year = dt.year
    while month <= 0:
        month += 12
        year -= 1
    return dt.replace(year=year, month=month, day=1, hour=0, minute=0, second=0, microsecond=0)


def period_key_from_datetime(dt: datetime, period: AnalyticsPeriod) -> str:
    dt = dt.astimezone(timezone.utc)
    year, month = dt.year, dt.month
    if period == AnalyticsPeriod.MONTHLY:
        return f"{year:04d}-{month:02d}"
    if period == AnalyticsPeriod.QUARTERLY:
        quarter = (month - 1) // 3 + 1
        return f"{year}-Q{quarter}"
    if period == AnalyticsPeriod.HALF_YEARLY:
        half = 1 if month <= 6 else 2
        return f"{year}-H{half}"
    return str(year)


def period_label(key: str, period: AnalyticsPeriod) -> str:
    if period == AnalyticsPeriod.MONTHLY:
        year, month = key.split("-")
        return f"{month_abbr[int(month)]} {year}"
    if period == AnalyticsPeriod.QUARTERLY:
        return key.replace("-", " ")
    if period == AnalyticsPeriod.HALF_YEARLY:
        year, half = key.split("-")
        return f"{'Jan–Jun' if half == 'H1' else 'Jul–Dec'} {year}"
    return key


def build_period_keys(period: AnalyticsPeriod) -> list[tuple[str, str]]:
    count = PERIOD_COUNTS[period]
    now = datetime.now(timezone.utc)
    keys: list[str] = []

    if period == AnalyticsPeriod.MONTHLY:
        for i in range(count - 1, -1, -1):
            dt = _subtract_months(now.replace(day=1), i)
            keys.append(period_key_from_datetime(dt, period))
    elif period == AnalyticsPeriod.QUARTERLY:
        for i in range(count - 1, -1, -1):
            dt = _subtract_months(now, i * 3)
            keys.append(period_key_from_datetime(dt, period))
    elif period == AnalyticsPeriod.HALF_YEARLY:
        for i in range(count - 1, -1, -1):
            dt = _subtract_months(now, i * 6)
            keys.append(period_key_from_datetime(dt, period))
    else:
        for i in range(count - 1, -1, -1):
            dt = now.replace(year=now.year - i, month=1, day=1)
            keys.append(period_key_from_datetime(dt, period))

    seen: set[str] = set()
    ordered: list[str] = []
    for k in keys:
        if k not in seen:
            seen.add(k)
            ordered.append(k)

    ordered = ordered[-count:]
    return [(k, period_label(k, period)) for k in ordered]


def _instructor_course_ids(db: Session, instructor_id: UUID) -> list[UUID]:
    rows = db.query(Course.id).filter(Course.instructor_id == instructor_id).all()
    return [row[0] for row in rows]


def _course_lesson_ids(db: Session, course_id: UUID) -> list[UUID]:
    rows = (
        db.query(Lesson.id)
        .join(Section, Lesson.section_id == Section.id)
        .filter(Section.course_id == course_id)
        .all()
    )
    return [row[0] for row in rows]


def _bucket_rows_by_period(
    rows: Iterable[tuple[datetime, Any]],
    period: AnalyticsPeriod,
    value_fn,
) -> dict[str, float | int]:
    buckets: dict[str, float | int] = defaultdict(int)
    for dt, value in rows:
        if not dt:
            continue
        key = period_key_from_datetime(dt, period)
        buckets[key] += value_fn(value)
    return dict(buckets)


def _merge_watch_daily(
    db: Session,
    lesson_ids: list[UUID],
    period: AnalyticsPeriod,
    period_keys: list[str],
) -> dict[str, dict[str, int]]:
    merged: dict[str, dict[str, int]] = {
        k: {"watch_seconds": 0, "unique_viewers": 0} for k in period_keys
    }
    daily_series = get_daily_watch_metrics_db(db, lesson_ids, period, period_keys)
    for key, metrics in daily_series.items():
        if key in merged:
            merged[key]["watch_seconds"] += metrics.get("watch_seconds", 0)
            merged[key]["unique_viewers"] += metrics.get("unique_viewers", 0)
    return merged


def _build_timeseries(
    db: Session,
    period: AnalyticsPeriod,
    course_ids: list[UUID],
    lesson_ids: Optional[list[UUID]] = None,
    course_id_for_watch: Optional[UUID] = None,
) -> TimeseriesResponse:
    period_defs = build_period_keys(period)
    period_keys = [k for k, _ in period_defs]

    if not course_ids:
        empty = TimeseriesPoint(period="total", label="Total")
        points = [TimeseriesPoint(period=k, label=label) for k, label in period_defs]
        return TimeseriesResponse(period=period, points=points, totals=empty)

    enroll_rows = (
        db.query(Enrollment.enrollment_date)
        .filter(Enrollment.course_id.in_(course_ids))
        .all()
    )
    enroll_buckets = _bucket_rows_by_period(
        ((r[0], 1) for r in enroll_rows if r[0]),
        period,
        lambda _: 1,
    )

    payment_rows = (
        db.query(Payment.payment_date, Payment.amount)
        .filter(
            Payment.course_id.in_(course_ids),
            Payment.status == "completed",
        )
        .all()
    )
    revenue_buckets = _bucket_rows_by_period(
        ((r[0], r[1]) for r in payment_rows if r[0]),
        period,
        lambda amount: float(amount or 0),
    )

    completion_query = (
        db.query(Progress.completed_at)
        .join(Enrollment, Progress.enrollment_id == Enrollment.id)
        .filter(
            Enrollment.course_id.in_(course_ids),
            Progress.is_completed.is_(True),
            Progress.completed_at.isnot(None),
        )
    )
    if lesson_ids:
        completion_query = completion_query.filter(Progress.lesson_id.in_(lesson_ids))
    completion_buckets = _bucket_rows_by_period(
        ((r[0], 1) for r in completion_query.all() if r[0]),
        period,
        lambda _: 1,
    )

    if lesson_ids:
        scoped_lessons = lesson_ids
    else:
        scoped_lessons = [
            r[0]
            for r in (
                db.query(Lesson.id)
                .join(Section, Lesson.section_id == Section.id)
                .filter(Section.course_id.in_(course_ids))
                .all()
            )
        ]

    like_rows = (
        db.query(LessonReaction.created_at)
        .filter(
            LessonReaction.lesson_id.in_(scoped_lessons),
            LessonReaction.reaction == "like",
        )
        .all()
        if scoped_lessons
        else []
    )
    comment_rows = (
        db.query(LessonComment.created_at)
        .filter(LessonComment.lesson_id.in_(scoped_lessons))
        .all()
        if scoped_lessons
        else []
    )

    like_buckets = _bucket_rows_by_period(
        ((r[0], 1) for r in like_rows if r[0]),
        period,
        lambda _: 1,
    )
    comment_buckets = _bucket_rows_by_period(
        ((r[0], 1) for r in comment_rows if r[0]),
        period,
        lambda _: 1,
    )

    watch_buckets: dict[str, dict[str, int]] = {
        k: {"watch_seconds": 0, "unique_viewers": 0} for k in period_keys
    }
    if lesson_ids and course_id_for_watch:
        watch_buckets = _merge_watch_daily(db, lesson_ids, period, period_keys)
    else:
        for cid in course_ids:
            lids = _course_lesson_ids(db, cid)
            merged = _merge_watch_daily(db, lids, period, period_keys)
            for key in period_keys:
                watch_buckets[key]["watch_seconds"] += merged[key]["watch_seconds"]
                watch_buckets[key]["unique_viewers"] += merged[key]["unique_viewers"]

    points: list[TimeseriesPoint] = []
    totals = TimeseriesPoint(period="total", label="Total")

    for key, label in period_defs:
        watch = watch_buckets.get(key, {})
        point = TimeseriesPoint(
            period=key,
            label=label,
            enrollments=int(enroll_buckets.get(key, 0)),
            revenue=float(revenue_buckets.get(key, 0)),
            completions=int(completion_buckets.get(key, 0)),
            likes=int(like_buckets.get(key, 0)),
            comments=int(comment_buckets.get(key, 0)),
            watch_seconds=int(watch.get("watch_seconds", 0)),
            unique_viewers=int(watch.get("unique_viewers", 0)),
        )
        points.append(point)
        totals.enrollments += point.enrollments
        totals.revenue += point.revenue
        totals.completions += point.completions
        totals.likes += point.likes
        totals.comments += point.comments
        totals.watch_seconds += point.watch_seconds
        totals.unique_viewers += point.unique_viewers

    return TimeseriesResponse(period=period, points=points, totals=totals)


def get_overall_timeseries(
    db: Session, instructor_id: UUID, period: AnalyticsPeriod
) -> TimeseriesResponse:
    course_ids = _instructor_course_ids(db, instructor_id)
    return _build_timeseries(db, period, course_ids)


def get_course_timeseries(
    db: Session, instructor_id: UUID, course_id: UUID, period: AnalyticsPeriod
) -> TimeseriesResponse:
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course or course.instructor_id != instructor_id:
        return TimeseriesResponse(
            period=period,
            points=[],
            totals=TimeseriesPoint(period="total", label="Total"),
        )
    lesson_ids = _course_lesson_ids(db, course_id)
    return _build_timeseries(
        db, period, [course_id], lesson_ids=lesson_ids, course_id_for_watch=course_id
    )


def get_lesson_timeseries(
    db: Session,
    instructor_id: UUID,
    course_id: UUID,
    lesson_id: UUID,
    period: AnalyticsPeriod,
) -> TimeseriesResponse:
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course or course.instructor_id != instructor_id:
        return TimeseriesResponse(
            period=period,
            points=[],
            totals=TimeseriesPoint(period="total", label="Total"),
        )
    return _build_timeseries(
        db,
        period,
        [course_id],
        lesson_ids=[lesson_id],
        course_id_for_watch=course_id,
    )


def list_video_analytics(db: Session, instructor_id: UUID) -> VideoAnalyticsListResponse:
    courses = (
        db.query(Course)
        .filter(Course.instructor_id == instructor_id)
        .order_by(Course.created_at.desc())
        .all()
    )
    videos: list[VideoAnalyticsSummary] = []

    for course in courses:
        lessons = (
            db.query(Lesson)
            .join(Section, Lesson.section_id == Section.id)
            .filter(Section.course_id == course.id)
            .order_by(Lesson.order_index)
            .all()
        )
        for lesson in lessons:
            if not lesson.video_asset_id:
                continue
            metrics = get_lesson_watch_metrics_db(db, lesson.id)
            unique_viewers = metrics["unique_viewers"]
            total_watch_seconds = metrics["total_watch_seconds"]
            if lesson.video_asset_id:
                from app.core.config import settings
                from app.services.bunny_stream_service import get_video_statistics

                if settings.bunny_stream_enabled:
                    try:
                        bunny_stats = get_video_statistics(lesson.video_asset_id)
                        if bunny_stats.views:
                            unique_viewers = max(unique_viewers, bunny_stats.views)
                        if bunny_stats.total_watch_time:
                            total_watch_seconds = max(
                                total_watch_seconds, bunny_stats.total_watch_time
                            )
                    except Exception:
                        pass
            completed = (
                db.query(func.count(Progress.id))
                .filter(Progress.lesson_id == lesson.id, Progress.is_completed.is_(True))
                .scalar()
                or 0
            )
            likes = (
                db.query(func.count(LessonReaction.id))
                .filter(LessonReaction.lesson_id == lesson.id, LessonReaction.reaction == "like")
                .scalar()
                or 0
            )
            comments = (
                db.query(func.count(LessonComment.id))
                .filter(LessonComment.lesson_id == lesson.id)
                .scalar()
                or 0
            )
            videos.append(
                VideoAnalyticsSummary(
                    course_id=str(course.id),
                    course_title=course.title,
                    lesson_id=str(lesson.id),
                    lesson_title=lesson.title,
                    unique_viewers=unique_viewers,
                    total_watch_seconds=total_watch_seconds,
                    completed_count=completed,
                    likes=likes,
                    comments_count=comments,
                )
            )

    return VideoAnalyticsListResponse(videos=videos)
