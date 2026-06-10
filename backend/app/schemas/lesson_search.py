from uuid import UUID

from pydantic import BaseModel


class LessonSearchResult(BaseModel):
    lesson_id: UUID
    section_id: UUID
    section_title: str
    lesson_title: str
    order_index: int
