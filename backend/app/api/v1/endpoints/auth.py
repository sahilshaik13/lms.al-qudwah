from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.api.deps import get_current_active_user, ACCESS_TOKEN_COOKIE
from app.core.config import settings
from app.db.base import get_db
from app.models.user import LoginMethod, User
from app.schemas.auth import (
    ForgotPasswordRequest,
    LoginMethodsResponse,
    LoginRequest,
    MessageResponse,
    PhoneOtpRequest,
    ResetPasswordRequest,
    SignUpComplete,
    Token,
    TotpSetupResponse,
    UserResponse,
    UserSettingsUpdate,
)
from app.services.auth_service import (
    complete_password_reset,
    get_login_methods as get_login_methods_svc,
    login_user,
    refresh_access_token,
    register_user,
    request_password_reset,
    send_login_phone_otp,
    update_user_settings,
)
from app.services.mfa_service import (
    generate_qr_data_url,
    generate_totp_secret,
    get_totp_provisioning_uri,
)

router = APIRouter()

REFRESH_TOKEN_COOKIE = "refresh_token"
REFRESH_TOKEN_PATH = "/api/v1/auth"


def _set_auth_cookies(
    response: Response, access_token: str, refresh_token: str | None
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


@router.post("/register", response_model=MessageResponse)
def register(payload: SignUpComplete, db: Session = Depends(get_db)):
    register_user(db=db, user_in=payload, totp_secret=payload.totp_secret)
    return MessageResponse(
        message="Account created successfully. Please sign in with your chosen login method."
    )


@router.get("/login-methods", response_model=LoginMethodsResponse)
def login_methods(email: str = Query(...), db: Session = Depends(get_db)):
    return get_login_methods_svc(db, email)


@router.post("/login", response_model=Token)
def login_json(payload: LoginRequest, response: Response, db: Session = Depends(get_db)):
    access_token, refresh_token, user = login_user(
        db=db,
        email=payload.email,
        method=payload.method,
        password=payload.password,
        totp_code=payload.totp_code,
        phone_otp=payload.phone_otp,
    )
    _set_auth_cookies(response, access_token, refresh_token)
    return Token(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )


@router.post("/login/form", response_model=Token)
def login_form(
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
    _set_auth_cookies(response, access_token, refresh_token)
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
    _set_auth_cookies(response, access_token, new_refresh)
    return Token(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )


@router.post("/logout", response_model=MessageResponse)
def logout(response: Response):
    _clear_auth_cookies(response)
    return MessageResponse(message="Signed out")


@router.post("/send-phone-otp", response_model=MessageResponse)
def send_phone_otp(payload: PhoneOtpRequest, db: Session = Depends(get_db)):
    return MessageResponse(message=send_login_phone_otp(db, payload.email))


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


@router.get("/totp/setup", response_model=TotpSetupResponse)
def totp_setup(email: str = Query(...)):
    secret = generate_totp_secret()
    otpauth_url = get_totp_provisioning_uri(secret, email)
    return TotpSetupResponse(
        secret=secret,
        otpauth_url=otpauth_url,
        qr_code_data_url=generate_qr_data_url(otpauth_url),
    )


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_active_user)):
    return UserResponse.model_validate(current_user)


@router.patch("/settings", response_model=UserResponse)
def update_settings(
    payload: UserSettingsUpdate,
    totp_secret: str | None = Query(default=None),
    totp_code: str | None = Query(default=None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    updated = update_user_settings(
        db, current_user, payload, totp_secret=totp_secret, totp_code=totp_code
    )
    return UserResponse.model_validate(updated)
