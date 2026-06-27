"""
DEPRECATED: Cookie consent is now handled entirely via browser localStorage.
These endpoints are retained for backwards compatibility but are no longer called
by the frontend. They will be removed in a future release.
"""

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy.orm import Session

from app.api.deps import get_optional_current_user
from app.core.config import settings
from app.db.base import get_db
from app.models.user import User
from app.schemas.cookie_consent import CookieConsentResponse, CookieConsentUpsert
from app.services.cookie_consent_service import resolve_consent, to_response, upsert_consent

router = APIRouter(deprecated=True)

DEVICE_ID_COOKIE = "lms_device_id"
DEVICE_ID_MAX_AGE = 365 * 24 * 3600

DEPRECATION_HEADER = {
    "Deprecation": "true",
    "Sunset": "2026-09-01",
    "Link": '</cookies>; rel="successor-version"',
}


def _device_id_from_request(request: Request, query_device_id: str | None) -> str | None:
    if query_device_id and query_device_id.strip():
        return query_device_id.strip()
    cookie = request.cookies.get(DEVICE_ID_COOKIE)
    return cookie.strip() if cookie else None


def _set_device_cookie(response: Response, device_id: str) -> None:
    response.set_cookie(
        key=DEVICE_ID_COOKIE,
        value=device_id,
        max_age=DEVICE_ID_MAX_AGE,
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        domain=settings.COOKIE_DOMAIN,
        path="/",
    )


@router.get("", response_model=CookieConsentResponse | None, deprecated=True)
def get_cookie_consent(
    request: Request,
    response: Response,
    device_id: str | None = Query(default=None, max_length=64),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
):
    for key, val in DEPRECATION_HEADER.items():
        response.headers[key] = val

    resolved_id = _device_id_from_request(request, device_id)
    if not resolved_id:
        return None

    record = resolve_consent(db, resolved_id, current_user)
    if record is None or record.consent_version != 1:
        return None
    return to_response(record)


@router.put("", response_model=CookieConsentResponse, deprecated=True)
def save_cookie_consent(
    payload: CookieConsentUpsert,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
):
    for key, val in DEPRECATION_HEADER.items():
        response.headers[key] = val

    record = upsert_consent(db, payload, current_user)
    _set_device_cookie(response, record.device_id)
    return to_response(record)
