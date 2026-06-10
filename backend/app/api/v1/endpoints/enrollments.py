from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from typing import List
from uuid import UUID

from app.api.deps import get_current_active_user
from app.db.base import get_db
from app.models.user import User
from app.schemas.notification import NotificationListResponse, NotificationResponse
from app.services.notification_service import (
    list_notifications,
    mark_all_notifications_read,
    mark_notification_read,
)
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
from app.schemas.quiz import QuizStudentResponse, QuizSubmitInput, QuizSubmitResponse
from app.schemas.lesson_resource import (
    LessonChapterResponse,
    LessonNotesResponse,
    LessonResourceResponse,
)
from app.services.quiz_service import get_student_quiz, submit_student_quiz
from app.services.lesson_resource_service import (
    get_lesson_chapters,
    get_lesson_notes,
    list_lesson_resources,
)
from app.jobs.certificate_jobs import issue_certificate_for_enrollment
from app.jobs.email_jobs import send_enrollment_email_job
from app.services.enrollment_service import (
    create_enrollment,
    enrollment_to_response,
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
    search_enrolled_course_lessons,
)
from app.schemas.learning_activity import LearningHeatmapResponse, LearningStreakResponse
from app.schemas.lesson_search import LessonSearchResult
from app.schemas.student_lesson_note import (
    StudentLessonNoteCreate,
    StudentLessonNoteResponse,
    StudentLessonNoteUpdate,
)
from app.schemas.course_review import CourseReviewCreate, CourseReviewResponse
from app.services.learning_activity_service import get_learning_streak, get_student_heatmap
from app.schemas.announcement import CourseAnnouncementResponse
from app.schemas.coupon import (
    AvailableCouponListResponse,
    CouponValidateRequest,
    CouponValidateResponse,
)
from app.services.announcement_service import list_student_course_announcements
from app.services.coupon_service import list_available_coupons_for_course, validate_coupon_for_course
from app.services.student_notes_service import (
    create_lesson_note,
    delete_student_note,
    export_course_notes_pdf,
    list_course_notes,
    list_lesson_notes,
    update_student_note,
)
from app.services.review_service import create_course_review

router = APIRouter()


@router.get("/notifications", response_model=NotificationListResponse)
def get_my_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    rows, unread = list_notifications(db, current_user.id)
    return NotificationListResponse(
        items=[NotificationResponse.model_validate(r) for r in rows],
        unread_count=unread,
    )


@router.post("/notifications/{notification_id}/read", response_model=NotificationResponse)
def read_notification(
    notification_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    row = mark_notification_read(db, current_user.id, notification_id)
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    return NotificationResponse.model_validate(row)


@router.post("/notifications/read-all")
def read_all_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    count = mark_all_notifications_read(db, current_user.id)
    return {"marked_read": count}


@router.get("/learning-heatmap", response_model=LearningHeatmapResponse)
def learning_heatmap(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    data = get_student_heatmap(db, current_user.id)
    return LearningHeatmapResponse.model_validate(data)


@router.get("/streak", response_model=LearningStreakResponse)
def learning_streak(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return LearningStreakResponse.model_validate(get_learning_streak(db, current_user.id))


@router.get("/my-enrollments", response_model=List[EnrollmentResponse])
def list_my_enrollments(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    enrollments = get_student_enrollments(db, current_user.id)
    return [enrollment_to_response(e) for e in enrollments]


@router.post("/enroll", response_model=EnrollmentResponse, status_code=status.HTTP_201_CREATED)
def enroll_in_course(
    enrollment: EnrollmentCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    created = create_enrollment(
        db=db,
        student_id=current_user.id,
        course_id=enrollment.course_id,
        coupon_code=enrollment.coupon_code,
    )
    background_tasks.add_task(
        send_enrollment_email_job,
        str(current_user.id),
        str(enrollment.course_id),
    )
    return enrollment_to_response(created)


@router.get("/courses/{course_id}", response_model=CoursePublicDetailResponse)
def get_student_course(
    course_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return get_enrolled_course(db, current_user.id, course_id)


@router.get(
    "/courses/{course_id}/search",
    response_model=List[LessonSearchResult],
)
def search_course_lessons(
    course_id: UUID,
    q: str = Query(""),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    rows = search_enrolled_course_lessons(db, current_user.id, course_id, q)
    return [LessonSearchResult.model_validate(row) for row in rows]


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
    from app.services.video_service import get_lesson_watch_progress

    return get_lesson_watch_progress(db, current_user.id, course_id, lesson_id)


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
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    enrollment = get_enrollment(db, enrollment_id)
    if not enrollment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Enrollment not found")
    if enrollment.student_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")
    progress, cert_job_id = mark_lesson_complete(db, enrollment_id, lesson_id)
    if cert_job_id:
        background_tasks.add_task(issue_certificate_for_enrollment, str(cert_job_id))
    return progress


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


@router.get(
    "/courses/{course_id}/sections/{section_id}/quiz",
    response_model=QuizStudentResponse | None,
)
def get_section_quiz(
    course_id: UUID,
    section_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return get_student_quiz(db, current_user.id, course_id, section_id)


@router.post(
    "/courses/{course_id}/sections/{section_id}/quiz/submit",
    response_model=QuizSubmitResponse,
)
def submit_section_quiz(
    course_id: UUID,
    section_id: UUID,
    payload: QuizSubmitInput,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    result, cert_job_id = submit_student_quiz(
        db, current_user.id, course_id, section_id, payload
    )
    if cert_job_id:
        background_tasks.add_task(issue_certificate_for_enrollment, str(cert_job_id))
    return result


@router.get(
    "/courses/{course_id}/lessons/{lesson_id}/resources",
    response_model=List[LessonResourceResponse],
)
def get_lesson_resources(
    course_id: UUID,
    lesson_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return list_lesson_resources(
        db, course_id, lesson_id, student_id=current_user.id
    )


@router.get(
    "/courses/{course_id}/lessons/{lesson_id}/notes",
    response_model=LessonNotesResponse,
)
def get_lesson_notes_student(
    course_id: UUID,
    lesson_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return get_lesson_notes(
        db, course_id, lesson_id, student_id=current_user.id
    )


@router.get(
    "/courses/{course_id}/lessons/{lesson_id}/chapters",
    response_model=List[LessonChapterResponse],
)
def get_lesson_chapters_student(
    course_id: UUID,
    lesson_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return get_lesson_chapters(
        db, course_id, lesson_id, student_id=current_user.id
    )


@router.get(
    "/courses/{course_id}/student-notes",
    response_model=List[StudentLessonNoteResponse],
)
def list_course_student_notes(
    course_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return list_course_notes(db, current_user.id, course_id)


@router.get("/courses/{course_id}/student-notes/export")
def export_course_student_notes(
    course_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    pdf_bytes, filename = export_course_notes_pdf(db, current_user.id, course_id)
    return StreamingResponse(
        iter([pdf_bytes]),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get(
    "/courses/{course_id}/announcements",
    response_model=List[CourseAnnouncementResponse],
)
def list_student_announcements(
    course_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return list_student_course_announcements(db, current_user.id, course_id)


@router.post("/coupons/validate", response_model=CouponValidateResponse)
def validate_coupon(
    payload: CouponValidateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return validate_coupon_for_course(db, payload.code, payload.course_id, current_user.id)


@router.get(
    "/courses/{course_id}/available-coupons",
    response_model=AvailableCouponListResponse,
)
def get_student_available_coupons(
    course_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    items = list_available_coupons_for_course(db, course_id, current_user.id)
    return AvailableCouponListResponse(items=items)


@router.get(
    "/courses/{course_id}/lessons/{lesson_id}/student-notes",
    response_model=List[StudentLessonNoteResponse],
)
def list_lesson_student_notes(
    course_id: UUID,
    lesson_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return list_lesson_notes(db, current_user.id, course_id, lesson_id)


@router.post(
    "/courses/{course_id}/lessons/{lesson_id}/student-notes",
    response_model=StudentLessonNoteResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_lesson_student_note(
    course_id: UUID,
    lesson_id: UUID,
    payload: StudentLessonNoteCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return create_lesson_note(db, current_user.id, course_id, lesson_id, payload)


@router.patch(
    "/student-notes/{note_id}",
    response_model=StudentLessonNoteResponse,
)
def update_lesson_student_note(
    note_id: UUID,
    payload: StudentLessonNoteUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return update_student_note(db, current_user.id, note_id, payload)


@router.delete("/student-notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_lesson_student_note(
    note_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    delete_student_note(db, current_user.id, note_id)


@router.post(
    "/courses/{course_id}/review",
    response_model=CourseReviewResponse,
    status_code=status.HTTP_201_CREATED,
)
def submit_course_review(
    course_id: UUID,
    payload: CourseReviewCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return create_course_review(db, current_user.id, course_id, payload)
