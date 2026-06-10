import uuid
from datetime import datetime, timezone

from sqlalchemy import BigInteger, Column, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from app.db.base import Base


class LessonReaction(Base):
    __tablename__ = "lesson_reactions"
    __table_args__ = (UniqueConstraint("lesson_id", "user_id", name="uq_lesson_reaction_user"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    lesson_id = Column(UUID(as_uuid=True), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    reaction = Column(String(10), nullable=False)  # like | dislike
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    user = relationship("User", foreign_keys=[user_id])


class LessonComment(Base):
    __tablename__ = "lesson_comments"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    lesson_id = Column(UUID(as_uuid=True), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    body = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    user = relationship("User", foreign_keys=[user_id])


class WatchEvent(Base):
    """Per-heartbeat / skip events — replaces JSON-in-Storage analytics (P0)."""

    __tablename__ = "watch_events"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    student_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    lesson_id = Column(UUID(as_uuid=True), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False)
    position_sec = Column(Integer, nullable=False)
    event_type = Column(String(20), nullable=False)  # heartbeat | skip_fwd | skip_bwd | drop
    recorded_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class LessonWatchBucket(Base):
    """5-second retention buckets — incremented on student watch heartbeats."""

    __tablename__ = "lesson_watch_buckets"
    __table_args__ = (UniqueConstraint("lesson_id", "bucket_index", name="uq_lesson_watch_bucket"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    lesson_id = Column(UUID(as_uuid=True), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False)
    bucket_index = Column(Integer, nullable=False)
    view_count = Column(Integer, default=0, nullable=False)


class LessonWatchSession(Base):
    """One row per user per lesson — tracks unique viewers and total watch time."""

    __tablename__ = "lesson_watch_sessions"
    __table_args__ = (UniqueConstraint("lesson_id", "user_id", name="uq_lesson_watch_session"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    lesson_id = Column(UUID(as_uuid=True), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    last_position_seconds = Column(Integer, default=0)
    last_reported_position = Column(Integer, default=0)
    total_watch_seconds = Column(Integer, default=0)
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )
