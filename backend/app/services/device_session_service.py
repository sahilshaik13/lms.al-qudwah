"""Track logged-in devices and validate per-device sessions."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.user_device_session import UserDeviceSession

DEVICE_SESSION_COOKIE = "device_session_id"


def parse_device_label(user_agent: str | None) -> str:
    ua = (user_agent or "").lower()
    if "edg/" in ua:
        browser = "Edge"
    elif "chrome" in ua:
        browser = "Chrome"
    elif "firefox" in ua:
        browser = "Firefox"
    elif "safari" in ua:
        browser = "Safari"
    else:
        browser = "Browser"

    if "windows" in ua:
        os_name = "Windows"
    elif "mac os" in ua or "macintosh" in ua:
        os_name = "macOS"
    elif "android" in ua:
        os_name = "Android"
    elif "iphone" in ua or "ipad" in ua:
        os_name = "iOS"
    elif "linux" in ua:
        os_name = "Linux"
    else:
        os_name = "Unknown"

    return f"{browser} on {os_name}"


def _client_ip(request: Request | None) -> str | None:
    if request is None:
        return None
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    if request.client:
        return request.client.host[:64]
    return None


def set_device_session_cookie(response: Response, session_id: UUID) -> None:
    response.set_cookie(
        key=DEVICE_SESSION_COOKIE,
        value=str(session_id),
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        domain=settings.COOKIE_DOMAIN,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 3600,
        path="/",
    )


def clear_device_session_cookie(response: Response) -> None:
    response.set_cookie(
        key=DEVICE_SESSION_COOKIE,
        value="",
        max_age=0,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        domain=settings.COOKIE_DOMAIN,
        path="/",
    )


def register_device_session(
    db: Session,
    user_id: UUID,
    request: Request | None,
) -> UserDeviceSession:
    now = datetime.now(timezone.utc)
    session = UserDeviceSession(
        id=uuid.uuid4(),
        user_id=user_id,
        device_label=parse_device_label(request.headers.get("user-agent") if request else None),
        user_agent=(request.headers.get("user-agent") if request else None),
        ip_address=_client_ip(request),
        last_seen_at=now,
        created_at=now,
    )
    db.add(session)
    db.flush()
    return session


def ensure_device_session(
    db: Session,
    user_id: UUID,
    session_id: UUID | None,
    request: Request | None,
) -> UserDeviceSession:
    now = datetime.now(timezone.utc)
    if session_id:
        existing = (
            db.query(UserDeviceSession)
            .filter(UserDeviceSession.id == session_id, UserDeviceSession.user_id == user_id)
            .first()
        )
        if existing and existing.revoked_at is None:
            existing.last_seen_at = now
            if request:
                existing.device_label = parse_device_label(request.headers.get("user-agent"))
                existing.user_agent = request.headers.get("user-agent")
                existing.ip_address = _client_ip(request)
            return existing
        if existing and existing.revoked_at is not None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="This device session was signed out. Please sign in again.",
            )
        # Stale or unknown cookie — mint a fresh device session.

    return register_device_session(db, user_id, request)


def validate_device_session(db: Session, user_id: UUID, session_id: UUID | None) -> UserDeviceSession | None:
    """Return the active session, or None if the cookie is absent/unknown.

    Only revoked sessions raise 401 — stale cookies are repaired on /auth/me instead.
    """
    if not session_id:
        return None
    session = (
        db.query(UserDeviceSession)
        .filter(UserDeviceSession.id == session_id, UserDeviceSession.user_id == user_id)
        .first()
    )
    if not session:
        return None
    if session.revoked_at is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="This device session was signed out. Please sign in again.",
        )
    session.last_seen_at = datetime.now(timezone.utc)
    return session


def list_device_sessions(
    db: Session,
    user_id: UUID,
    current_session_id: UUID | None,
) -> list[dict]:
    rows = (
        db.query(UserDeviceSession)
        .filter(UserDeviceSession.user_id == user_id, UserDeviceSession.revoked_at.is_(None))
        .order_by(UserDeviceSession.last_seen_at.desc())
        .all()
    )
    return [
        {
            "id": row.id,
            "device_label": row.device_label,
            "ip_address": row.ip_address,
            "last_seen_at": row.last_seen_at,
            "created_at": row.created_at,
            "is_current": current_session_id is not None and row.id == current_session_id,
        }
        for row in rows
    ]


def revoke_device_session(
    db: Session,
    user_id: UUID,
    target_session_id: UUID,
    current_session_id: UUID | None,
) -> None:
    if current_session_id and target_session_id == current_session_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Use Sign Out to end your current session.",
        )

    session = (
        db.query(UserDeviceSession)
        .filter(UserDeviceSession.id == target_session_id, UserDeviceSession.user_id == user_id)
        .first()
    )
    if not session or session.revoked_at is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device session not found")

    session.revoked_at = datetime.now(timezone.utc)

    from app.services.video_playback_lock_service import release_lock_for_session

    release_lock_for_session(db, user_id, target_session_id)


def revoke_current_device_session(
    db: Session,
    user_id: UUID,
    current_session_id: UUID | None,
) -> None:
    if not current_session_id:
        return
    session = (
        db.query(UserDeviceSession)
        .filter(UserDeviceSession.id == current_session_id, UserDeviceSession.user_id == user_id)
        .first()
    )
    if session and session.revoked_at is None:
        session.revoked_at = datetime.now(timezone.utc)

    from app.services.video_playback_lock_service import release_lock_for_session

    release_lock_for_session(db, user_id, current_session_id)
