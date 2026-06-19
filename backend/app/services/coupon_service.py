from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from typing import List, Optional
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from sqlalchemy import or_

from app.models.coupon import Coupon
from app.models.course import Course, CourseStatus
from app.models.enrollment import Enrollment
from app.schemas.coupon import (
    AvailableCouponOffer,
    CouponCreate,
    CouponResponse,
    CouponUpdate,
    CouponValidateResponse,
)
from app.services.course_service import _verify_course_owner, get_course


def _bust_coupon_course_caches(course_id: UUID | None) -> None:
    from app.services.course_cache_invalidate import (
        invalidate_all_published_course_caches,
        invalidate_course_caches,
    )

    if course_id is None:
        invalidate_all_published_course_caches()
        return
    invalidate_course_caches(course_id=course_id)


def _normalize_code(code: str) -> str:
    return code.strip().upper()


def _require_published_course(db: Session, course_id: UUID, *, for_admin_link: bool = False) -> Course:
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    if course.status != CourseStatus.PUBLISHED.value:
        detail = (
            "Coupons can only be linked to published courses"
            if for_admin_link
            else "Coupons can only be applied to published courses"
        )
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)
    return course


def _coupon_response(row: Coupon) -> CouponResponse:
    course_title = row.course.title if getattr(row, "course", None) else None
    return CouponResponse(
        id=row.id,
        code=row.code,
        discount_type=row.discount_type,
        discount_val=row.discount_val,
        max_uses=row.max_uses,
        used_count=row.used_count or 0,
        expires_at=row.expires_at,
        course_id=row.course_id,
        course_title=course_title,
        is_active=row.is_active,
        first_enrollment_only=bool(row.first_enrollment_only),
        created_at=row.created_at,
    )


def list_coupons(db: Session) -> List[CouponResponse]:
    rows = (
        db.query(Coupon)
        .options(joinedload(Coupon.course))
        .order_by(Coupon.created_at.desc())
        .all()
    )
    return [_coupon_response(row) for row in rows]


def create_coupon(db: Session, payload: CouponCreate) -> CouponResponse:
    code = _normalize_code(payload.code)
    existing = db.query(Coupon).filter(Coupon.code == code).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Coupon code already exists")

    if payload.discount_type == "percent" and payload.discount_val > Decimal("100"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Percent discount cannot exceed 100")

    if payload.course_id:
        _require_published_course(db, payload.course_id, for_admin_link=True)

    row = Coupon(
        code=code,
        discount_type=payload.discount_type,
        discount_val=payload.discount_val,
        max_uses=payload.max_uses,
        expires_at=payload.expires_at,
        course_id=payload.course_id,
        is_active=payload.is_active,
        first_enrollment_only=payload.first_enrollment_only,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    _bust_coupon_course_caches(row.course_id)
    return _coupon_response(row)


def update_coupon(db: Session, coupon_id: UUID, payload: CouponUpdate) -> CouponResponse:
    row = db.query(Coupon).options(joinedload(Coupon.course)).filter(Coupon.id == coupon_id).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coupon not found")

    data = payload.model_dump(exclude_unset=True)
    if "discount_type" in data and data["discount_type"] == "percent":
        val = data.get("discount_val", row.discount_val)
        if val > Decimal("100"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Percent discount cannot exceed 100")

    if "course_id" in data and data["course_id"]:
        _require_published_course(db, data["course_id"], for_admin_link=True)

    previous_course_id = row.course_id
    for key, value in data.items():
        setattr(row, key, value)

    db.commit()
    db.refresh(row)
    _bust_coupon_course_caches(row.course_id)
    if previous_course_id != row.course_id:
        _bust_coupon_course_caches(previous_course_id)
    return _coupon_response(row)


def delete_coupon(db: Session, coupon_id: UUID) -> None:
    row = db.query(Coupon).filter(Coupon.id == coupon_id).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coupon not found")
    if (row.used_count or 0) > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete a coupon that has been used",
        )
    course_id = row.course_id
    db.delete(row)
    db.commit()
    _bust_coupon_course_caches(course_id)


def _course_price(course: Course) -> Decimal:
    if course.price is None:
        return Decimal("0")
    return Decimal(str(course.price))


def _discount_label(discount_type: str, discount_val: Decimal) -> str:
    if discount_type == "percent":
        return f"{discount_val}% off"
    return f"${discount_val} off"


def _coupon_is_expired(expires_at: datetime | None, now: datetime) -> bool:
    if not expires_at:
        return False
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    return expires_at < now


def _compute_discount(
    original: Decimal, discount_type: str, discount_val: Decimal
) -> Decimal:
    if original <= 0:
        return Decimal("0")
    if discount_type == "percent":
        amount = (original * discount_val / Decimal("100")).quantize(Decimal("0.01"))
    else:
        amount = min(discount_val, original)
    return amount


def _student_has_prior_enrollment(db: Session, student_id: UUID) -> bool:
    return (
        db.query(Enrollment.id).filter(Enrollment.student_id == student_id).first() is not None
    )


def _get_valid_coupon(
    db: Session, code: str, course_id: UUID, student_id: Optional[UUID] = None
) -> Coupon:
    normalized = _normalize_code(code)
    row = db.query(Coupon).filter(Coupon.code == normalized).first()
    if not row or not row.is_active:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid coupon code")

    now = datetime.now(timezone.utc)
    if _coupon_is_expired(row.expires_at, now):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Coupon has expired")

    if row.max_uses is not None and (row.used_count or 0) >= row.max_uses:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Coupon usage limit reached")

    if row.course_id and row.course_id != course_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Coupon is not valid for this course",
        )

    if row.first_enrollment_only and student_id and _student_has_prior_enrollment(db, student_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This coupon is only valid for your first course enrollment",
        )

    return row


def list_available_coupons_for_course(
    db: Session, course_id: UUID, student_id: Optional[UUID] = None
) -> List[AvailableCouponOffer]:
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    if course.status != CourseStatus.PUBLISHED.value:
        return []

    original = _course_price(course)
    if original <= 0:
        return []

    now = datetime.now(timezone.utc)
    rows = (
        db.query(Coupon)
        .filter(Coupon.is_active.is_(True))
        .filter(or_(Coupon.course_id.is_(None), Coupon.course_id == course_id))
        .order_by(Coupon.created_at.desc())
        .all()
    )

    offers: List[AvailableCouponOffer] = []
    for row in rows:
        if _coupon_is_expired(row.expires_at, now):
            continue
        if row.max_uses is not None and (row.used_count or 0) >= row.max_uses:
            continue
        if row.first_enrollment_only and student_id and _student_has_prior_enrollment(
            db, student_id
        ):
            continue

        discount_amount = _compute_discount(original, row.discount_type, row.discount_val)
        final_price = max(original - discount_amount, Decimal("0"))
        offers.append(
            AvailableCouponOffer(
                code=row.code,
                discount_type=row.discount_type,
                discount_val=row.discount_val,
                discount_label=_discount_label(row.discount_type, row.discount_val),
                original_price=original,
                discount_amount=discount_amount,
                final_price=final_price,
                covers_full_price=final_price <= 0,
                first_enrollment_only=bool(row.first_enrollment_only),
            )
        )

    offers.sort(
        key=lambda offer: (
            0 if offer.covers_full_price else 1,
            -offer.discount_amount,
        )
    )
    return offers


def validate_coupon_for_course(
    db: Session, code: str, course_id: UUID, student_id: Optional[UUID] = None
) -> CouponValidateResponse:
    course = _require_published_course(db, course_id)

    coupon = _get_valid_coupon(db, code, course_id, student_id)
    original = _course_price(course)
    discount_amount = _compute_discount(original, coupon.discount_type, coupon.discount_val)
    final_price = max(original - discount_amount, Decimal("0"))

    return CouponValidateResponse(
        code=coupon.code,
        discount_type=coupon.discount_type,
        discount_val=coupon.discount_val,
        original_price=original,
        discount_amount=discount_amount,
        final_price=final_price,
        covers_full_price=final_price <= 0,
    )


def quote_checkout_price(
    db: Session, course: Course, coupon_code: Optional[str], student_id: UUID
) -> CouponValidateResponse:
    """Price quote for Stripe checkout (supports partial coupons and full price)."""
    original = _course_price(course)
    if original <= 0:
        return CouponValidateResponse(
            code=coupon_code or "",
            discount_type="fixed",
            discount_val=Decimal("0"),
            original_price=original,
            discount_amount=Decimal("0"),
            final_price=Decimal("0"),
            covers_full_price=True,
        )

    if not coupon_code:
        return CouponValidateResponse(
            code="",
            discount_type="fixed",
            discount_val=Decimal("0"),
            original_price=original,
            discount_amount=Decimal("0"),
            final_price=original,
            covers_full_price=False,
        )

    return validate_coupon_for_course(db, coupon_code, course.id, student_id)


def redeem_coupon(
    db: Session, code: str, course_id: UUID, student_id: Optional[UUID] = None
) -> Coupon:
    coupon = _get_valid_coupon(db, code, course_id, student_id)
    coupon.used_count = (coupon.used_count or 0) + 1
    db.flush()
    return coupon


def resolve_enrollment_price(
    db: Session, course: Course, coupon_code: Optional[str], student_id: UUID
) -> tuple[Decimal, Optional[Coupon]]:
    original = _course_price(course)
    if original <= 0:
        return original, None

    if not coupon_code:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Payment required for this course",
        )

    validation = validate_coupon_for_course(db, coupon_code, course.id, student_id)
    if validation.final_price > 0:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail={
                "message": "Payment required for this course",
                "original_price": str(validation.original_price),
                "discount_amount": str(validation.discount_amount),
                "final_price": str(validation.final_price),
                "coupon_code": validation.code,
            },
        )

    coupon = redeem_coupon(db, coupon_code, course.id, student_id)
    return Decimal("0"), coupon
