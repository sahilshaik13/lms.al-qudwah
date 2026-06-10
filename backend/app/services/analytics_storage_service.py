"""Legacy lesson watch analytics in Supabase Storage — superseded by watch_analytics_service (P0).

Kept for one-off migration scripts; production code reads/writes PostgreSQL only.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from app.core.supabase import get_supabase_admin

ANALYTICS_BUCKET = "analytics"
BUCKET_SIZE_SECONDS = 5
# Seek larger than one poll interval → count as skip event.
SKIP_FORWARD_THRESHOLD = 4
SKIP_BACKWARD_THRESHOLD = -3


def _bucket_key(position_seconds: int) -> str:
    return str(max(0, position_seconds) // BUCKET_SIZE_SECONDS)


def _object_path(course_id: UUID, lesson_id: UUID) -> str:
    return f"{course_id}/{lesson_id}.json"


def _empty_snapshot() -> dict[str, Any]:
    return {
        "sessions": {},
        "buckets": {},
        "skip_forward": {},
        "skip_backward": {},
        "drop_offs": {},
        "daily": {},
        "updated_at": None,
    }


def load_lesson_watch_snapshot(course_id: UUID, lesson_id: UUID) -> dict[str, Any]:
    try:
        supabase = get_supabase_admin()
        raw = supabase.storage.from_(ANALYTICS_BUCKET).download(_object_path(course_id, lesson_id))
        if not raw:
            return _empty_snapshot()
        data = json.loads(raw.decode("utf-8"))
        if not isinstance(data, dict):
            return _empty_snapshot()
        data.setdefault("sessions", {})
        data.setdefault("buckets", {})
        data.setdefault("skip_forward", {})
        data.setdefault("skip_backward", {})
        data.setdefault("drop_offs", {})
        data.setdefault("daily", {})
        return data
    except Exception:
        return _empty_snapshot()


def save_lesson_watch_snapshot(
    course_id: UUID, lesson_id: UUID, snapshot: dict[str, Any]
) -> None:
    snapshot["updated_at"] = datetime.now(timezone.utc).isoformat()
    payload = json.dumps(snapshot, separators=(",", ":")).encode("utf-8")
    supabase = get_supabase_admin()
    supabase.storage.from_(ANALYTICS_BUCKET).upload(
        _object_path(course_id, lesson_id),
        payload,
        file_options={"content-type": "application/json", "upsert": "true"},
    )


def record_watch_heartbeat_storage(
    course_id: UUID,
    lesson_id: UUID,
    user_id: UUID,
    position_seconds: int,
) -> None:
    snapshot = load_lesson_watch_snapshot(course_id, lesson_id)
    user_key = str(user_id)

    sessions: dict[str, Any] = snapshot["sessions"]
    session = sessions.get(user_key, {"last_position_seconds": 0, "total_watch_seconds": 0})
    last_reported = int(session.get("last_reported_position", position_seconds))
    delta = position_seconds - last_reported

    skip_forward: dict[str, int] = snapshot.setdefault("skip_forward", {})
    skip_backward: dict[str, int] = snapshot.setdefault("skip_backward", {})
    drop_offs: dict[str, int] = snapshot.setdefault("drop_offs", {})

    if delta >= SKIP_FORWARD_THRESHOLD:
        skip_forward[_bucket_key(position_seconds)] = (
            int(skip_forward.get(_bucket_key(position_seconds), 0)) + 1
        )
        drop_offs[_bucket_key(last_reported)] = (
            int(drop_offs.get(_bucket_key(last_reported), 0)) + 1
        )
    elif delta <= SKIP_BACKWARD_THRESHOLD:
        skip_backward[_bucket_key(position_seconds)] = (
            int(skip_backward.get(_bucket_key(position_seconds), 0)) + 1
        )

    session["last_reported_position"] = position_seconds
    session["last_position_seconds"] = max(
        int(session.get("last_position_seconds", 0)), position_seconds
    )
    session["total_watch_seconds"] = int(session.get("total_watch_seconds", 0)) + BUCKET_SIZE_SECONDS
    sessions[user_key] = session

    buckets: dict[str, int] = snapshot["buckets"]
    buckets[_bucket_key(position_seconds)] = (
        int(buckets.get(_bucket_key(position_seconds), 0)) + 1
    )

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    daily: dict[str, Any] = snapshot.setdefault("daily", {})
    day = daily.setdefault(today, {"watch_seconds": 0, "viewers": {}})
    day["watch_seconds"] = int(day.get("watch_seconds", 0)) + BUCKET_SIZE_SECONDS
    viewers: dict[str, int] = day.setdefault("viewers", {})
    viewers[user_key] = int(viewers.get(user_key, 0)) + 1

    save_lesson_watch_snapshot(course_id, lesson_id, snapshot)


def _dict_to_bucket_list(data: dict[str, int]) -> list[dict[str, int]]:
    rows = []
    for key in sorted(data.keys(), key=lambda k: int(k)):
        bucket_index = int(key)
        rows.append(
            {
                "start_seconds": bucket_index * BUCKET_SIZE_SECONDS,
                "view_count": int(data[key]),
            }
        )
    return rows


def parse_watch_metrics(snapshot: dict[str, Any]) -> dict[str, Any]:
    sessions: dict[str, Any] = snapshot.get("sessions") or {}
    buckets: dict[str, int] = snapshot.get("buckets") or {}
    skip_forward: dict[str, int] = snapshot.get("skip_forward") or {}
    skip_backward: dict[str, int] = snapshot.get("skip_backward") or {}
    drop_offs: dict[str, int] = snapshot.get("drop_offs") or {}

    unique_viewers = len(sessions)
    total_watch_seconds = sum(int(s.get("total_watch_seconds", 0)) for s in sessions.values())

    retention = _dict_to_bucket_list(buckets)
    peak_seconds: int | None = None
    peak_count = 0
    for row in retention:
        if row["view_count"] > peak_count:
            peak_count = row["view_count"]
            peak_seconds = row["start_seconds"]

    drop_off_peak: int | None = None
    drop_off_peak_count = 0
    drop_off_list = _dict_to_bucket_list(drop_offs)
    for row in drop_off_list:
        if row["view_count"] > drop_off_peak_count:
            drop_off_peak_count = row["view_count"]
            drop_off_peak = row["start_seconds"]

    return {
        "unique_viewers": unique_viewers,
        "total_watch_seconds": total_watch_seconds,
        "retention": retention,
        "peak_seconds": peak_seconds,
        "skip_forward": _dict_to_bucket_list(skip_forward),
        "skip_backward": _dict_to_bucket_list(skip_backward),
        "drop_offs": drop_off_list,
        "peak_drop_off_seconds": drop_off_peak,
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


def parse_daily_timeseries(
    snapshot: dict[str, Any],
    period: Any,
    period_keys: list[str],
) -> dict[str, dict[str, int]]:
    period_value = period.value if hasattr(period, "value") else str(period)
    daily: dict[str, Any] = snapshot.get("daily") or {}
    result = {k: {"watch_seconds": 0, "unique_viewers": 0} for k in period_keys}

    for day_str, day_data in daily.items():
        key = _daily_date_to_period_key(day_str, period_value)
        if not key or key not in result:
            continue
        result[key]["watch_seconds"] += int(day_data.get("watch_seconds", 0))
        viewers = day_data.get("viewers") or {}
        if isinstance(viewers, dict):
            result[key]["unique_viewers"] += len(viewers)
        else:
            result[key]["unique_viewers"] += int(day_data.get("viewer_count", 0))

    return result
