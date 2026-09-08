from __future__ import annotations

import logging
from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP
from typing import Optional
from uuid import UUID

import stripe
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.course import Course, CourseStatus
from app.models.enrollment import Enrollment, EnrollmentStatus
from app.models.payment import Payment, PaymentStatus
from app.services.coupon_service import quote_checkout_price, redeem_coupon
from app.services.enrollment_service import get_student_enrollment_for_course
from app.services.analytics_cache_invalidate import invalidate_for_course

logger = logging.getLogger(__name__)

CURRENCY = "usd"


@dataclass(frozen=True)
class FulfillmentResult:
    enrollment: Enrollment
    created: bool


def _configure_stripe() -> None:
    if not settings.stripe_enabled:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Stripe is not configured",
        )
    stripe.api_key = settings.STRIPE_SECRET_KEY


def _amount_to_cents(amount: Decimal) -> int:
    quantized = amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    cents = int(quantized * 100)
    if cents < 50:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Amount must be at least $0.50",
        )
    return cents


def _get_published_course(db: Session, course_id: UUID) -> Course:
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    if course.status != CourseStatus.PUBLISHED.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Course is not available for enrollment",
        )
    return course


def create_checkout_intent(
    db: Session,
    *,
    student_id: UUID,
    course_id: UUID,
    coupon_code: Optional[str] = None,
) -> dict:
    existing = get_student_enrollment_for_course(db, student_id, course_id)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Already enrolled in this course",
        )

    course = _get_published_course(db, course_id)
    quote = quote_checkout_price(db, course, coupon_code, student_id)

    if quote.covers_full_price:
        return {
            "requires_payment": False,
            "client_secret": None,
            "payment_intent_id": None,
            "amount": quote.final_price,
            "currency": CURRENCY,
            "original_price": quote.original_price,
            "discount_amount": quote.discount_amount,
            "final_price": quote.final_price,
            "coupon_code": quote.code if quote.code else coupon_code,
        }

    if not settings.stripe_enabled:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Payment processing is not available",
        )

    cents = _amount_to_cents(quote.final_price)
    normalized_coupon = (coupon_code or "").strip().upper() or None

    metadata = {
        "course_id": str(course_id),
        "student_id": str(student_id),
        "coupon_code": normalized_coupon or "",
        "original_price": str(quote.original_price),
        "final_price": str(quote.final_price),
    }

    _configure_stripe()
    intent = stripe.PaymentIntent.create(
        amount=cents,
        currency=CURRENCY,
        automatic_payment_methods={"enabled": True},
        metadata=metadata,
        description=f"Course enrollment: {course.title}",
    )

    existing_payment = (
        db.query(Payment)
        .filter(Payment.stripe_payment_intent_id == intent.id)
        .first()
    )
    if not existing_payment:
        db.add(
            Payment(
                student_id=student_id,
                course_id=course_id,
                instructor_id=course.instructor_id,
                course_title_snapshot=course.title,
                stripe_payment_intent_id=intent.id,
                amount=quote.final_price,
                currency=CURRENCY,
                status=PaymentStatus.PENDING.value,
            )
        )
        db.commit()

    return {
        "requires_payment": True,
        "client_secret": intent.client_secret,
        "payment_intent_id": intent.id,
        "amount": quote.final_price,
        "currency": CURRENCY,
        "original_price": quote.original_price,
        "discount_amount": quote.discount_amount,
        "final_price": quote.final_price,
        "coupon_code": normalized_coupon,
    }


def fulfill_paid_enrollment(
    db: Session,
    *,
    payment_intent_id: str,
    student_id: UUID,
) -> FulfillmentResult:
    payment = (
        db.query(Payment)
        .filter(Payment.stripe_payment_intent_id == payment_intent_id)
        .first()
    )
    if payment:
        existing = get_student_enrollment_for_course(db, student_id, payment.course_id)
        if existing:
            if payment.status != PaymentStatus.COMPLETED.value:
                payment.status = PaymentStatus.COMPLETED.value
                db.commit()
            return FulfillmentResult(enrollment=existing, created=False)

    _configure_stripe()
    intent = stripe.PaymentIntent.retrieve(payment_intent_id)

    if intent.status != "succeeded":
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Payment has not been completed",
        )

    meta = intent.metadata or {}
    meta_student = meta.get("student_id")
    meta_course = meta.get("course_id")
    if meta_student and str(student_id) != meta_student:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Payment mismatch")

    course_id = UUID(meta_course) if meta_course else (payment.course_id if payment else None)
    if not course_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payment is missing course information",
        )

    existing = get_student_enrollment_for_course(db, student_id, course_id)
    if existing:
        if payment and payment.status != PaymentStatus.COMPLETED.value:
            payment.status = PaymentStatus.COMPLETED.value
            db.commit()
        return FulfillmentResult(enrollment=existing, created=False)

    course = _get_published_course(db, course_id)
    coupon_code = (meta.get("coupon_code") or "").strip() or None
    quote = quote_checkout_price(db, course, coupon_code, student_id)

    paid_amount = Decimal(str(intent.amount_received or intent.amount)) / Decimal("100")
    expected = quote.final_price.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    if paid_amount < expected:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Payment amount does not match course price",
        )

    coupon = None
    if coupon_code and quote.covers_full_price is False:
        coupon = redeem_coupon(db, coupon_code, course_id, student_id)

    enrollment = Enrollment(
        student_id=student_id,
        course_id=course_id,
        status=EnrollmentStatus.ACTIVE.value,
        coupon_id=coupon.id if coupon else None,
    )
    db.add(enrollment)

    if payment:
        payment.status = PaymentStatus.COMPLETED.value
        payment.amount = paid_amount
        payment.instructor_id = course.instructor_id
        payment.course_title_snapshot = course.title
    else:
        db.add(
            Payment(
                student_id=student_id,
                course_id=course_id,
                instructor_id=course.instructor_id,
                course_title_snapshot=course.title,
                stripe_payment_intent_id=payment_intent_id,
                amount=paid_amount,
                currency=intent.currency or CURRENCY,
                status=PaymentStatus.COMPLETED.value,
            )
        )

    db.commit()
    invalidate_for_course(db, course_id)
    refetched = get_student_enrollment_for_course(db, student_id, course_id)
    return FulfillmentResult(
        enrollment=refetched or enrollment,
        created=True,
    )


def handle_stripe_webhook(db: Session, payload: bytes, signature: str | None) -> None:
    if not settings.stripe_enabled:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Stripe is not configured",
        )
    webhook_secret = (settings.STRIPE_WEBHOOK_SECRET or "").strip()
    if not webhook_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Stripe webhook secret is not configured",
        )
    if not signature:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing signature")

    try:
        event = stripe.Webhook.construct_event(payload, signature, webhook_secret)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid payload")
    except stripe.SignatureVerificationError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid signature")

    if event["type"] != "payment_intent.succeeded":
        return

    intent = event["data"]["object"]
    payment_intent_id = intent.get("id")
    student_id_raw = (intent.get("metadata") or {}).get("student_id")
    if not payment_intent_id or not student_id_raw:
        logger.warning("Stripe webhook missing metadata for intent %s", payment_intent_id)
        return

    try:
        fulfill_paid_enrollment(
            db,
            payment_intent_id=payment_intent_id,
            student_id=UUID(student_id_raw),
        )
    except HTTPException as exc:
        if exc.status_code == status.HTTP_403_FORBIDDEN:
            raise
        logger.exception("Stripe webhook fulfillment failed for %s", payment_intent_id)
