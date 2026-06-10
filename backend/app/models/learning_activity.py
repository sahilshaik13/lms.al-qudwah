import uuid
from datetime import date, datetime, timezone

from sqlalchemy import Column, Date, DateTime, ForeignKey, Integer, Numeric, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID

from app.db.base import Base


class LearningActivity(Base):
    __tablename__ = "learning_activity"
    __table_args__ = (UniqueConstraint("student_id", "activity_date", name="uq_learning_activity_day"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    student_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    activity_date = Column(Date, nullable=False)
    minutes_watched = Column(Integer, default=0, nullable=False)
    lessons_completed = Column(Integer, default=0, nullable=False)
    quizzes_passed = Column(Integer, default=0, nullable=False)
    login_count = Column(Integer, default=0, nullable=False)
    completion_percentage = Column(Numeric(5, 2), default=0, nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )
