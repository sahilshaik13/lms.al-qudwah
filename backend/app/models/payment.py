import uuid
from datetime import datetime, timezone
from decimal import Decimal
from sqlalchemy import Column, String, DateTime, ForeignKey, Numeric
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.db.base import Base
import enum


class PaymentStatus(str, enum.Enum):
    PENDING = "pending"
    COMPLETED = "completed"
    FAILED = "failed"
    REFUNDED = "refunded"


class Payment(Base):
    __tablename__ = "payments"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    student_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    course_id = Column(
        UUID(as_uuid=True), ForeignKey("courses.id", ondelete="SET NULL"), nullable=True
    )
    instructor_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    deleted_course_id = Column(UUID(as_uuid=True), nullable=True)
    course_title_snapshot = Column(String, nullable=True)
    stripe_payment_intent_id = Column(String, nullable=True, unique=True)
    amount = Column(Numeric(10, 2), nullable=False)
    currency = Column(String, default="usd")
    status = Column(String(20), default=PaymentStatus.PENDING.value, nullable=False)
    payment_date = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    student = relationship("User", back_populates="payments", foreign_keys=[student_id])
    instructor = relationship("User", foreign_keys=[instructor_id])
    course = relationship("Course", back_populates="payments")
