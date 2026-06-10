from decimal import Decimal
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, Field


class CheckoutCreateRequest(BaseModel):
    course_id: UUID
    coupon_code: Optional[str] = None


class CheckoutQuoteResponse(BaseModel):
    original_price: Decimal
    discount_amount: Decimal = Decimal("0")
    final_price: Decimal
    coupon_code: Optional[str] = None
    covers_full_price: bool = False


class CheckoutIntentResponse(BaseModel):
    requires_payment: bool
    client_secret: Optional[str] = None
    payment_intent_id: Optional[str] = None
    amount: Decimal
    currency: str = "usd"
    original_price: Decimal
    discount_amount: Decimal = Decimal("0")
    final_price: Decimal
    coupon_code: Optional[str] = None


class CheckoutCompleteRequest(BaseModel):
    payment_intent_id: str = Field(..., min_length=1)


class CheckoutCompleteResponse(BaseModel):
    enrolled: bool
    course_id: UUID
    enrollment_id: UUID
