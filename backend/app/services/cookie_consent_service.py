import re
from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.cookie_consent import CookieConsentRecord
from app.models.user import User
from app.schemas.cookie_consent import CookieConsentResponse, CookieConsentUpsert

_DEVICE_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{8,64}$")
CURRENT_CONSENT_VERSION = 1


def _validate_device_id(device_id: str) -> str:
    trimmed = device_id.strip()
    if not _DEVICE_ID_RE.match(trimmed):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid device identifier",
        )
    return trimmed


def get_consent_for_device(db: Session, device_id: str) -> CookieConsentRecord | None:
    device_id = _validate_device_id(device_id)
    return (
        db.query(CookieConsentRecord)
        .filter(CookieConsentRecord.device_id == device_id)
        .first()
    )


def get_consent_for_user(db: Session, user_id: UUID) -> CookieConsentRecord | None:
    return (
        db.query(CookieConsentRecord)
        .filter(CookieConsentRecord.user_id == user_id)
        .order_by(CookieConsentRecord.updated_at.desc())
        .first()
    )


def resolve_consent(
    db: Session,
    device_id: str,
    user: User | None = None,
) -> CookieConsentRecord | None:
    device_id = _validate_device_id(device_id)
    by_device = get_consent_for_device(db, device_id)
    if user is None:
        return by_device

    by_user = get_consent_for_user(db, user.id)
    if by_device and by_user:
        if by_device.id == by_user.id:
            return by_device
        device_ts = by_device.updated_at or datetime.min.replace(tzinfo=timezone.utc)
        user_ts = by_user.updated_at or datetime.min.replace(tzinfo=timezone.utc)
        return by_device if device_ts >= user_ts else by_user
    return by_device or by_user


def upsert_consent(
    db: Session,
    payload: CookieConsentUpsert,
    user: User | None = None,
) -> CookieConsentRecord:
    device_id = _validate_device_id(payload.device_id)
    if payload.version != CURRENT_CONSENT_VERSION:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported consent version",
        )

    record = get_consent_for_device(db, device_id)
    if record is None and user is not None:
        record = get_consent_for_user(db, user.id)

    now = datetime.now(timezone.utc)
    if record is None:
        record = CookieConsentRecord(
            device_id=device_id,
            user_id=user.id if user else None,
            consent_version=payload.version,
            functional=payload.functional,
            analytics=payload.analytics,
            updated_at=now,
        )
        db.add(record)
    else:
        record.device_id = device_id
        record.consent_version = payload.version
        record.functional = payload.functional
        record.analytics = payload.analytics
        record.updated_at = now
        if user is not None:
            record.user_id = user.id

    db.commit()
    db.refresh(record)
    return record


def to_response(record: CookieConsentRecord) -> CookieConsentResponse:
    return CookieConsentResponse(
        device_id=record.device_id,
        version=record.consent_version,
        essential=True,
        functional=bool(record.functional),
        analytics=bool(record.analytics),
        updated_at=record.updated_at,
        user_id=record.user_id,
    )
