from enum import Enum
from typing import List, Optional

from pydantic import BaseModel


class AnalyticsPeriod(str, Enum):
    MONTHLY = "monthly"
    QUARTERLY = "quarterly"
    HALF_YEARLY = "half_yearly"
    ANNUAL = "annual"


class TimeseriesPoint(BaseModel):
    period: str
    label: str
    enrollments: int = 0
    revenue: float = 0.0
    completions: int = 0
    likes: int = 0
    comments: int = 0
    watch_seconds: int = 0
    unique_viewers: int = 0


class TimeseriesResponse(BaseModel):
    period: AnalyticsPeriod
    points: List[TimeseriesPoint]
    totals: TimeseriesPoint


class VideoAnalyticsSummary(BaseModel):
    course_id: str
    course_title: str
    lesson_id: str
    lesson_title: str
    unique_viewers: int
    total_watch_seconds: int
    completed_count: int
    likes: int
    comments_count: int


class VideoAnalyticsListResponse(BaseModel):
    videos: List[VideoAnalyticsSummary]
