from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class CourseAnnouncementCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1, max_length=8000)


class CourseAnnouncementResponse(BaseModel):
    id: UUID
    course_id: UUID
    instructor_id: UUID
    title: str
    body: str
    created_at: datetime

    class Config:
        from_attributes = True
