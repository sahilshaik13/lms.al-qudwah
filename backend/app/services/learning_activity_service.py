"""Daily learning activity for student heatmap (login + completion snapshot)."""

from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import List, Optional
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.enrollment import Enrollment
from app.models.learning_activity import LearningActivity


def overall_completion_percentage(db: Session, student_id: UUID) -> float:
    """Average progress_percentage across all enrollments (0 if none)."""
    row = (
        db.query(func.avg(Enrollment.progress_percentage))
        .filter(Enrollment.student_id == student_id)
        .scalar()
    )
    if row is None:
        return 0.0
    return round(float(row), 2)


def is_active_day(act: Optional[LearningActivity]) -> bool:
    """Any learning signal counts as an active day (not password login only)."""
    if not act:
        return False
    return (
        int(act.login_count or 0) > 0
        or int(act.minutes_watched or 0) > 0
        or int(act.lessons_completed or 0) > 0
        or int(act.quizzes_passed or 0) > 0
    )


def completion_to_level(active: bool, completion_pct: float) -> int:
    """Map active day + completion to GitHub-style levels 0–4."""
    if not active:
        return 0
    if completion_pct <= 0:
        return 1
    if completion_pct < 34:
        return 2
    if completion_pct < 67:
        return 3
    return 4


def _upsert_today_activity(
    db: Session,
    student_id: UUID,
    *,
    add_login: bool = False,
    add_lesson: bool = False,
    add_quiz: bool = False,
    minutes_watched: Optional[int] = None,
) -> None:
    """Upsert today's learning_activity row with optional increments."""
    today = date.today()
    pct = overall_completion_percentage(db, student_id)
    values: dict = {
        "id": uuid.uuid4(),
        "student_id": student_id,
        "activity_date": today,
        "login_count": 1 if add_login else 0,
        "lessons_completed": 1 if add_lesson else 0,
        "quizzes_passed": 1 if add_quiz else 0,
        "minutes_watched": minutes_watched or 0,
        "completion_percentage": Decimal(str(pct)),
    }
    update_set: dict = {
        "completion_percentage": Decimal(str(pct)),
        "updated_at": datetime.now(timezone.utc),
    }
    if add_login:
        update_set["login_count"] = LearningActivity.login_count + 1
    if add_lesson:
        update_set["lessons_completed"] = LearningActivity.lessons_completed + 1
    if add_quiz:
        update_set["quizzes_passed"] = LearningActivity.quizzes_passed + 1
    if minutes_watched is not None:
        update_set["minutes_watched"] = func.greatest(
            LearningActivity.minutes_watched, minutes_watched
        )

    stmt = insert(LearningActivity).values(**values).on_conflict_do_update(
        index_elements=["student_id", "activity_date"],
        set_=update_set,
    )
    db.execute(stmt)


def record_watch_minutes(db: Session, student_id: UUID, position_seconds: int = 0) -> None:
    """Track peak watch depth (minutes) on today's activity row."""
    minute_mark = max(0, int(position_seconds) // 60)
    _upsert_today_activity(db, student_id, minutes_watched=minute_mark)


def record_student_login(db: Session, student_id: UUID) -> None:
    """Upsert today's row: increment login_count and snapshot overall completion."""
    _upsert_today_activity(db, student_id, add_login=True)


def touch_student_session_today(db: Session, student_id: UUID) -> None:
    """Mark today active on app session (/auth/me) without inflating login_count."""
    today = date.today()
    pct = overall_completion_percentage(db, student_id)
    stmt = (
        insert(LearningActivity)
        .values(
            id=uuid.uuid4(),
            student_id=student_id,
            activity_date=today,
            login_count=1,
            completion_percentage=Decimal(str(pct)),
        )
        .on_conflict_do_update(
            index_elements=["student_id", "activity_date"],
            set_={
                "login_count": func.greatest(LearningActivity.login_count, 1),
                "completion_percentage": Decimal(str(pct)),
                "updated_at": datetime.now(timezone.utc),
            },
        )
    )
    db.execute(stmt)


def record_lesson_completed_today(db: Session, student_id: UUID) -> None:
    """Increment today's lesson completion count for the heatmap."""
    _upsert_today_activity(db, student_id, add_lesson=True)


def update_today_completion_snapshot(db: Session, student_id: UUID) -> None:
    """Refresh completion % for today when the student has any activity today."""
    today = date.today()
    row = (
        db.query(LearningActivity)
        .filter(
            LearningActivity.student_id == student_id,
            LearningActivity.activity_date == today,
        )
        .first()
    )
    if not row or not is_active_day(row):
        return
    row.completion_percentage = Decimal(str(overall_completion_percentage(db, student_id)))
    row.updated_at = datetime.now(timezone.utc)


def earliest_enrollment_date(db: Session, student_id: UUID) -> Optional[date]:
    row = (
        db.query(func.min(Enrollment.enrollment_date))
        .filter(Enrollment.student_id == student_id)
        .scalar()
    )
    if not row:
        return None
    if isinstance(row, datetime):
        return row.date()
    return row


def get_student_heatmap(db: Session, student_id: UUID) -> dict:
    """Build day-by-day heatmap from first enrollment through today."""
    start = earliest_enrollment_date(db, student_id)
    today = date.today()
    overall = overall_completion_percentage(db, student_id)

    if not start:
        return {
            "start_date": None,
            "end_date": today,
            "overall_completion_pct": overall,
            "days": [],
        }

    if start > today:
        start = today

    activities: List[LearningActivity] = (
        db.query(LearningActivity)
        .filter(
            LearningActivity.student_id == student_id,
            LearningActivity.activity_date >= start,
            LearningActivity.activity_date <= today,
        )
        .all()
    )
    by_date = {a.activity_date: a for a in activities}

    days = []
    cursor = start
    while cursor <= today:
        act = by_date.get(cursor)
        active = is_active_day(act)
        completion = float(act.completion_percentage or 0) if act and active else 0.0
        if active and completion <= 0 and overall > 0:
            completion = overall
        days.append(
            {
                "date": cursor,
                "logged_in": active,
                "completion_pct": completion,
                "level": completion_to_level(active, completion),
            }
        )
        cursor = date.fromordinal(cursor.toordinal() + 1)

    return {
        "start_date": start,
        "end_date": today,
        "overall_completion_pct": overall,
        "days": days,
    }


def _active_dates(db: Session, student_id: UUID) -> set[date]:
    rows = db.query(LearningActivity).filter(LearningActivity.student_id == student_id).all()
    return {row.activity_date for row in rows if is_active_day(row)}


def get_learning_streak(db: Session, student_id: UUID) -> dict:
    """Consecutive active learning days ending today or yesterday."""
    active = _active_dates(db, student_id)
    today = date.today()
    active_today = today in active

    if not active:
        return {"current_streak": 0, "active_today": False, "longest_streak": 0}

    cursor = today if active_today else today - timedelta(days=1)
    current = 0
    while cursor in active:
        current += 1
        cursor -= timedelta(days=1)

    longest = 0
    run = 0
    for day in sorted(active):
        if not run:
            run = 1
            prev = day
            continue
        if day.toordinal() == prev.toordinal() + 1:
            run += 1
        else:
            longest = max(longest, run)
            run = 1
        prev = day
    longest = max(longest, run)

    return {
        "current_streak": current,
        "active_today": active_today,
        "longest_streak": longest,
    }
