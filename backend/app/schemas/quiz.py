from typing import Any, List, Optional
from uuid import UUID

from pydantic import BaseModel, Field


class QuizOptionInput(BaseModel):
    id: str
    text: str
    is_correct: bool = False


class QuizQuestionInput(BaseModel):
    id: Optional[UUID] = None
    question: str
    type: str = Field(pattern="^(mcq|true_false)$")
    options: Optional[List[QuizOptionInput]] = None
    explanation: Optional[str] = None
    points: int = Field(default=1, ge=1, le=100)
    position: int = 0
    lesson_id: Optional[UUID] = None


class QuizUpsertInput(BaseModel):
    title: str
    pass_score: int = Field(default=70, ge=0, le=100)
    attempts_allowed: int = Field(default=3, ge=1, le=20)
    show_answers: bool = True
    trigger_at_seconds: Optional[int] = Field(default=None, ge=0)
    trigger_lesson_id: Optional[UUID] = None
    questions: List[QuizQuestionInput] = Field(default_factory=list)


class QuizOptionStudent(BaseModel):
    id: str
    text: str


class QuizQuestionStudent(BaseModel):
    id: UUID
    question: str
    type: str
    options: Optional[List[QuizOptionStudent]] = None
    points: int = 1
    position: int
    lesson_id: Optional[UUID] = None


class QuizQuestionAdmin(BaseModel):
    id: UUID
    question: str
    type: str
    options: Optional[List[QuizOptionInput]] = None
    explanation: Optional[str] = None
    points: int = 1
    position: int
    lesson_id: Optional[UUID] = None


class QuizLockedLesson(BaseModel):
    lesson_id: UUID
    lesson_title: str
    question_count: int


class QuizStudentResponse(BaseModel):
    id: UUID
    section_id: UUID
    title: str
    pass_score: int
    attempts_allowed: int
    attempts_used: int
    best_score: Optional[int] = None
    passed: bool = False
    show_answers: bool = True
    trigger_at_seconds: Optional[int] = None
    trigger_lesson_id: Optional[UUID] = None
    questions: List[QuizQuestionStudent]
    locked_lessons: List[QuizLockedLesson] = Field(default_factory=list)
    all_questions_unlocked: bool = True


class QuizAdminResponse(BaseModel):
    id: UUID
    section_id: UUID
    title: str
    pass_score: int
    attempts_allowed: int
    show_answers: bool = True
    trigger_at_seconds: Optional[int] = None
    trigger_lesson_id: Optional[UUID] = None
    questions: List[QuizQuestionAdmin]


class QuizSubmitInput(BaseModel):
    answers: dict[str, Any]  # question_id -> option_id or text


class QuizAnswerReview(BaseModel):
    question_id: UUID
    correct: bool
    your_answer: Any = None
    correct_answer: Optional[str] = None
    explanation: Optional[str] = None


class QuizSubmitResponse(BaseModel):
    score: int
    passed: bool
    attempts_used: int
    attempts_remaining: int
    correct_count: int
    total_questions: int
    attempt_number: int
    review: Optional[List[QuizAnswerReview]] = None
