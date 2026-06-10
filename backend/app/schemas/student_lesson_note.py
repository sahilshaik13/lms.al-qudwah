from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel, Field


class StudentLessonNoteCreate(BaseModel):
    content: str = Field(..., min_length=1, max_length=8000)
    timestamp_sec: Optional[int] = Field(default=None, ge=0)


class StudentLessonNoteUpdate(BaseModel):
    content: str = Field(..., min_length=1, max_length=8000)
    timestamp_sec: Optional[int] = Field(default=None, ge=0)


class StudentLessonNoteResponse(BaseModel):
    id: UUID
    lesson_id: UUID
    lesson_title: Optional[str] = None
    section_title: Optional[str] = None
    content: str
    timestamp_sec: Optional[int] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True
