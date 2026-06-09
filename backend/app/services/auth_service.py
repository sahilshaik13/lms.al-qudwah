from uuid import UUID
import time

import jwt
from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.supabase import get_supabase_admin, get_supabase_anon
from app.models.user import LoginMethod, User
from app.schemas.auth import (
    LoginMethodInfo,
    LoginMethodsResponse,
    SignUpComplete,
    UserSettingsUpdate,
)
from app.services.mfa_service import (
    generate_phone_otp,
    generate_totp_secret,
    send_phone_otp_via_twilio,
    store_phone_otp,
    verify_phone_otp,
    verify_totp,
)


def _normalize_role(role) -> str:
    if hasattr(role, "value"):
        return role.value
    return str(role)


def _auth_error_message(error: Exception) -> str:
    message = str(error)
    if "already registered" in message.lower() or "already exists" in message.lower():
        return "Email already registered"
    if "invalid login credentials" in message.lower():
        return "Incorrect email or password"
    if "email not confirmed" in message.lower():
        return "Check your email to confirm your account, then sign in"
    return message or "Authentication failed"


def create_supabase_access_token(user_id: str, email: str) -> str:
    if not settings.SUPABASE_JWT_SECRET:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="SUPABASE_JWT_SECRET is not configured",
        )
    now = int(time.time())
    payload = {
        "sub": user_id,
        "email": email,
        "role": "authenticated",
        "aud": "authenticated",
        "iat": now,
        "exp": now + settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    }
    return jwt.encode(payload, settings.SUPABASE_JWT_SECRET, algorithm="HS256")


def _apply_login_method_flags(user: User, data: SignUpComplete | UserSettingsUpdate) -> None:
    user.mfa_totp_enabled = bool(getattr(data, "mfa_totp_enabled", user.mfa_totp_enabled))
    user.mfa_phone_otp_enabled = bool(
        getattr(data, "mfa_phone_otp_enabled", user.mfa_phone_otp_enabled)
    )
    user.login_email_password_enabled = True
    user.login_email_password_totp_enabled = user.mfa_totp_enabled
    user.login_phone_otp_enabled = user.mfa_phone_otp_enabled

    primary = getattr(data, "primary_login_method", None)
    if primary is not None:
        primary_value = primary.value if hasattr(primary, "value") else str(primary)
        user.primary_login_method = primary_value


def _validate_primary_method(user: User) -> None:
    enabled = {m.method.value for m in get_login_methods_for_user(user) if m.enabled}
    if user.primary_login_method not in enabled:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Primary login method must be one of your enabled methods",
        )


def _resolve_email_login_method(user: User) -> LoginMethod | None:
    """Return the single email-based login option shown at sign-in (never both)."""
    has_basic = bool(user.login_email_password_enabled)
    has_totp = bool(user.login_email_password_totp_enabled and user.mfa_totp_enabled)

    if not has_basic and not has_totp:
        return None

    primary = user.primary_login_method

    if primary == LoginMethod.EMAIL_PASSWORD.value:
        return LoginMethod.EMAIL_PASSWORD if has_basic else None

    if primary == LoginMethod.EMAIL_PASSWORD_TOTP.value:
        return LoginMethod.EMAIL_PASSWORD_TOTP if has_totp else None

    # Primary is phone OTP, passkey, etc. — prefer authenticator over plain password when enabled
    if has_totp:
        return LoginMethod.EMAIL_PASSWORD_TOTP
    if has_basic:
        return LoginMethod.EMAIL_PASSWORD
    return None


def get_login_methods_for_user(user: User) -> list[LoginMethodInfo]:
    labels = {
        LoginMethod.EMAIL_PASSWORD.value: "Email & Password",
        LoginMethod.EMAIL_PASSWORD_TOTP.value: "Email, Password & Authenticator",
        LoginMethod.PHONE_OTP.value: "Phone Number OTP",
        LoginMethod.PASSKEY.value: "Passkey (Coming Soon)",
    }

    visible: list[LoginMethodInfo] = []

    email_method = _resolve_email_login_method(user)
    if email_method:
        visible.append(
            LoginMethodInfo(
                method=email_method,
                label=labels[email_method.value],
                enabled=True,
                is_primary=user.primary_login_method == email_method.value,
            )
        )

    if user.login_phone_otp_enabled and user.mfa_phone_otp_enabled:
        visible.append(
            LoginMethodInfo(
                method=LoginMethod.PHONE_OTP,
                label=labels[LoginMethod.PHONE_OTP.value],
                enabled=True,
                is_primary=user.primary_login_method == LoginMethod.PHONE_OTP.value,
            )
        )

    if user.passkey_enabled:
        visible.append(
            LoginMethodInfo(
                method=LoginMethod.PASSKEY,
                label=labels[LoginMethod.PASSKEY.value],
                enabled=True,
                is_primary=user.primary_login_method == LoginMethod.PASSKEY.value,
            )
        )

    visible.sort(key=lambda m: (not m.is_primary, m.label))
    return visible


def get_login_methods(db: Session, email: str) -> LoginMethodsResponse:
    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No account found for this email",
        )
    return LoginMethodsResponse(email=email, methods=get_login_methods_for_user(user))


def ensure_user_profile(
    db: Session,
    auth_user,
    full_name: str | None = None,
    role: str = "student",
    phone_number: str | None = None,
) -> User:
    user_id = UUID(str(auth_user.id))
    profile = db.query(User).filter(User.id == user_id).first()

    metadata = auth_user.user_metadata or {}
    resolved_name = (
        full_name
        or metadata.get("full_name")
        or (auth_user.email.split("@")[0] if auth_user.email else "")
    )

    if profile:
        if full_name and not profile.full_name:
            profile.full_name = full_name
        if phone_number and not profile.phone_number:
            profile.phone_number = phone_number
        db.commit()
        db.refresh(profile)
        return profile

    profile = User(
        id=user_id,
        email=auth_user.email,
        full_name=resolved_name,
        phone_number=phone_number,
        role=_normalize_role(role),
    )
    db.add(profile)
    try:
        db.commit()
        db.refresh(profile)
    except IntegrityError:
        db.rollback()
        profile = db.query(User).filter(User.id == user_id).first()
        if profile:
            return profile
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Could not create user profile",
        )
    return profile


def register_user(db: Session, user_in: SignUpComplete, totp_secret: str | None = None) -> User:
    if user_in.mfa_totp_enabled:
        if not totp_secret or not user_in.totp_code:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Authenticator setup is required when MFA is enabled",
            )
        if not verify_totp(totp_secret, user_in.totp_code):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid authenticator code",
            )

    phone_number = user_in.phone_number.strip() if user_in.phone_number else None
    if user_in.mfa_phone_otp_enabled and not phone_number:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Phone number is required when Phone OTP is enabled",
        )

    supabase = get_supabase_anon()
    try:
        auth_response = supabase.auth.sign_up(
            {
                "email": user_in.email,
                "password": user_in.password,
                "options": {
                    "data": {
                        "full_name": user_in.full_name,
                        "phone_number": user_in.phone_number,
                    }
                },
            }
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=_auth_error_message(exc),
        ) from exc

    if not auth_response.user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Registration failed",
        )

    profile = ensure_user_profile(
        db,
        auth_response.user,
        full_name=user_in.full_name,
        phone_number=phone_number,
    )

    profile.phone_number = phone_number
    _apply_login_method_flags(profile, user_in)
    if user_in.mfa_totp_enabled and totp_secret:
        profile.mfa_totp_secret = totp_secret
    _validate_primary_method(profile)

    db.commit()
    db.refresh(profile)
    return profile


def login_user(
    db: Session,
    email: str,
    method: LoginMethod,
    password: str | None = None,
    totp_code: str | None = None,
    phone_otp: str | None = None,
) -> tuple[str, str | None, User]:
    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
        )

    enabled_methods = {
        m.method.value for m in get_login_methods_for_user(user) if m.enabled
    }
    if method.value not in enabled_methods:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This login method is not enabled for your account. Please use another available method.",
        )

    if method == LoginMethod.PASSKEY:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="Passkey login is coming soon",
        )

    if method == LoginMethod.PHONE_OTP:
        if not phone_otp or not user.phone_number:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Phone OTP code is required",
            )
        if not verify_phone_otp(db, str(user.id), user.phone_number, phone_otp):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired phone OTP",
            )
        token = create_supabase_access_token(str(user.id), user.email)
        return token, None, user

    if not password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password is required for this login method",
        )

    supabase = get_supabase_anon()
    try:
        auth_response = supabase.auth.sign_in_with_password(
            {"email": email, "password": password}
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=_auth_error_message(exc),
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    if not auth_response.session or not auth_response.user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
        )

    if method == LoginMethod.EMAIL_PASSWORD_TOTP:
        if not user.mfa_totp_secret or not totp_code:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Authenticator code is required",
            )
        if not verify_totp(user.mfa_totp_secret, totp_code):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authenticator code",
            )

    profile = ensure_user_profile(db, auth_response.user)
    return (
        auth_response.session.access_token,
        auth_response.session.refresh_token,
        profile,
    )


def refresh_access_token(db: Session, refresh_token: str) -> tuple[str, str, User]:
    """Exchange a Supabase refresh token for a fresh access token."""
    supabase = get_supabase_anon()
    try:
        result = supabase.auth.refresh_session(refresh_token)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        ) from exc

    if not result or not result.session or not result.user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        )

    profile = ensure_user_profile(db, result.user)
    return result.session.access_token, result.session.refresh_token, profile


def send_login_phone_otp(db: Session, email: str) -> str:
    user = db.query(User).filter(User.email == email).first()
    if not user or not user.phone_number:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No phone number on file for this account",
        )
    if not user.login_phone_otp_enabled:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Phone OTP login is not enabled for this account",
        )

    code = generate_phone_otp()
    store_phone_otp(db, str(user.id), user.phone_number, code)
    send_phone_otp_via_twilio(user.phone_number, code)
    return "OTP sent to your phone number"


def update_user_settings(
    db: Session,
    user: User,
    settings_in: UserSettingsUpdate,
    totp_secret: str | None = None,
    totp_code: str | None = None,
) -> User:
    if settings_in.full_name is not None:
        user.full_name = settings_in.full_name
    if settings_in.phone_number is not None:
        user.phone_number = settings_in.phone_number

    if settings_in.mfa_totp_enabled is not None:
        if settings_in.mfa_totp_enabled and totp_secret and totp_code:
            if not verify_totp(totp_secret, totp_code):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid authenticator code",
                )
            user.mfa_totp_secret = totp_secret
        elif not settings_in.mfa_totp_enabled:
            user.mfa_totp_secret = None
        user.mfa_totp_enabled = settings_in.mfa_totp_enabled
        user.login_email_password_totp_enabled = settings_in.mfa_totp_enabled

    if settings_in.mfa_phone_otp_enabled is not None:
        if settings_in.mfa_phone_otp_enabled:
            effective_phone = (
                settings_in.phone_number.strip()
                if settings_in.phone_number and settings_in.phone_number.strip()
                else (user.phone_number or "").strip()
            )
            if not effective_phone:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Phone number is required when Phone OTP is enabled",
                )
        user.mfa_phone_otp_enabled = settings_in.mfa_phone_otp_enabled
        user.login_phone_otp_enabled = settings_in.mfa_phone_otp_enabled

    if settings_in.login_email_password_enabled is not None:
        user.login_email_password_enabled = settings_in.login_email_password_enabled
    if settings_in.login_email_password_totp_enabled is not None:
        user.login_email_password_totp_enabled = (
            settings_in.login_email_password_totp_enabled
        )
    if settings_in.login_phone_otp_enabled is not None:
        user.login_phone_otp_enabled = settings_in.login_phone_otp_enabled
    if settings_in.primary_login_method is not None:
        user.primary_login_method = settings_in.primary_login_method.value

    _validate_primary_method(user)
    db.commit()
    db.refresh(user)
    return user


def get_user_from_token(db: Session, token: str) -> User:
    supabase = get_supabase_admin()
    try:
        auth_response = supabase.auth.get_user(token)
        if auth_response and auth_response.user:
            return ensure_user_profile(db, auth_response.user)
    except Exception:
        pass

    if settings.SUPABASE_JWT_SECRET:
        try:
            payload = jwt.decode(
                token,
                settings.SUPABASE_JWT_SECRET,
                algorithms=["HS256"],
                audience="authenticated",
            )
            user_id = payload.get("sub")
            if user_id:
                user = db.query(User).filter(User.id == UUID(str(user_id))).first()
                if user:
                    return user
        except jwt.PyJWTError:
            pass

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials. Please sign in again.",
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_user_by_email(db: Session, email: str) -> User | None:
    return db.query(User).filter(User.email == email).first()


def request_password_reset(email: str) -> str:
    redirect_to = f"{settings.FRONTEND_URL.rstrip('/')}/auth/reset-password"
    supabase = get_supabase_anon()
    try:
        supabase.auth.reset_password_for_email(
            email,
            {"redirect_to": redirect_to},
        )
    except Exception:
        # Avoid leaking whether the email exists.
        pass
    return (
        "If an account exists for that email, a password reset link has been sent. "
        "Check your inbox and spam folder."
    )


def complete_password_reset(
    password: str,
    access_token: str | None = None,
    refresh_token: str | None = None,
    token_hash: str | None = None,
) -> str:
    if not token_hash and not (access_token and refresh_token):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Reset session is missing. Open the link from your email again.",
        )

    supabase = get_supabase_anon()
    try:
        if token_hash:
            verify_response = supabase.auth.verify_otp(
                {"type": "recovery", "token_hash": token_hash}
            )
            if not verify_response.session:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid or expired reset link. Request a new one.",
                )
        else:
            supabase.auth.set_session(access_token, refresh_token)

        update_response = supabase.auth.update_user({"password": password})
        if not update_response.user:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Could not update password. Request a new reset link.",
            )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=_auth_error_message(exc),
        ) from exc

    return "Password updated successfully. You can sign in with your new password."
