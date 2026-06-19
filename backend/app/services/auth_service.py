from functools import lru_cache
from uuid import UUID
import time

import jwt
from fastapi import HTTPException, status
from jwt import PyJWKClient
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


def get_login_methods_for_user(user: User) -> list[LoginMethodInfo]:
    _ = user
    return [
        LoginMethodInfo(
            method=LoginMethod.EMAIL_PASSWORD,
            label="Email & Password",
            enabled=True,
            is_primary=True,
        )
    ]


def get_login_methods(db: Session, email: str) -> LoginMethodsResponse:
    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No account found for this email",
        )
    return LoginMethodsResponse(email=email, methods=get_login_methods_for_user(user))


def _oauth_avatar_url(metadata: dict | None) -> str | None:
    if not metadata:
        return None
    for key in ("avatar_url", "picture"):
        value = metadata.get(key)
        if isinstance(value, str):
            trimmed = value.strip()
            if trimmed.startswith("https://"):
                return trimmed
    return None


def _sync_oauth_avatar(profile: User, metadata: dict | None) -> None:
    """Persist Google/OAuth photo URL when the user has no custom SVG upload."""
    if profile.profile_picture_svg:
        return
    url = _oauth_avatar_url(metadata)
    if url:
        profile.profile_picture_url = url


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
        _sync_oauth_avatar(profile, metadata)
        db.commit()
        db.refresh(profile)
        return profile

    profile = User(
        id=user_id,
        email=auth_user.email,
        full_name=resolved_name,
        phone_number=phone_number,
        role=_normalize_role(role),
        profile_picture_url=_oauth_avatar_url(metadata),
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


def _apply_email_password_only(user: User) -> None:
    user.mfa_totp_enabled = False
    user.mfa_phone_otp_enabled = False
    user.mfa_totp_secret = None
    user.login_email_password_enabled = True
    user.login_email_password_totp_enabled = False
    user.login_phone_otp_enabled = False
    user.primary_login_method = LoginMethod.EMAIL_PASSWORD.value


def register_user(db: Session, user_in: SignUpComplete, totp_secret: str | None = None) -> User:
    _ = totp_secret
    phone_number = user_in.phone_number.strip() if user_in.phone_number else None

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
    _apply_email_password_only(profile)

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
    _ = (method, totp_code, phone_otp)
    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
        )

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

    profile = ensure_user_profile(db, auth_response.user)
    _apply_email_password_only(profile)
    from app.services.learning_activity_service import record_student_login

    record_student_login(db, profile.id)
    db.commit()
    return (
        auth_response.session.access_token,
        auth_response.session.refresh_token,
        profile,
    )


def complete_oauth_login(
    db: Session, access_token: str, refresh_token: str
) -> tuple[str, str, User]:
    """Exchange Supabase OAuth tokens (Google, etc.) for an app session."""
    supabase = get_supabase_anon()
    try:
        session_response = supabase.auth.set_session(access_token, refresh_token)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=_auth_error_message(exc),
        ) from exc

    if not session_response.session or not session_response.user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="OAuth sign-in failed. Please try again.",
        )

    profile = ensure_user_profile(db, session_response.user)
    from app.services.learning_activity_service import record_student_login

    record_student_login(db, profile.id)
    db.commit()
    return (
        session_response.session.access_token,
        session_response.session.refresh_token,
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


def _validate_profile_picture_svg(value: str | None) -> None:
    if value is None:
        return
    trimmed = value.strip()
    if not trimmed:
        return
    if len(trimmed) > 512_000:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Profile picture is too large",
        )
    lowered = trimmed.lower()
    if not lowered.startswith("<svg"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Profile picture must be valid SVG",
        )
    forbidden = ("<script", "javascript:", "onload=", "onerror=", "<foreignobject")
    if any(token in lowered for token in forbidden):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Profile picture contains disallowed content",
        )


def update_user_settings(
    db: Session,
    user: User,
    settings_in: UserSettingsUpdate,
    totp_secret: str | None = None,
    totp_code: str | None = None,
) -> User:
    _ = (totp_secret, totp_code)
    if settings_in.full_name is not None:
        user.full_name = settings_in.full_name
    if settings_in.phone_number is not None:
        user.phone_number = settings_in.phone_number
    if "profile_picture_svg" in settings_in.model_fields_set:
        if settings_in.profile_picture_svg is None or not settings_in.profile_picture_svg.strip():
            user.profile_picture_svg = None
        else:
            _validate_profile_picture_svg(settings_in.profile_picture_svg)
            user.profile_picture_svg = settings_in.profile_picture_svg.strip()

    _apply_email_password_only(user)
    db.commit()
    db.refresh(user)
    return user


@lru_cache
def _supabase_jwks_client() -> PyJWKClient:
    jwks_url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/.well-known/jwks.json"
    return PyJWKClient(jwks_url)


def _decode_supabase_access_token(token: str) -> dict | None:
    """Verify Supabase access JWT locally (ES256 via JWKS, legacy HS256)."""
    try:
        header = jwt.get_unverified_header(token)
        alg = header.get("alg")
        if alg in ("ES256", "RS256") and header.get("kid"):
            signing_key = _supabase_jwks_client().get_signing_key_from_jwt(token)
            return jwt.decode(
                token,
                signing_key.key,
                algorithms=[alg],
                audience="authenticated",
            )
    except jwt.PyJWTError:
        pass

    if settings.SUPABASE_JWT_SECRET:
        try:
            return jwt.decode(
                token,
                settings.SUPABASE_JWT_SECRET,
                algorithms=["HS256"],
                audience="authenticated",
            )
        except jwt.PyJWTError:
            pass
    return None


def _user_from_token_payload(db: Session, payload: dict) -> User | None:
    user_id = payload.get("sub")
    if not user_id:
        return None
    return db.query(User).filter(User.id == UUID(str(user_id))).first()


def get_user_from_token(db: Session, token: str) -> User:
    # --- Fast path: verify JWT signature locally (no network round-trip) ---
    payload = _decode_supabase_access_token(token)
    if payload:
        user = _user_from_token_payload(db, payload)
        if user:
            return user

    # --- Slow fallback: ask Supabase to validate (handles revoked tokens /
    #     tokens whose signing key we don't have locally yet) ---
    supabase = get_supabase_admin()
    try:
        auth_response = supabase.auth.get_user(token)
        if auth_response and auth_response.user:
            return ensure_user_profile(db, auth_response.user)
    except Exception:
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
