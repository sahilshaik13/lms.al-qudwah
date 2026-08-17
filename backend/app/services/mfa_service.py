import io
import base64
import secrets
import random
from datetime import datetime, timedelta, timezone

import pyotp
import qrcode
from sqlalchemy.orm import Session
from sqlalchemy import text

from app.core.config import settings


def generate_totp_secret() -> str:
    return pyotp.random_base32()


def get_totp_provisioning_uri(secret: str, email: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(
        name=email,
        issuer_name="lms.al-qudwah",
    )


def generate_qr_data_url(otpauth_url: str) -> str:
    qr = qrcode.make(otpauth_url)
    buffer = io.BytesIO()
    qr.save(buffer, format="PNG")
    encoded = base64.b64encode(buffer.getvalue()).decode("utf-8")
    return f"data:image/png;base64,{encoded}"


def verify_totp(secret: str, code: str) -> bool:
    if not secret or not code:
        return False
    totp = pyotp.TOTP(secret)
    return totp.verify(code, valid_window=1)


def generate_phone_otp() -> str:
    return f"{random.randint(100000, 999999)}"


def store_phone_otp(
    db: Session,
    user_id: str,
    phone_number: str,
    code: str,
    expires_minutes: int = 10,
) -> None:
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=expires_minutes)
    db.execute(
        text(
            """
            INSERT INTO phone_otp_codes (user_id, phone_number, code, expires_at)
            VALUES (:user_id, :phone_number, :code, :expires_at)
            """
        ),
        {
            "user_id": user_id,
            "phone_number": phone_number,
            "code": code,
            "expires_at": expires_at,
        },
    )
    db.commit()


def verify_phone_otp(db: Session, user_id: str, phone_number: str, code: str) -> bool:
    result = db.execute(
        text(
            """
            SELECT id FROM phone_otp_codes
            WHERE user_id = :user_id
              AND phone_number = :phone_number
              AND code = :code
              AND used = FALSE
              AND expires_at > NOW()
            ORDER BY created_at DESC
            LIMIT 1
            """
        ),
        {"user_id": user_id, "phone_number": phone_number, "code": code},
    ).fetchone()

    if not result:
        return False

    db.execute(
        text("UPDATE phone_otp_codes SET used = TRUE WHERE id = :id"),
        {"id": result[0]},
    )
    db.commit()
    return True


def send_phone_otp_via_twilio(phone_number: str, code: str) -> bool:
    if not settings.TWILIO_ACCOUNT_SID or not settings.TWILIO_AUTH_TOKEN:
        print(f"[DEV OTP] Phone {phone_number} code: {code}")
        return True

    if not settings.TWILIO_MESSAGING_SERVICE_SID and not settings.TWILIO_PHONE_NUMBER:
        print(f"[DEV OTP] Twilio sender not configured. Phone {phone_number} code: {code}")
        return True

    try:
        from twilio.rest import Client

        client = Client(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN)
        payload = {
            "body": f"Your lms.al-qudwah verification code is: {code}",
            "to": phone_number,
        }
        if settings.TWILIO_MESSAGING_SERVICE_SID:
            payload["messaging_service_sid"] = settings.TWILIO_MESSAGING_SERVICE_SID
        else:
            payload["from_"] = settings.TWILIO_PHONE_NUMBER

        client.messages.create(**payload)
        return True
    except Exception as exc:
        print(f"[Twilio error] {exc}")
        return False
