from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, Field


class LessonChapterInput(BaseModel):
    title: str
    start_seconds: int = Field(ge=0)
    end_seconds: Optional[int] = None


class LessonChaptersInput(BaseModel):
    chapters: list[LessonChapterInput]


class LessonChapterResponse(BaseModel):
    title: str
    start_seconds: int
    end_seconds: Optional[int] = None


class LessonResourceResponse(BaseModel):
    id: UUID
    lesson_id: UUID
    title: str
    file_url: str
    file_type: Optional[str] = None
    file_size_bytes: Optional[int] = None
    position: int
    created_at: datetime

    class Config:
        from_attributes = True


class LessonResourceCreate(BaseModel):
    title: str
    file_type: Optional[str] = None
    position: int = 0


class LessonNotesInput(BaseModel):
    instructor_notes: Optional[str] = None
    key_takeaways: list[str] = Field(default_factory=list)


class LessonNotesResponse(BaseModel):
    instructor_notes: Optional[str] = None
    key_takeaways: list[str] = Field(default_factory=list)
