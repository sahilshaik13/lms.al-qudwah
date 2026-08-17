"""Redis cache for admin analytics endpoints."""

from __future__ import annotations

import json
import logging
from typing import Any, Callable, Dict, Optional, TypeVar
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.redis_client import get_redis
from app.schemas.lesson_analytics import LessonAnalyticsResponse
from app.schemas.timeseries_analytics import AnalyticsPeriod, TimeseriesResponse, VideoAnalyticsListResponse
from app.services.admin_service import get_admin_analytics
from app.services.admin_timeseries_service import (
    get_course_timeseries,
    get_lesson_timeseries,
    get_overall_timeseries,
    list_video_analytics,
)
from app.services.lesson_analytics_service import get_lesson_analytics

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)
CACHE_PREFIX = "lms:i"


def _key(instructor_id: UUID, *parts: str) -> str:
    return f"{CACHE_PREFIX}:{instructor_id}:{':'.join(parts)}"


def _get_json(key: str) -> Optional[dict]:
    client = get_redis()
    if not client:
        return None
    try:
        raw = client.get(key)
        if not raw:
            return None
        return json.loads(raw)
    except Exception as exc:
        logger.warning("Redis GET %s failed: %s", key, exc)
        return None


def _set_json(key: str, payload: dict, ttl: int) -> None:
    client = get_redis()
    if not client:
        return
    try:
        client.setex(key, ttl, json.dumps(payload, default=str))
    except Exception as exc:
        logger.warning("Redis SET %s failed: %s", key, exc)


def _get_or_set_model(key: str, ttl: int, model_cls: type[T], loader: Callable[[], T]) -> T:
    cached = _get_json(key)
    if cached is not None:
        try:
            return model_cls.model_validate(cached)
        except Exception:
            pass

    result = loader()
    _set_json(key, result.model_dump(mode="json"), ttl)
    return result


def _get_or_set_dict(key: str, ttl: int, loader: Callable[[], Dict[str, Any]]) -> Dict[str, Any]:
    cached = _get_json(key)
    if cached is not None:
        return cached

    result = loader()
    _set_json(key, result, ttl)
    return result


def get_admin_analytics_cached(db: Session, instructor_id: UUID) -> Dict[str, Any]:
    return _get_or_set_dict(
        _key(instructor_id, "summary"),
        settings.REDIS_CACHE_TTL_SECONDS,
        lambda: get_admin_analytics(db, instructor_id),
    )


def get_overall_timeseries_cached(
    db: Session, instructor_id: UUID, period: AnalyticsPeriod
) -> TimeseriesResponse:
    return _get_or_set_model(
        _key(instructor_id, "timeseries", "overall", period.value),
        settings.REDIS_CACHE_TTL_SECONDS,
        TimeseriesResponse,
        lambda: get_overall_timeseries(db, instructor_id, period),
    )


def get_course_timeseries_cached(
    db: Session, instructor_id: UUID, course_id: UUID, period: AnalyticsPeriod
) -> TimeseriesResponse:
    return _get_or_set_model(
        _key(instructor_id, "timeseries", "course", str(course_id), period.value),
        settings.REDIS_CACHE_TTL_SECONDS,
        TimeseriesResponse,
        lambda: get_course_timeseries(db, instructor_id, course_id, period),
    )


def get_lesson_timeseries_cached(
    db: Session,
    instructor_id: UUID,
    course_id: UUID,
    lesson_id: UUID,
    period: AnalyticsPeriod,
) -> TimeseriesResponse:
    return _get_or_set_model(
        _key(instructor_id, "timeseries", "lesson", str(course_id), str(lesson_id), period.value),
        settings.REDIS_CACHE_TTL_LESSON_SECONDS,
        TimeseriesResponse,
        lambda: get_lesson_timeseries(db, instructor_id, course_id, lesson_id, period),
    )


def list_video_analytics_cached(db: Session, instructor_id: UUID) -> VideoAnalyticsListResponse:
    return _get_or_set_model(
        _key(instructor_id, "videos"),
        settings.REDIS_CACHE_TTL_SECONDS,
        VideoAnalyticsListResponse,
        lambda: list_video_analytics(db, instructor_id),
    )


def get_lesson_analytics_cached(
    db: Session, instructor_id: UUID, course_id: UUID, lesson_id: UUID
) -> LessonAnalyticsResponse:
    return _get_or_set_model(
        _key(instructor_id, "lesson", str(course_id), str(lesson_id)),
        settings.REDIS_CACHE_TTL_LESSON_SECONDS,
        LessonAnalyticsResponse,
        lambda: get_lesson_analytics(db, instructor_id, course_id, lesson_id),
    )
