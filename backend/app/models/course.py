import uuid

import re

from datetime import datetime, timezone

from sqlalchemy import Column, String, DateTime, Numeric, Boolean, ForeignKey, Integer, Text

from sqlalchemy.dialects.postgresql import ARRAY, JSONB, TSVECTOR, UUID

from sqlalchemy.orm import relationship

from app.db.base import Base

import enum





class CourseStatus(str, enum.Enum):

    DRAFT = "draft"

    PUBLISHED = "published"

    ARCHIVED = "archived"





class VideoMode(str, enum.Enum):

    SINGLE = "single"

    PLAYLIST = "playlist"

    MODULE = "module"





class CourseLevel(str, enum.Enum):

    BEGINNER = "beginner"

    INTERMEDIATE = "intermediate"

    ADVANCED = "advanced"





def slugify_title(title: str, suffix: str) -> str:

    base = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-") or "course"

    return f"{base}-{suffix}"[:120]





class Course(Base):

    __tablename__ = "courses"



    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    title = Column(String, nullable=False)

    slug = Column(String, unique=True, nullable=True)

    description = Column(Text, nullable=True)

    instructor_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)

    category = Column(String, nullable=True)

    level = Column(String(20), default=CourseLevel.BEGINNER.value, nullable=True)

    price = Column(Numeric(10, 2), nullable=True, default=None)

    is_subscription = Column(Boolean, default=False)

    thumbnail_url = Column(String, nullable=True)

    status = Column(String(20), default=CourseStatus.DRAFT.value, nullable=False)

    show_on_website = Column(Boolean, default=False, nullable=False)

    total_students = Column(Integer, default=0)

    video_mode = Column(String(20), default=VideoMode.SINGLE.value, nullable=False)

    search_vector = Column(TSVECTOR, nullable=True)

    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    updated_at = Column(

        DateTime(timezone=True),

        default=lambda: datetime.now(timezone.utc),

        onupdate=lambda: datetime.now(timezone.utc),

    )



    instructor = relationship("User", back_populates="courses")

    sections = relationship("Section", back_populates="course", cascade="all, delete-orphan")

    enrollments = relationship("Enrollment", back_populates="course", cascade="all, delete-orphan")





class Section(Base):

    __tablename__ = "sections"



    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    course_id = Column(UUID(as_uuid=True), ForeignKey("courses.id"), nullable=False)

    title = Column(String, nullable=False)

    description = Column(Text, nullable=True)

    order_index = Column(Integer, nullable=False, default=0)

    is_locked = Column(Boolean, default=False)

    has_quiz = Column(Boolean, default=False)

    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    updated_at = Column(

        DateTime(timezone=True),

        default=lambda: datetime.now(timezone.utc),

        onupdate=lambda: datetime.now(timezone.utc),

    )



    course = relationship("Course", back_populates="sections")

    lessons = relationship(

        "Lesson",

        back_populates="section",

        cascade="all, delete-orphan",

        order_by="Lesson.order_index",

    )





class Lesson(Base):

    __tablename__ = "lessons"



    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    section_id = Column(UUID(as_uuid=True), ForeignKey("sections.id"), nullable=False)

    title = Column(String, nullable=False)

    description = Column(Text, nullable=True)

    video_provider = Column(String(20), nullable=False, default="bunny")

    video_asset_id = Column(String, nullable=True)

    video_status = Column(String(20), nullable=False, default="pending_upload")

    video_duration_seconds = Column(Integer, nullable=True)

    video_max_height = Column(Integer, nullable=True)

    video_uploaded_at = Column(DateTime(timezone=True), nullable=True)

    order_index = Column(Integer, nullable=False, default=0)

    duration_minutes = Column(Integer, default=0)

    is_preview = Column(Boolean, default=False)
    has_quiz = Column(Boolean, default=False)

    chapters = Column(JSONB, nullable=True)  # [{ title, start_seconds, end_seconds }]
    captions_available = Column(Boolean, default=False)
    caption_languages = Column(ARRAY(String), nullable=True)
    instructor_notes = Column(Text, nullable=True)
    key_takeaways = Column(JSONB, nullable=True)  # list[str]

    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    updated_at = Column(

        DateTime(timezone=True),

        default=lambda: datetime.now(timezone.utc),

        onupdate=lambda: datetime.now(timezone.utc),

    )



    section = relationship("Section", back_populates="lessons")

    progress_entries = relationship(

        "Progress", back_populates="lesson", cascade="all, delete-orphan"

    )


