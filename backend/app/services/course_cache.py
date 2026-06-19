"""Redis cache for public course catalog and instructor course lists."""

from __future__ import annotations

import hashlib
import json
import logging
from typing import Callable, List, Optional, TypeVar
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.redis_client import get_redis
from app.models.course import Course, CourseStatus
from app.schemas.course import CourseListResponse, CoursePublicDetailResponse, WebsiteCourseListItem
from app.services.course_service import (
    get_courses,
    get_instructor_courses,
    get_published_course,
    get_website_courses,
    search_published_courses,
)
from app.services.coupon_service import list_available_coupons_for_course
from app.services.video_service import backfill_lesson_durations_from_bunny, course_to_public_detail

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)
CACHE_PREFIX = "lms:c"


def _key(*parts: str) -> str:
    return f"{CACHE_PREFIX}:{':'.join(parts)}"


def _search_key(query_text: str) -> str:
    normalized = (query_text or "").strip().lower()
    digest = hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:16]
    return _key("published", "search", digest)


def _get_json(key: str) -> Optional[list | dict]:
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


def _set_json(key: str, payload: list | dict, ttl: int) -> None:
    client = get_redis()
    if not client:
        return
    try:
        client.setex(key, ttl, json.dumps(payload, default=str))
    except Exception as exc:
        logger.warning("Redis SET %s failed: %s", key, exc)


def _courses_to_list_payload(courses: List[Course]) -> list[dict]:
    return [
        CourseListResponse.model_validate(course).model_dump(mode="json")
        for course in courses
    ]


def _get_or_set_course_list(
    key: str,
    loader: Callable[[], List[Course]],
) -> List[CourseListResponse]:
    cached = _get_json(key)
    if cached is not None:
        try:
            return [CourseListResponse.model_validate(item) for item in cached]
        except Exception:
            pass

    courses = loader()
    _set_json(key, _courses_to_list_payload(courses), settings.REDIS_CACHE_TTL_SECONDS)
    return [CourseListResponse.model_validate(course) for course in courses]


def _website_courses_to_payload(courses: List[Course]) -> list[dict]:
    return [
        WebsiteCourseListItem.model_validate(course).model_dump(mode="json")
        for course in courses
    ]


def list_published_courses_cached(db: Session) -> List[CourseListResponse]:
    return _get_or_set_course_list(
        _key("published", "list"),
        lambda: get_courses(db, status=CourseStatus.PUBLISHED),
    )


def list_website_courses_cached(db: Session) -> List[WebsiteCourseListItem]:
    key = _key("published", "website")
    cached = _get_json(key)
    if cached is not None:
        try:
            return [WebsiteCourseListItem.model_validate(item) for item in cached]
        except Exception:
            pass

    courses = get_website_courses(db)
    payload = _website_courses_to_payload(courses)
    _set_json(key, payload, settings.REDIS_CACHE_TTL_SECONDS)
    return [WebsiteCourseListItem.model_validate(course) for course in courses]


def search_published_courses_cached(db: Session, query_text: str) -> List[CourseListResponse]:
    return _get_or_set_course_list(
        _search_key(query_text),
        lambda: search_published_courses(db, query_text),
    )


def list_instructor_courses_cached(db: Session, instructor_id: UUID) -> List[CourseListResponse]:
    return _get_or_set_course_list(
        _key("instructor", str(instructor_id), "list"),
        lambda: get_instructor_courses(db, instructor_id),
    )


def get_published_course_detail_cached(
    db: Session, course_id: UUID
) -> Optional[CoursePublicDetailResponse]:
    key = _key("published", "detail", str(course_id))
    cached = _get_json(key)
    if cached is not None:
        try:
            return CoursePublicDetailResponse.model_validate(cached)
        except Exception:
            pass

    course = get_published_course(db, course_id)
    if not course:
        return None

    backfill_lesson_durations_from_bunny(db, course)
    coupons = list_available_coupons_for_course(db, course_id)
    payload = course_to_public_detail(
        course,
        available_coupons=[offer.model_dump() for offer in coupons],
    )
    _set_json(key, payload, settings.REDIS_CACHE_TTL_SECONDS)
    return CoursePublicDetailResponse.model_validate(payload)
