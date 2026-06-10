from datetime import date
from typing import List, Optional

from pydantic import BaseModel, ConfigDict


class HeatmapDay(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    date: date
    logged_in: bool
    completion_pct: float
    level: int


class LearningHeatmapResponse(BaseModel):
    start_date: Optional[date] = None
    end_date: date
    overall_completion_pct: float
    days: List[HeatmapDay]


class LearningStreakResponse(BaseModel):
    current_streak: int
    active_today: bool
    longest_streak: int
