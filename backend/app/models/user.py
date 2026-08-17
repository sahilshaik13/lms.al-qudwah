import enum
import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, Column, DateTime, String, Text
from sqlalchemy.dialects.postgresql import UUID

from app.db.base import Base


class UserRole(str, enum.Enum):
    STUDENT = "student"
    ADMIN = "admin"


class LoginMethod(str, enum.Enum):
    EMAIL_PASSWORD = "email_password"
    EMAIL_PASSWORD_TOTP = "email_password_totp"
    PHONE_OTP = "phone_otp"
    PASSKEY = "passkey"


class User(Base):
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String, unique=True, index=True, nullable=False)
    full_name = Column(String, nullable=True)
    phone_number = Column(String, nullable=True, index=True)
    profile_picture_svg = Column(Text, nullable=True)
    profile_picture_url = Column(Text, nullable=True)
    role = Column(String, default="student")
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    # MFA
    mfa_totp_enabled = Column(Boolean, default=False)
    mfa_totp_secret = Column(String, nullable=True)
    mfa_phone_otp_enabled = Column(Boolean, default=False)

    # Login methods (user-enabled)
    login_email_password_enabled = Column(Boolean, default=True)
    login_email_password_totp_enabled = Column(Boolean, default=False)
    login_phone_otp_enabled = Column(Boolean, default=False)
    passkey_enabled = Column(Boolean, default=False)

    primary_login_method = Column(String, default=LoginMethod.EMAIL_PASSWORD.value)
