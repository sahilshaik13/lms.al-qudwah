from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.api.deps import get_current_active_user, get_optional_current_user, ACCESS_TOKEN_COOKIE
from app.core.config import settings
from app.db.base import get_db
from app.models.user import LoginMethod, User
from app.schemas.auth import (
    DeviceSessionResponse,
    ForgotPasswordRequest,
    LoginMethodsResponse,
    LoginRequest,
    OAuthCallbackRequest,
    MessageResponse,
    RealtimeTokenResponse,
    ResetPasswordRequest,
    SessionResponse,
    SignUpComplete,
    Token,
    UserResponse,
    UserSettingsUpdate,
)
from app.services.auth_service import (
    complete_password_reset,
    create_supabase_access_token,
    get_login_methods as get_login_methods_svc,
    complete_oauth_login,
    login_user,
    refresh_access_token,
    register_user,
    request_password_reset,
    update_user_settings,
)
from app.services.device_session_service import (
    DEVICE_SESSION_COOKIE,
    clear_device_session_cookie,
    ensure_device_session,
    list_device_sessions,
    register_device_session,
    revoke_current_device_session,
    revoke_device_session,
    set_device_session_cookie,
)

router = APIRouter()

REFRESH_TOKEN_COOKIE = "refresh_token"
USER_ROLE_COOKIE = "user_role"
# Root path so the refresh cookie is sent on all /api/v1/* requests (incl. Next.js proxy).
REFRESH_TOKEN_PATH = "/"


def _set_auth_cookies(
    response: Response,
    access_token: str,
    refresh_token: str | None,
    *,
    user_role: str | None = None,
) -> None:
    response.set_cookie(
        key=ACCESS_TOKEN_COOKIE,
        value=access_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        domain=settings.COOKIE_DOMAIN,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        path="/",
    )
    if refresh_token:
        response.set_cookie(
            key=REFRESH_TOKEN_COOKIE,
            value=refresh_token,
            httponly=True,
            secure=settings.COOKIE_SECURE,
            samesite=settings.COOKIE_SAMESITE,
            domain=settings.COOKIE_DOMAIN,
            max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 3600,
            path=REFRESH_TOKEN_PATH,
        )
    if user_role:
        response.set_cookie(
            key=USER_ROLE_COOKIE,
            value=user_role,
            httponly=True,
            secure=settings.COOKIE_SECURE,
            samesite=settings.COOKIE_SAMESITE,
            domain=settings.COOKIE_DOMAIN,
            max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 3600,
            path="/",
        )


def _clear_auth_cookies(response: Response) -> None:
    response.set_cookie(
        key=ACCESS_TOKEN_COOKIE,
        value="",
        max_age=0,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        domain=settings.COOKIE_DOMAIN,
        path="/",
    )
    response.set_cookie(
        key=REFRESH_TOKEN_COOKIE,
        value="",
        max_age=0,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        domain=settings.COOKIE_DOMAIN,
        path=REFRESH_TOKEN_PATH,
    )
    response.set_cookie(
        key=USER_ROLE_COOKIE,
        value="",
        max_age=0,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        domain=settings.COOKIE_DOMAIN,
        path="/",
    )
    clear_device_session_cookie(response)


def _parse_device_session_id(request: Request):
    from uuid import UUID

    raw = request.cookies.get(DEVICE_SESSION_COOKIE)
    if not raw:
        return None
    try:
        return UUID(raw)
    except ValueError:
        return None


def _attach_device_session(
    response: Response,
    db: Session,
    user: User,
    request: Request,
) -> None:
    device_session = register_device_session(db, user.id, request)
    db.commit()
    set_device_session_cookie(response, device_session.id)


def _finalize_authenticated_session(
    request: Request,
    response: Response,
    db: Session,
    user: User,
) -> UserResponse:
    if user.role == "student":
        from app.services.learning_activity_service import touch_student_session_today

        touch_student_session_today(db, user.id)
    session_id = _parse_device_session_id(request)
    device_session = ensure_device_session(db, user.id, session_id, request)
    db.commit()
    if session_id != device_session.id:
        set_device_session_cookie(response, device_session.id)
    return UserResponse.model_validate(user)


@router.get("/session", response_model=SessionResponse)
def get_session(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """Resolve the current session without 401 for signed-out visitors.

    Silently refreshes an expired access token when a valid refresh cookie exists.
    """
    user = get_optional_current_user(request, db)
    if user:
        return SessionResponse(
            authenticated=True,
            user=_finalize_authenticated_session(request, response, db, user),
        )

    refresh_token = request.cookies.get(REFRESH_TOKEN_COOKIE)
    if not refresh_token:
        return SessionResponse(authenticated=False, user=None)

    try:
        access_token, new_refresh, user = refresh_access_token(db, refresh_token)
    except Exception:
        _clear_auth_cookies(response)
        return SessionResponse(authenticated=False, user=None)

    _set_auth_cookies(
        response, access_token, new_refresh, user_role=str(user.role)
    )
    session_id = _parse_device_session_id(request)
    device_session = ensure_device_session(db, user.id, session_id, request)
    db.commit()
    set_device_session_cookie(response, device_session.id)
    return SessionResponse(
        authenticated=True,
        user=_finalize_authenticated_session(request, response, db, user),
    )


@router.post("/register", response_model=MessageResponse)
def register(payload: SignUpComplete, db: Session = Depends(get_db)):
    register_user(db=db, user_in=payload, totp_secret=payload.totp_secret)
    return MessageResponse(
        message="Account created successfully. Please sign in with your email and password."
    )


@router.get("/login-methods", response_model=LoginMethodsResponse)
def login_methods(email: str = Query(...), db: Session = Depends(get_db)):
    return get_login_methods_svc(db, email)


@router.post("/login", response_model=Token)
def login_json(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    access_token, refresh_token, user = login_user(
        db=db,
        email=payload.email,
        method=payload.method,
        password=payload.password,
        totp_code=payload.totp_code,
        phone_otp=payload.phone_otp,
    )
    _set_auth_cookies(
        response, access_token, refresh_token, user_role=str(user.role)
    )
    _attach_device_session(response, db, user, request)
    return Token(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )


@router.post("/login/form", response_model=Token)
def login_form(
    request: Request,
    response: Response,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    access_token, refresh_token, user = login_user(
        db=db,
        email=form_data.username,
        method=LoginMethod.EMAIL_PASSWORD,
        password=form_data.password,
    )
    _set_auth_cookies(
        response, access_token, refresh_token, user_role=str(user.role)
    )
    _attach_device_session(response, db, user, request)
    return Token(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )


@router.post("/oauth/callback", response_model=Token)
def oauth_callback(
    payload: OAuthCallbackRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """Set httpOnly cookies after Supabase OAuth (e.g. Google) completes in the browser."""
    access_token, refresh_token, user = complete_oauth_login(
        db, payload.access_token, payload.refresh_token
    )
    _set_auth_cookies(
        response, access_token, refresh_token, user_role=str(user.role)
    )
    _attach_device_session(response, db, user, request)
    return Token(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )


@router.post("/refresh", response_model=Token)
def refresh_session(request: Request, response: Response, db: Session = Depends(get_db)):
    refresh_token = request.cookies.get(REFRESH_TOKEN_COOKIE)
    if not refresh_token:
        _clear_auth_cookies(response)
        from fastapi import HTTPException, status as http_status

        raise HTTPException(
            status_code=http_status.HTTP_401_UNAUTHORIZED,
            detail="No refresh token. Please sign in again.",
        )
    access_token, new_refresh, user = refresh_access_token(db, refresh_token)
    _set_auth_cookies(
        response, access_token, new_refresh, user_role=str(user.role)
    )
    session_id = _parse_device_session_id(request)
    device_session = ensure_device_session(db, user.id, session_id, request)
    db.commit()
    set_device_session_cookie(response, device_session.id)
    return Token(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )


@router.post("/logout", response_model=MessageResponse)
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    user = get_optional_current_user(request, db)
    if user:
        revoke_current_device_session(db, user.id, _parse_device_session_id(request))
        db.commit()
    _clear_auth_cookies(response)
    return MessageResponse(message="Signed out")


@router.post("/forgot-password", response_model=MessageResponse)
def forgot_password(payload: ForgotPasswordRequest):
    return MessageResponse(message=request_password_reset(payload.email))


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(payload: ResetPasswordRequest):
    return MessageResponse(
        message=complete_password_reset(
            password=payload.password,
            access_token=payload.access_token,
            refresh_token=payload.refresh_token,
            token_hash=payload.token_hash,
        )
    )


@router.get("/me", response_model=UserResponse)
def get_me(
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    return _finalize_authenticated_session(request, response, db, current_user)


@router.get("/realtime-token", response_model=RealtimeTokenResponse)
def get_realtime_token(current_user: User = Depends(get_current_active_user)):
    """Mint a Supabase-compatible JWT so the browser can subscribe to Realtime (cookie auth)."""
    token = create_supabase_access_token(str(current_user.id), current_user.email)
    return RealtimeTokenResponse(
        access_token=token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


@router.patch("/settings", response_model=UserResponse)
def update_settings(
    payload: UserSettingsUpdate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    updated = update_user_settings(db, current_user, payload)
    return UserResponse.model_validate(updated)


@router.get("/sessions", response_model=list[DeviceSessionResponse])
def list_sessions(
    request: Request,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    sessions = list_device_sessions(db, current_user.id, _parse_device_session_id(request))
    db.commit()
    return [DeviceSessionResponse.model_validate(item) for item in sessions]


@router.delete("/sessions/{session_id}", response_model=MessageResponse)
def revoke_session(
    session_id: str,
    request: Request,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    from uuid import UUID

    revoke_device_session(
        db,
        current_user.id,
        UUID(session_id),
        _parse_device_session_id(request),
    )
    db.commit()
    return MessageResponse(message="Device signed out")
