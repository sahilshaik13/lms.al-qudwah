from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel


class CertificateResponse(BaseModel):
    id: UUID
    course_id: UUID
    course_title: str
    issued_at: datetime
    verify_token: str
    pdf_url: Optional[str] = None

    class Config:
        from_attributes = True


class CertificateVerifyResponse(BaseModel):
    student_name: str
    course_title: str
    issued_at: datetime
    verify_token: str
