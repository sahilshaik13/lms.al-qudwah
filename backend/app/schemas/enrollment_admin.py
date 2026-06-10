from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel


class CourseStudentItem(BaseModel):
    student_id: UUID
    enrollment_id: UUID
    full_name: str
    email: str
    enrolled_at: datetime
    progress_pct: float
    last_active: Optional[datetime] = None
    completed: bool


class CourseStudentListResponse(BaseModel):
    items: List[CourseStudentItem]
    total: int
