from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List
from uuid import UUID

from app.api.deps import get_current_active_user
from app.db.base import get_db
from app.models.user import User
from app.schemas.course import CoursePublicDetailResponse, LessonEmbedResponse
from app.schemas.enrollment import (
    EnrollmentCreate,
    EnrollmentResponse,
    ProgressResponse,
)
from app.schemas.lesson_analytics import (
    LessonCommentInput,
    LessonCommentResponse,
    LessonReactionInput,
    WatchHeartbeatInput,
)
from app.services.enrollment_service import (
    create_enrollment,
    get_enrollment,
    get_enrollment_progress,
    get_student_enrollments,
    mark_lesson_complete,
)
from app.services.lesson_analytics_service import (
    add_lesson_comment,
    record_watch_heartbeat,
    set_lesson_reaction,
)
from app.services.video_service import (
    get_enrolled_course,
    get_lesson_embed_url,
    get_lesson_resume_position,
)

router = APIRouter()


@router.get("/my-enrollments", response_model=List[EnrollmentResponse])
def list_my_enrollments(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return get_student_enrollments(db, current_user.id)


@router.post("/enroll", response_model=EnrollmentResponse, status_code=status.HTTP_201_CREATED)
def enroll_in_course(
    enrollment: EnrollmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return create_enrollment(db=db, student_id=current_user.id, course_id=enrollment.course_id)


@router.get("/courses/{course_id}", response_model=CoursePublicDetailResponse)
def get_student_course(
    course_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return get_enrolled_course(db, current_user.id, course_id)


@router.get(
    "/courses/{course_id}/lessons/{lesson_id}/embed",
    response_model=LessonEmbedResponse,
)
def get_lesson_embed(
    course_id: UUID,
    lesson_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return LessonEmbedResponse(
        **get_lesson_embed_url(db, current_user.id, course_id, lesson_id)
    )


@router.get("/courses/{course_id}/lessons/{lesson_id}/resume-position")
def get_lesson_resume(
    course_id: UUID,
    lesson_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    position = get_lesson_resume_position(db, current_user.id, course_id, lesson_id)
    return {"position_seconds": position}


@router.get("/{enrollment_id}/progress", response_model=List[ProgressResponse])
def get_progress(
    enrollment_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    enrollment = get_enrollment(db, enrollment_id)
    if not enrollment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Enrollment not found")
    if enrollment.student_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")
    return get_enrollment_progress(db, enrollment_id)


@router.post("/{enrollment_id}/progress/{lesson_id}/complete", response_model=ProgressResponse)
def complete_lesson(
    enrollment_id: UUID,
    lesson_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    enrollment = get_enrollment(db, enrollment_id)
    if not enrollment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Enrollment not found")
    if enrollment.student_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")
    return mark_lesson_complete(db, enrollment_id, lesson_id)


@router.post("/courses/{course_id}/lessons/{lesson_id}/watch", status_code=status.HTTP_204_NO_CONTENT)
def record_lesson_watch_heartbeat(
    course_id: UUID,
    lesson_id: UUID,
    payload: WatchHeartbeatInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    record_watch_heartbeat(db, current_user.id, course_id, lesson_id, payload.position_seconds)


@router.post("/courses/{course_id}/lessons/{lesson_id}/react", status_code=status.HTTP_204_NO_CONTENT)
def react_to_lesson(
    course_id: UUID,
    lesson_id: UUID,
    payload: LessonReactionInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    set_lesson_reaction(db, current_user.id, course_id, lesson_id, payload.reaction)


@router.post(
    "/courses/{course_id}/lessons/{lesson_id}/comments",
    response_model=LessonCommentResponse,
    status_code=status.HTTP_201_CREATED,
)
def comment_on_lesson(
    course_id: UUID,
    lesson_id: UUID,
    payload: LessonCommentInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return add_lesson_comment(db, current_user.id, course_id, lesson_id, payload.body)
