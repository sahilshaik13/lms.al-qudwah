import uuid

from datetime import datetime, timezone

from decimal import Decimal

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, Numeric, String

from sqlalchemy.dialects.postgresql import UUID

from sqlalchemy.orm import relationship

from app.db.base import Base

import enum





class EnrollmentStatus(str, enum.Enum):

    ACTIVE = "active"

    COMPLETED = "completed"

    CANCELLED = "cancelled"





class Enrollment(Base):

    __tablename__ = "enrollments"



    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    student_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)

    course_id = Column(UUID(as_uuid=True), ForeignKey("courses.id"), nullable=False)

    enrollment_date = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    status = Column(String(20), default=EnrollmentStatus.ACTIVE.value, nullable=False)

    progress_percentage = Column(Numeric(5, 2), default=Decimal("0"))

    completed_at = Column(DateTime(timezone=True), nullable=True)

    last_lesson_id = Column(UUID(as_uuid=True), ForeignKey("lessons.id"), nullable=True)

    last_watched_at = Column(DateTime(timezone=True), nullable=True)

    coupon_id = Column(UUID(as_uuid=True), ForeignKey("coupons.id", ondelete="SET NULL"), nullable=True)

    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    updated_at = Column(

        DateTime(timezone=True),

        default=lambda: datetime.now(timezone.utc),

        onupdate=lambda: datetime.now(timezone.utc),

    )



    student = relationship("User", back_populates="enrollments")

    course = relationship("Course", back_populates="enrollments")

    last_lesson = relationship("Lesson", foreign_keys=[last_lesson_id])

    progress_entries = relationship(

        "Progress", back_populates="enrollment", cascade="all, delete-orphan"

    )





class Progress(Base):

    __tablename__ = "progress"



    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    enrollment_id = Column(UUID(as_uuid=True), ForeignKey("enrollments.id"), nullable=False)

    lesson_id = Column(UUID(as_uuid=True), ForeignKey("lessons.id"), nullable=False)

    is_completed = Column(Boolean, default=False)

    watch_duration_seconds = Column(Integer, default=0)

    completed_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    updated_at = Column(

        DateTime(timezone=True),

        default=lambda: datetime.now(timezone.utc),

        onupdate=lambda: datetime.now(timezone.utc),

    )



    enrollment = relationship("Enrollment", back_populates="progress_entries")

    lesson = relationship("Lesson", back_populates="progress_entries")


