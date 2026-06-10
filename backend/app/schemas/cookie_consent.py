from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, Field


class CookieConsentUpsert(BaseModel):
    device_id: str = Field(min_length=8, max_length=64)
    version: int = Field(ge=1, le=10)
    functional: bool = False
    analytics: bool = False


class CookieConsentResponse(BaseModel):
    device_id: str
    version: int
    essential: bool = True
    functional: bool
    analytics: bool
    updated_at: datetime
    user_id: Optional[UUID] = None

    class Config:
        from_attributes = True
