"""Admin create-course wizard draft (stored in Redis)."""

from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class CourseCreateDraft(BaseModel):
    """Mirrors the frontend CreateCourseDraft shape (camelCase keys)."""

    model_config = ConfigDict(extra="ignore")

    title: str = ""
    description: str = ""
    price: str = ""
    category: str = ""
    level: str = ""
    enrollmentType: Literal["free", "paid"] = "free"
    step: Literal[1, 2, 3] = 1
    publishImmediately: bool = False
    showOnWebsite: bool = False
    curriculum: dict[str, Any] = Field(default_factory=dict)
    thumbnailUrl: Optional[str] = None
    thumbnailDataUrl: Optional[str] = None
    thumbnailFilename: Optional[str] = None
    thumbnailMimeType: Optional[str] = None
    savedAt: int = 0
