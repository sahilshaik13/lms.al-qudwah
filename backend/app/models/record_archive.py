import uuid
from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID

from app.db.base import Base


class RecordArchive(Base):
    """Soft-delete vault — full snapshot kept when a course or student is removed."""

    __tablename__ = "record_archives"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    archive_type = Column(String(20), nullable=False)  # course | student
    entity_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    title = Column(Text, nullable=False)
    snapshot = Column(JSONB, nullable=False, default=dict)
    stats = Column(JSONB, nullable=False, default=dict)
    deleted_by = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    deleted_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
