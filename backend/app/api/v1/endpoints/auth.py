from fastapi import APIRouter, Depends, Query
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.api.deps import get_current_active_user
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
def login_json(payload: LoginRequest, db: Session = Depends(get_db)):
    access_token, user = login_user(
        db=db,
        email=payload.email,
        method=payload.method,
        password=payload.password,
        totp_code=payload.totp_code,
        phone_otp=payload.phone_otp,
    )
    return Token(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )


@router.post("/login/form", response_model=Token)
def login_form(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    access_token, user = login_user(
        db=db,
        email=form_data.username,
        method=LoginMethod.EMAIL_PASSWORD,
        password=form_data.password,
    )
    return Token(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )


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
