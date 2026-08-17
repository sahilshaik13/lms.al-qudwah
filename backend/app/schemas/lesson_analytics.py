from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel, Field


class WatchHeartbeatInput(BaseModel):
    position_seconds: int = Field(ge=0)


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
    peak_seconds: Optional[int] = None
    peak_drop_off_seconds: Optional[int] = None
    retention: List[RetentionBucket] = Field(default_factory=list)
    skip_forward: List[RetentionBucket] = Field(default_factory=list)
    skip_backward: List[RetentionBucket] = Field(default_factory=list)
    drop_offs: List[RetentionBucket] = Field(default_factory=list)
