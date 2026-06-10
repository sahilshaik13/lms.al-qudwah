from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel, Field


class CourseReviewCreate(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    review_text: Optional[str] = Field(default=None, max_length=4000)


class CourseReviewResponse(BaseModel):
    id: UUID
    course_id: UUID
    student_id: UUID
    student_name: str
    rating: int
    review_text: Optional[str] = None
    created_at: datetime


class CourseRatingSummary(BaseModel):
    avg_rating: float = 0.0
    total_reviews: int = 0
    reviews: List[CourseReviewResponse] = Field(default_factory=list)
