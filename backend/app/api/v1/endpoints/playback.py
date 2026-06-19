from uuid import UUID

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.deps import get_current_active_user
from app.db.base import get_db
from app.models.user import User
from app.schemas.auth import (
    DeviceSessionResponse,
    VideoPlaybackClaimRequest,
    VideoPlaybackLockResponse,
)
from app.services.device_session_service import (
    DEVICE_SESSION_COOKIE,
    ensure_device_session,
    validate_device_session,
)
from app.services.video_playback_lock_service import (
    claim_lock,
    get_lock_status,
    heartbeat_lock,
    release_lock,
)

router = APIRouter()


def _parse_session_id(request: Request) -> UUID | None:
    raw = request.cookies.get(DEVICE_SESSION_COOKIE)
    if not raw:
        return None
    try:
        return UUID(raw)
    except ValueError:
        return None


def _require_session_id(request: Request, db: Session, user: User) -> UUID:
    session_id = _parse_session_id(request)
    session = validate_device_session(db, user.id, session_id)
    if session:
        return session.id
    created = ensure_device_session(db, user.id, None, request)
    db.commit()
    return created.id


@router.post("/video-playback/claim", response_model=VideoPlaybackLockResponse)
def claim_video_playback(
    payload: VideoPlaybackClaimRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    session_id = _require_session_id(request, db, current_user)
    result = claim_lock(db, current_user.id, session_id, payload.lesson_id)
    db.commit()
    return VideoPlaybackLockResponse(**result)


@router.post("/video-playback/heartbeat", response_model=VideoPlaybackLockResponse)
def heartbeat_video_playback(
    payload: VideoPlaybackClaimRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    session_id = _require_session_id(request, db, current_user)
    result = heartbeat_lock(db, current_user.id, session_id, payload.lesson_id)
    db.commit()
    return VideoPlaybackLockResponse(**result)


@router.post("/video-playback/release", response_model=VideoPlaybackLockResponse)
def release_video_playback(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    session_id = _parse_session_id(request)
    if session_id:
        release_lock(db, current_user.id, session_id)
        db.commit()
    return VideoPlaybackLockResponse(allowed=True)


@router.get("/video-playback/status", response_model=VideoPlaybackLockResponse)
def video_playback_status(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    session_id = _require_session_id(request, db, current_user)
    result = get_lock_status(db, current_user.id, session_id)
    db.commit()
    return VideoPlaybackLockResponse(**result)
