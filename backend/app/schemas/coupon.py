from datetime import datetime
from decimal import Decimal
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel, Field


class CouponCreate(BaseModel):
    code: str = Field(min_length=2, max_length=64)
    discount_type: str = Field(pattern="^(percent|fixed)$")
    discount_val: Decimal = Field(gt=0)
    max_uses: Optional[int] = Field(default=None, ge=1)
    expires_at: Optional[datetime] = None
    course_id: Optional[UUID] = None
    is_active: bool = True
    first_enrollment_only: bool = False


class CouponUpdate(BaseModel):
    discount_type: Optional[str] = Field(default=None, pattern="^(percent|fixed)$")
    discount_val: Optional[Decimal] = Field(default=None, gt=0)
    max_uses: Optional[int] = Field(default=None, ge=1)
    expires_at: Optional[datetime] = None
    course_id: Optional[UUID] = None
    is_active: Optional[bool] = None
    first_enrollment_only: Optional[bool] = None


class CouponResponse(BaseModel):
    id: UUID
    code: str
    discount_type: str
    discount_val: Decimal
    max_uses: Optional[int] = None
    used_count: int
    expires_at: Optional[datetime] = None
    course_id: Optional[UUID] = None
    course_title: Optional[str] = None
    is_active: bool
    first_enrollment_only: bool = False
    created_at: datetime

    class Config:
        from_attributes = True


class CouponListResponse(BaseModel):
    items: List[CouponResponse]
    total: int


class CouponValidateRequest(BaseModel):
    code: str = Field(min_length=2, max_length=64)
    course_id: UUID


class CouponValidateResponse(BaseModel):
    code: str
    discount_type: str
    discount_val: Decimal
    original_price: Decimal
    discount_amount: Decimal
    final_price: Decimal
    covers_full_price: bool


class AvailableCouponOffer(BaseModel):
    code: str
    discount_type: str
    discount_val: Decimal
    discount_label: str
    original_price: Decimal
    discount_amount: Decimal
    final_price: Decimal
    covers_full_price: bool
    first_enrollment_only: bool = False


class AvailableCouponListResponse(BaseModel):
    items: List[AvailableCouponOffer]
