from pydantic import BaseModel, Field, field_serializer, field_validator
from datetime import datetime
from uuid import UUID
from typing import List, Optional, Literal, Any
from decimal import Decimal, ROUND_HALF_UP
from app.models.course import CourseStatus, VideoMode
from app.schemas.coupon import AvailableCouponOffer
from app.schemas.lesson_resource import LessonChapterResponse


def _quantize_price(value: Any) -> Optional[Decimal]:
    if value is None or value == "":
        return None
    decimal_value = Decimal(str(value))
    return decimal_value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _serialize_price(value: Optional[Decimal]) -> Optional[str]:
    if value is None:
        return None
    return str(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


# Lesson schemas
class LessonBase(BaseModel):
    title: str
    description: Optional[str] = None
    video_asset_id: Optional[str] = None
    video_status: Optional[str] = None
    video_duration_seconds: Optional[int] = None
    video_max_height: Optional[int] = None
    order_index: int
    duration_minutes: Optional[int] = None
    instructor_notes: Optional[str] = None
    key_takeaways: List[str] = Field(default_factory=list)


class LessonCreate(LessonBase):
    section_id: UUID


class LessonUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    video_asset_id: Optional[str] = None
    video_status: Optional[str] = None
    video_duration_seconds: Optional[int] = None
    video_max_height: Optional[int] = None
    order_index: Optional[int] = None
    duration_minutes: Optional[int] = None


class LessonInput(BaseModel):
    id: Optional[UUID] = None
    title: Optional[str] = None
    video_asset_id: Optional[str] = None
    video_status: Optional[str] = None
    video_duration_seconds: Optional[int] = None
    video_max_height: Optional[int] = None
    description: Optional[str] = None
    order_index: int = 0


class SectionContentInput(BaseModel):
    id: Optional[UUID] = None
    title: str
    order_index: int = 0
    lessons: List[LessonInput] = Field(default_factory=list)


class CourseContentInput(BaseModel):
    video_mode: VideoMode = VideoMode.SINGLE
    section_title: Optional[str] = "Course Videos"
    sections: Optional[List[SectionContentInput]] = None
    lessons: List[LessonInput] = Field(default_factory=list)


class SectionReorderItem(BaseModel):
    id: UUID
    order_index: int


class LessonReorderItem(BaseModel):
    id: UUID
    order_index: int


class CourseContentReorderInput(BaseModel):
    sections: List[SectionReorderItem] = Field(default_factory=list)
    lessons: List[LessonReorderItem] = Field(default_factory=list)


class LessonResponse(LessonBase):
    id: UUID
    section_id: UUID
    created_at: datetime
    video_provider: Optional[str] = None
    video_duration_seconds: Optional[int] = None
    video_max_height: Optional[int] = None
    chapters: List[LessonChapterResponse] = Field(default_factory=list)

    @field_validator("chapters", mode="before")
    @classmethod
    def normalize_chapters(cls, value: Any) -> list:
        if not value:
            return []
        if isinstance(value, list):
            return value
        return []

    @field_validator("key_takeaways", mode="before")
    @classmethod
    def normalize_takeaways(cls, value: Any) -> list:
        if not value:
            return []
        if isinstance(value, list):
            return [str(item) for item in value]
        return []

    class Config:
        from_attributes = True


class CaptionTrackResponse(BaseModel):
    lang: str
    label: str
    url: str


class LessonEmbedResponse(BaseModel):
    player_url: str
    video_id: str
    video_status: Optional[str] = None
    max_height: Optional[int] = None
    captions: List[CaptionTrackResponse] = []


# Section schemas
class SectionBase(BaseModel):
    title: str
    order_index: int


class SectionCreate(SectionBase):
    course_id: UUID


class SectionResponse(SectionBase):
    id: UUID
    course_id: UUID
    has_quiz: bool = False
    created_at: datetime
    lessons: List[LessonResponse] = []

    class Config:
        from_attributes = True


# Course schemas
class CourseBase(BaseModel):
    title: str
    description: Optional[str] = None
    category: Optional[str] = None
    level: Optional[str] = None
    price: Optional[Decimal] = None
    is_subscription: bool = False
    thumbnail_url: Optional[str] = None
    show_on_website: bool = False

    @field_validator("category", "level", mode="before")
    @classmethod
    def normalize_optional_text(cls, value: Any) -> Optional[str]:
        if value is None:
            return None
        if isinstance(value, str):
            stripped = value.strip()
            return stripped or None
        return value

    @field_validator("price", mode="before")
    @classmethod
    def validate_price(cls, value: Any) -> Optional[Decimal]:
        return _quantize_price(value)

    @field_serializer("price")
    def serialize_price(self, value: Optional[Decimal]) -> Optional[str]:
        return _serialize_price(value)


class CourseCreate(CourseBase):
    video_mode: VideoMode = VideoMode.SINGLE


class CourseCreateWithContent(CourseCreate):
    content: CourseContentInput


class CourseUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    level: Optional[str] = None
    price: Optional[Decimal] = None
    is_subscription: Optional[bool] = None
    thumbnail_url: Optional[str] = None
    status: Optional[CourseStatus] = None
    video_mode: Optional[VideoMode] = None
    show_on_website: Optional[bool] = None

    @field_validator("category", "level", mode="before")
    @classmethod
    def normalize_optional_text(cls, value: Any) -> Optional[str]:
        if value is None:
            return None
        if isinstance(value, str):
            stripped = value.strip()
            return stripped or None
        return value

    @field_validator("price", mode="before")
    @classmethod
    def validate_price(cls, value: Any) -> Optional[Decimal]:
        if value is None or value == "":
            return None
        return _quantize_price(value)


class CourseResponse(CourseBase):
    id: UUID
    instructor_id: UUID
    status: CourseStatus
    video_mode: VideoMode = VideoMode.SINGLE
    created_at: datetime
    updated_at: datetime
    sections: List[SectionResponse] = []

    class Config:
        from_attributes = True


class CourseListResponse(CourseBase):
    id: UUID
    instructor_id: UUID
    status: CourseStatus
    video_mode: VideoMode = VideoMode.SINGLE
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class WebsiteCourseListItem(BaseModel):
    id: UUID
    title: str
    thumbnail_url: Optional[str] = None

    class Config:
        from_attributes = True


class LessonChapterPublic(BaseModel):
    title: str
    start_seconds: int
    end_seconds: Optional[int] = None


class LessonPublicResponse(BaseModel):
    id: UUID
    section_id: UUID
    title: str
    description: Optional[str] = None
    order_index: int
    duration_minutes: Optional[int] = None
    video_duration_seconds: Optional[int] = None
    has_video: bool = False
    is_preview: bool = False
    has_quiz: bool = False
    chapters: List[LessonChapterPublic] = []
    captions_available: bool = False
    caption_languages: List[str] = []
    instructor_notes: Optional[str] = None
    key_takeaways: List[str] = []
    created_at: datetime

    class Config:
        from_attributes = True


class SectionPublicResponse(SectionBase):
    id: UUID
    course_id: UUID
    has_quiz: bool = False
    created_at: datetime
    lessons: List[LessonPublicResponse] = []

    class Config:
        from_attributes = True


class CoursePublicDetailResponse(CourseBase):
    id: UUID
    instructor_id: UUID
    status: CourseStatus
    created_at: datetime
    updated_at: datetime
    sections: List[SectionPublicResponse] = []
    available_coupons: List[AvailableCouponOffer] = []

    class Config:
        from_attributes = True


class StreamUploadSessionRequest(BaseModel):
    filename: str
    title: Optional[str] = None
    max_duration_seconds: Optional[int] = 21600


class StreamUploadSessionResponse(BaseModel):
    asset_id: str
    upload_url: str
    library_id: str
    expiration_time: int
    signature: str


class StreamAssetStatusResponse(BaseModel):
    asset_id: str
    status: str
    duration_seconds: Optional[int] = None
    max_height: Optional[int] = None
    playback_hls_url: str
    thumbnail_url: Optional[str] = None
    encode_progress: Optional[int] = None


class AttachLessonVideoRequest(BaseModel):
    asset_id: str


class CourseDeleteImpact(BaseModel):
    course_id: UUID
    course_title: str
    enrollments: int
    enrolled_students: int
    payments: int
    revenue: float
    payments_preserved: int
    revenue_preserved: float
    payments_deleted: int = 0
    lessons: int
    modules: int
    reviews: int
    announcements: int
    certificates: int
