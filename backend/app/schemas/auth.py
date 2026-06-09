from pydantic import BaseModel, EmailStr, Field
from datetime import datetime
from uuid import UUID
from typing import Optional, List
from enum import Enum

from app.models.user import UserRole, LoginMethod


class SignUpStep1(BaseModel):
    full_name: str = Field(min_length=1)
    email: EmailStr
    phone_number: Optional[str] = None
    password: str = Field(min_length=6)


class SignUpStep2(BaseModel):
    mfa_totp_enabled: bool = False
    mfa_phone_otp_enabled: bool = False
    totp_code: Optional[str] = None
    primary_login_method: LoginMethod = LoginMethod.EMAIL_PASSWORD


class SignUpComplete(SignUpStep1, SignUpStep2):
    totp_secret: Optional[str] = None


class UserCreate(BaseModel):
    email: EmailStr
    password: str
    full_name: Optional[str] = None
    role: UserRole = UserRole.STUDENT


class UserResponse(BaseModel):
    id: UUID
    email: EmailStr
    full_name: Optional[str] = None
    phone_number: Optional[str] = None
    role: UserRole
    created_at: datetime
    mfa_totp_enabled: bool = False
    mfa_phone_otp_enabled: bool = False
    login_email_password_enabled: bool = True
    login_email_password_totp_enabled: bool = False
    login_phone_otp_enabled: bool = False
    passkey_enabled: bool = False
    primary_login_method: LoginMethod = LoginMethod.EMAIL_PASSWORD

    class Config:
        from_attributes = True


class UserSettingsUpdate(BaseModel):
    full_name: Optional[str] = None
    phone_number: Optional[str] = None
    mfa_totp_enabled: Optional[bool] = None
    mfa_phone_otp_enabled: Optional[bool] = None
    primary_login_method: Optional[LoginMethod] = None
    login_email_password_enabled: Optional[bool] = None
    login_email_password_totp_enabled: Optional[bool] = None
    login_phone_otp_enabled: Optional[bool] = None


class LoginMethodInfo(BaseModel):
    method: LoginMethod
    label: str
    enabled: bool
    is_primary: bool


class LoginMethodsResponse(BaseModel):
    email: EmailStr
    methods: List[LoginMethodInfo]


class LoginRequest(BaseModel):
    email: EmailStr
    method: LoginMethod
    password: Optional[str] = None
    totp_code: Optional[str] = None
    phone_otp: Optional[str] = None


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class TotpSetupResponse(BaseModel):
    secret: str
    otpauth_url: str
    qr_code_data_url: Optional[str] = None


class PhoneOtpRequest(BaseModel):
    email: EmailStr
    phone_number: Optional[str] = None


class MessageResponse(BaseModel):
    message: str


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    password: str = Field(min_length=6)
    access_token: Optional[str] = None
    refresh_token: Optional[str] = None
    token_hash: Optional[str] = None
