from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel


class ArchiveListItem(BaseModel):
    id: UUID
    archive_type: Literal["course", "student"]
    entity_id: UUID
    title: str
    stats: Dict[str, Any] = {}
    deleted_at: datetime
    deleted_by_id: UUID
    deleted_by_name: Optional[str] = None


class ArchiveDetailResponse(ArchiveListItem):
    snapshot: Dict[str, Any] = {}


class ArchiveListResponse(BaseModel):
    items: List[ArchiveListItem]
    total: int


class AdminStudentListItem(BaseModel):
    id: UUID
    email: str
    full_name: Optional[str] = None
    created_at: datetime
    enrollment_count: int = 0


class AdminStudentListResponse(BaseModel):
    items: List[AdminStudentListItem]
    total: int
