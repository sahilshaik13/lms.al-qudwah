from datetime import datetime
from typing import List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field


class WatchHeartbeatInput(BaseModel):
    position_seconds: int = Field(ge=0)


class LessonReactionInput(BaseModel):
    reaction: Literal["like", "dislike"]


class LessonCommentInput(BaseModel):
    body: str = Field(min_length=1, max_length=2000)


class LessonCommentResponse(BaseModel):
    id: UUID
    lesson_id: UUID
    user_id: UUID
    user_name: str
    body: str
    created_at: datetime

    class Config:
        from_attributes = True


class RetentionBucket(BaseModel):
    start_seconds: int
    view_count: int


class LessonAnalyticsResponse(BaseModel):
    lesson_id: UUID
    lesson_title: str
    unique_viewers: int
    total_watch_seconds: int
    bunny_views: Optional[int] = None
    bunny_total_watch_seconds: Optional[int] = None
    bunny_average_watch_seconds: Optional[int] = None
    completed_count: int
    likes: int
    dislikes: int
    comments_count: int
    peak_seconds: Optional[int] = None
    peak_drop_off_seconds: Optional[int] = None
    retention: List[RetentionBucket] = Field(default_factory=list)
    skip_forward: List[RetentionBucket] = Field(default_factory=list)
    skip_backward: List[RetentionBucket] = Field(default_factory=list)
    drop_offs: List[RetentionBucket] = Field(default_factory=list)
    comments: List[LessonCommentResponse] = Field(default_factory=list)
