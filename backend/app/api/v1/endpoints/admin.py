import asyncio
import json
from typing import Dict, Any, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.db.base import SessionLocal

from app.api.deps import get_current_active_user
from app.db.base import get_db
from app.models.user import User, UserRole
from app.schemas.archive import (
    ArchiveDetailResponse,
    ArchiveListItem,
    ArchiveListResponse,
    AdminStudentListItem,
    AdminStudentListResponse,
)
from app.schemas.timeseries_analytics import AnalyticsPeriod, TimeseriesResponse, VideoAnalyticsListResponse
from app.services import analytics_cache
from app.schemas.coupon import CouponCreate, CouponListResponse, CouponResponse, CouponUpdate
from app.services.archive_service import (
    archive_and_delete_student,
    get_archive,
    list_active_students,
    list_archives,
)
from app.services.coupon_service import (
    create_coupon,
    delete_coupon,
    list_coupons,
    update_coupon,
)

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


@router.get("/analytics/stream")
async def analytics_stream(
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    instructor_id = current_user.id

    async def event_generator():
        while True:
            db = SessionLocal()
            try:
                payload = analytics_cache.get_admin_analytics_cached(db, instructor_id)
                yield f"data: {json.dumps(payload)}\n\n"
            finally:
                db.close()
            await asyncio.sleep(30)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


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


@router.get("/archives", response_model=ArchiveListResponse)
def get_archives(
    type: Optional[Literal["course", "student"]] = Query(None, alias="type"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    records, total = list_archives(db, archive_type=type, limit=limit, offset=offset)
    deleter_ids = {r.deleted_by for r in records}
    deleters = {
        u.id: u
        for u in db.query(User).filter(User.id.in_(deleter_ids)).all()
    } if deleter_ids else {}

    items = [
        ArchiveListItem(
            id=r.id,
            archive_type=r.archive_type,
            entity_id=r.entity_id,
            title=r.title,
            stats=r.stats or {},
            deleted_at=r.deleted_at,
            deleted_by_id=r.deleted_by,
            deleted_by_name=(deleters.get(r.deleted_by).full_name if deleters.get(r.deleted_by) else None),
        )
        for r in records
    ]
    return ArchiveListResponse(items=items, total=total)


@router.get("/archives/{archive_id}", response_model=ArchiveDetailResponse)
def get_archive_detail(
    archive_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    record = get_archive(db, archive_id)
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Archive not found")

    deleter = db.query(User).filter(User.id == record.deleted_by).first()
    return ArchiveDetailResponse(
        id=record.id,
        archive_type=record.archive_type,
        entity_id=record.entity_id,
        title=record.title,
        stats=record.stats or {},
        deleted_at=record.deleted_at,
        deleted_by_id=record.deleted_by,
        deleted_by_name=deleter.full_name if deleter else None,
        snapshot=record.snapshot or {},
    )


@router.get("/students", response_model=AdminStudentListResponse)
def get_admin_students(
    limit: int = Query(200, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    rows, total = list_active_students(db, limit=limit, offset=offset)
    return AdminStudentListResponse(
        items=[AdminStudentListItem(**row) for row in rows],
        total=total,
    )


@router.delete("/students/{student_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_student(
    student_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    archive_and_delete_student(db, student_id, current_user.id)


@router.get("/coupons", response_model=CouponListResponse)
def get_admin_coupons(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    items = list_coupons(db)
    return CouponListResponse(items=items, total=len(items))


@router.post("/coupons", response_model=CouponResponse, status_code=status.HTTP_201_CREATED)
def create_admin_coupon(
    payload: CouponCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return create_coupon(db, payload)


@router.patch("/coupons/{coupon_id}", response_model=CouponResponse)
def update_admin_coupon(
    coupon_id: UUID,
    payload: CouponUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return update_coupon(db, coupon_id, payload)


@router.delete("/coupons/{coupon_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_admin_coupon(
    coupon_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    delete_coupon(db, coupon_id)
