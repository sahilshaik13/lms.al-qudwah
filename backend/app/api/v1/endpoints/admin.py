from typing import Dict, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_active_user
from app.db.base import get_db
from app.models.user import User, UserRole
from app.schemas.timeseries_analytics import AnalyticsPeriod, TimeseriesResponse, VideoAnalyticsListResponse
from app.services import analytics_cache

router = APIRouter()


def _require_admin(user: User) -> None:
    if user.role != UserRole.ADMIN.value:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")


@router.get("/analytics", response_model=Dict[str, Any])
def get_analytics(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return analytics_cache.get_admin_analytics_cached(db, current_user.id)


@router.get("/analytics/timeseries", response_model=TimeseriesResponse)
def get_analytics_timeseries(
    period: AnalyticsPeriod = Query(AnalyticsPeriod.MONTHLY),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return analytics_cache.get_overall_timeseries_cached(db, current_user.id, period)


@router.get("/analytics/videos", response_model=VideoAnalyticsListResponse)
def get_video_analytics_list(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return analytics_cache.list_video_analytics_cached(db, current_user.id)


@router.get("/analytics/courses/{course_id}/timeseries", response_model=TimeseriesResponse)
def get_course_analytics_timeseries(
    course_id: UUID,
    period: AnalyticsPeriod = Query(AnalyticsPeriod.MONTHLY),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return analytics_cache.get_course_timeseries_cached(db, current_user.id, course_id, period)


@router.get(
    "/analytics/courses/{course_id}/lessons/{lesson_id}/timeseries",
    response_model=TimeseriesResponse,
)
def get_lesson_analytics_timeseries(
    course_id: UUID,
    lesson_id: UUID,
    period: AnalyticsPeriod = Query(AnalyticsPeriod.MONTHLY),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return analytics_cache.get_lesson_timeseries_cached(
        db, current_user.id, course_id, lesson_id, period
    )
