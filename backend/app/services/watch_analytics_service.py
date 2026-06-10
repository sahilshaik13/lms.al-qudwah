"""DB-backed lesson watch analytics (P0 — replaces Supabase Storage JSON blobs)."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.lesson_engagement import LessonWatchBucket, LessonWatchSession, WatchEvent

BUCKET_SIZE_SECONDS = 5
SKIP_FORWARD_THRESHOLD = 4
SKIP_BACKWARD_THRESHOLD = -3

EVENT_HEARTBEAT = "heartbeat"
EVENT_SKIP_FWD = "skip_fwd"
EVENT_SKIP_BWD = "skip_bwd"
EVENT_DROP = "drop"


def _bucket_index(position_seconds: int) -> int:
    return max(0, position_seconds) // BUCKET_SIZE_SECONDS


def _append_event(
    db: Session,
    student_id: UUID,
    lesson_id: UUID,
    position_sec: int,
    event_type: str,
) -> None:
    db.add(
        WatchEvent(
            student_id=student_id,
            lesson_id=lesson_id,
            position_sec=position_sec,
            event_type=event_type,
        )
    )


def _increment_bucket(db: Session, lesson_id: UUID, position_seconds: int) -> None:
    bucket_index = _bucket_index(position_seconds)
    bucket_insert = insert(LessonWatchBucket).values(
        id=uuid.uuid4(),
        lesson_id=lesson_id,
        bucket_index=bucket_index,
        view_count=1,
    )
    db.execute(
        bucket_insert.on_conflict_do_update(
            index_elements=["lesson_id", "bucket_index"],
            set_={"view_count": LessonWatchBucket.view_count + 1},
        )
    )


def record_watch_heartbeat_db(
    db: Session,
    student_id: UUID,
    lesson_id: UUID,
    position_seconds: int,
) -> None:
    """Record heartbeat + optional skip/drop events; update retention buckets."""
    session = (
        db.query(LessonWatchSession)
        .filter(
            LessonWatchSession.lesson_id == lesson_id,
            LessonWatchSession.user_id == student_id,
        )
        .first()
    )
    last_reported = (
        int(session.last_reported_position)
        if session and session.last_reported_position is not None
        else position_seconds
    )
    delta = position_seconds - last_reported

    if delta >= SKIP_FORWARD_THRESHOLD:
        _append_event(db, student_id, lesson_id, position_seconds, EVENT_SKIP_FWD)
        _append_event(db, student_id, lesson_id, last_reported, EVENT_DROP)
    elif delta <= SKIP_BACKWARD_THRESHOLD:
        _append_event(db, student_id, lesson_id, position_seconds, EVENT_SKIP_BWD)

    _append_event(db, student_id, lesson_id, position_seconds, EVENT_HEARTBEAT)
    _increment_bucket(db, lesson_id, position_seconds)


def _dict_to_bucket_list(data: dict[int, int]) -> list[dict[str, int]]:
    rows = []
    for bucket_index in sorted(data.keys()):
        rows.append(
            {
                "start_seconds": bucket_index * BUCKET_SIZE_SECONDS,
                "view_count": int(data[bucket_index]),
            }
        )
    return rows


def _event_buckets(
    db: Session, lesson_id: UUID, event_type: str
) -> list[dict[str, int]]:
    bucket_index = func.floor(WatchEvent.position_sec / BUCKET_SIZE_SECONDS).label(
        "bucket_index"
    )
    rows = (
        db.query(bucket_index, func.count().label("cnt"))
        .filter(
            WatchEvent.lesson_id == lesson_id,
            WatchEvent.event_type == event_type,
        )
        .group_by(bucket_index)
        .all()
    )
    data = {int(r.bucket_index): int(r.cnt) for r in rows}
    return _dict_to_bucket_list(data)


def get_lesson_watch_metrics_db(db: Session, lesson_id: UUID) -> dict[str, Any]:
    sessions = (
        db.query(LessonWatchSession)
        .filter(LessonWatchSession.lesson_id == lesson_id)
        .all()
    )
    unique_viewers = len(sessions)
    total_watch_seconds = sum(int(s.total_watch_seconds or 0) for s in sessions)

    bucket_rows = (
        db.query(LessonWatchBucket)
        .filter(LessonWatchBucket.lesson_id == lesson_id)
        .order_by(LessonWatchBucket.bucket_index.asc())
        .all()
    )
    retention = [
        {
            "start_seconds": row.bucket_index * BUCKET_SIZE_SECONDS,
            "view_count": int(row.view_count),
        }
        for row in bucket_rows
    ]

    peak_seconds: int | None = None
    peak_count = 0
    for row in retention:
        if row["view_count"] > peak_count:
            peak_count = row["view_count"]
            peak_seconds = row["start_seconds"]

    drop_offs = _event_buckets(db, lesson_id, EVENT_DROP)
    peak_drop_off: int | None = None
    drop_peak_count = 0
    for row in drop_offs:
        if row["view_count"] > drop_peak_count:
            drop_peak_count = row["view_count"]
            peak_drop_off = row["start_seconds"]

    return {
        "unique_viewers": unique_viewers,
        "total_watch_seconds": total_watch_seconds,
        "retention": retention,
        "peak_seconds": peak_seconds,
        "skip_forward": _event_buckets(db, lesson_id, EVENT_SKIP_FWD),
        "skip_backward": _event_buckets(db, lesson_id, EVENT_SKIP_BWD),
        "drop_offs": drop_offs,
        "peak_drop_off_seconds": peak_drop_off,
    }


def _daily_date_to_period_key(day_str: str, period: str) -> str | None:
    try:
        dt = datetime.strptime(day_str, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    except ValueError:
        return None
    year, month = dt.year, dt.month
    if period == "monthly":
        return f"{year:04d}-{month:02d}"
    if period == "quarterly":
        return f"{year}-Q{(month - 1) // 3 + 1}"
    if period == "half_yearly":
        return f"{year}-H{1 if month <= 6 else 2}"
    if period == "annual":
        return str(year)
    return None


def get_daily_watch_metrics_db(
    db: Session,
    lesson_ids: list[UUID],
    period: Any,
    period_keys: list[str],
) -> dict[str, dict[str, int]]:
    """Aggregate heartbeat events into period buckets for admin timeseries."""
    if not lesson_ids:
        return {k: {"watch_seconds": 0, "unique_viewers": 0} for k in period_keys}

    period_value = period.value if hasattr(period, "value") else str(period)
    result = {k: {"watch_seconds": 0, "unique_viewers": 0} for k in period_keys}
    viewers_by_period: dict[str, set[UUID]] = {k: set() for k in period_keys}

    rows = (
        db.query(WatchEvent.recorded_at, WatchEvent.student_id)
        .filter(
            WatchEvent.lesson_id.in_(lesson_ids),
            WatchEvent.event_type == EVENT_HEARTBEAT,
        )
        .all()
    )

    for recorded_at, student_id in rows:
        if not recorded_at:
            continue
        day_str = recorded_at.astimezone(timezone.utc).strftime("%Y-%m-%d")
        key = _daily_date_to_period_key(day_str, period_value)
        if not key or key not in result:
            continue
        result[key]["watch_seconds"] += BUCKET_SIZE_SECONDS
        viewers_by_period[key].add(student_id)

    for key in period_keys:
        result[key]["unique_viewers"] = len(viewers_by_period[key])

    return result
