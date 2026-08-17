from uuid import UUID
from datetime import datetime, timezone

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.db.base import get_db
from app.models.user import User
from app.models.user_device_session import UserDeviceSession
from app.services.auth_service import get_user_from_token
from app.services.device_session_service import DEVICE_SESSION_COOKIE

ACCESS_TOKEN_COOKIE = "access_token"


def _extract_token(request: Request) -> str:
    """Cookie-first auth: read the httpOnly access_token cookie, fall back to
    the Authorization: Bearer header (backward compatibility / API clients)."""
    token = request.cookies.get(ACCESS_TOKEN_COOKIE)
    if token:
        return token
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        return auth_header[7:].strip()
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Not authenticated",
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User:
    token = _extract_token(request)
    user = get_user_from_token(db, token)
    raw = request.cookies.get(DEVICE_SESSION_COOKIE)
    if raw:
        try:
            session_id = UUID(raw)
        except ValueError:
            return user
        session = (
            db.query(UserDeviceSession)
            .filter(
                UserDeviceSession.id == session_id,
                UserDeviceSession.user_id == user.id,
            )
            .first()
        )
        if session and session.revoked_at is not None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="This device session was signed out. Please sign in again.",
            )
        if session:
            session.last_seen_at = datetime.now(timezone.utc)
            db.commit()
    return user


def get_current_active_user(current_user: User = Depends(get_current_user)) -> User:
    return current_user


def get_optional_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User | None:
    token = request.cookies.get(ACCESS_TOKEN_COOKIE)
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:].strip()
    if not token:
        return None
    try:
        return get_user_from_token(db, token)
    except HTTPException:
        return None
