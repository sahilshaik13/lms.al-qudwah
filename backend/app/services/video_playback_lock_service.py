"""One active video playback stream per user across devices."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.user_device_session import UserDeviceSession
from app.models.video_playback_lock import VideoPlaybackLock

LOCK_TTL_SECONDS = 20


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _lock_expired(lock: VideoPlaybackLock, now: datetime) -> bool:
    return lock.last_heartbeat_at < now - timedelta(seconds=LOCK_TTL_SECONDS)


def _device_label_for_session(db: Session, session_id: UUID) -> str:
    session = db.query(UserDeviceSession).filter(UserDeviceSession.id == session_id).first()
    return session.device_label if session else "Another device"


def release_lock_for_session(db: Session, user_id: UUID, session_id: UUID | None) -> None:
    if not session_id:
        return
    lock = db.query(VideoPlaybackLock).filter(VideoPlaybackLock.user_id == user_id).first()
    if lock and lock.holder_session_id == session_id:
        db.delete(lock)


def release_lock(db: Session, user_id: UUID, session_id: UUID) -> None:
    release_lock_for_session(db, user_id, session_id)


def claim_lock(
    db: Session,
    user_id: UUID,
    session_id: UUID,
    lesson_id: UUID | None,
) -> dict:
    now = _now()
    lock = db.query(VideoPlaybackLock).filter(VideoPlaybackLock.user_id == user_id).first()

    if lock:
        if lock.holder_session_id == session_id or _lock_expired(lock, now):
            lock.holder_session_id = session_id
            lock.lesson_id = lesson_id
            lock.device_label = _device_label_for_session(db, session_id)
            lock.last_heartbeat_at = now
            return {"allowed": True}

        return {
            "allowed": False,
            "holder_device_label": lock.device_label,
            "message": (
                "This video is being watched on another device. "
                "Close playback there to continue here."
            ),
        }

    lock = VideoPlaybackLock(
        user_id=user_id,
        holder_session_id=session_id,
        lesson_id=lesson_id,
        device_label=_device_label_for_session(db, session_id),
        last_heartbeat_at=now,
        created_at=now,
    )
    db.add(lock)
    return {"allowed": True}


def heartbeat_lock(db: Session, user_id: UUID, session_id: UUID, lesson_id: UUID | None) -> dict:
    now = _now()
    lock = db.query(VideoPlaybackLock).filter(VideoPlaybackLock.user_id == user_id).first()

    if not lock or _lock_expired(lock, now):
        return claim_lock(db, user_id, session_id, lesson_id)

    if lock.holder_session_id != session_id:
        return {
            "allowed": False,
            "holder_device_label": lock.device_label,
            "message": (
                "This video is being watched on another device. "
                "Close playback there to continue here."
            ),
        }

    lock.last_heartbeat_at = now
    if lesson_id:
        lock.lesson_id = lesson_id
    return {"allowed": True}


def get_lock_status(db: Session, user_id: UUID, session_id: UUID) -> dict:
    now = _now()
    lock = db.query(VideoPlaybackLock).filter(VideoPlaybackLock.user_id == user_id).first()
    if not lock or _lock_expired(lock, now):
        return {"allowed": True, "blocked": False, "is_holder": False}

    if lock.holder_session_id == session_id:
        return {"allowed": True, "blocked": False, "is_holder": True, "holder_device_label": lock.device_label}

    return {
        "allowed": False,
        "blocked": True,
        "is_holder": False,
        "holder_device_label": lock.device_label,
        "message": (
            "This video is being watched on another device. "
            "Close playback there to continue here."
        ),
    }
