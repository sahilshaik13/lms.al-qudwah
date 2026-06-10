from pydantic import BaseModel
from datetime import datetime
from uuid import UUID
from typing import List, Optional
from app.models.enrollment import EnrollmentStatus
from app.schemas.course import CourseListResponse


# Progress schemas
class ProgressBase(BaseModel):
    is_completed: bool = False


class ProgressCreate(ProgressBase):
    enrollment_id: UUID
    lesson_id: UUID


class ProgressResponse(ProgressBase):
    id: UUID
    enrollment_id: UUID
    lesson_id: UUID
    completed_at: Optional[datetime] = None

    class Config:
        from_attributes = True


# Enrollment schemas
class EnrollmentBase(BaseModel):
    pass


class EnrollmentCreate(EnrollmentBase):
    course_id: UUID
    coupon_code: Optional[str] = None


class EnrollmentResponse(EnrollmentBase):
    id: UUID
    student_id: UUID
    course_id: UUID
    enrollment_date: datetime
    status: EnrollmentStatus
    progress_percentage: Optional[float] = 0
    last_lesson_id: Optional[UUID] = None
    last_lesson_title: Optional[str] = None
    last_watched_at: Optional[datetime] = None
    course: Optional[CourseListResponse] = None

    class Config:
        from_attributes = True


class EnrollmentWithProgress(EnrollmentResponse):
    progress: List[ProgressResponse] = []
