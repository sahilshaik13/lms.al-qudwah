import json
import logging
import time

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    Form,
    HTTPException,
    status,
    UploadFile,
    File,
    Header,
    Request,
)

from sqlalchemy.orm import Session

from typing import List

from uuid import UUID

from app.db.base import get_db

from app.schemas.course import (

    CourseCreate,

    CourseCreateWithContent,

    CourseUpdate,

    CourseResponse,

    CourseListResponse,

    CoursePublicDetailResponse,

    WebsiteCourseListItem,

    CourseContentInput,
    CourseContentReorderInput,

    SectionCreate,

    LessonCreate,

    LessonUpdate,

    SectionResponse,

    LessonResponse,

    LessonEmbedResponse,
    StreamUploadSessionRequest,
    StreamUploadSessionResponse,
    StreamAssetStatusResponse,
    AttachLessonVideoRequest,
    CourseDeleteImpact,

)

from app.models.user import User, UserRole

from app.models.course import CourseStatus, Lesson

from app.schemas.announcement import CourseAnnouncementCreate, CourseAnnouncementResponse
from app.schemas.coupon import AvailableCouponListResponse
from app.schemas.course_review import CourseRatingSummary
from app.schemas.enrollment_admin import CourseStudentItem, CourseStudentListResponse
from app.services.announcement_service import create_course_announcement, list_course_announcements
from app.services.review_service import get_course_rating_summary
from app.jobs.email_jobs import send_announcement_emails_job
from app.services.enrollment_service import (
    get_course_students,
    reset_student_course_progress,
    unenroll_student_from_course,
)
from app.services import course_cache
from app.services.course_service import (

    get_course,

    create_course,

    create_course_with_content,

    update_course,

    publish_course,

    unpublish_course,

    delete_course,

    sync_course_content,
    reorder_course_content,

    set_course_thumbnail_for_admin,

    create_section,

    create_lesson,

    update_lesson,

    update_lesson_for_admin,

    delete_lesson,
    attach_lesson_video_asset,

)

from app.services.coupon_service import list_available_coupons_for_course
from app.services.video_service import (
    get_admin_lesson_embed,
    get_preview_lesson_embed,
)
from app.services import analytics_cache
from app.schemas.lesson_analytics import LessonAnalyticsResponse
from app.schemas.quiz import QuizAdminResponse, QuizUpsertInput
from app.schemas.course_draft import CourseCreateDraft
from app.schemas.lesson_resource import (
    LessonChapterResponse,
    LessonChaptersInput,
    LessonNotesInput,
    LessonNotesResponse,
    LessonResourceResponse,
)
from app.services.quiz_service import delete_admin_quiz, get_admin_quiz, upsert_admin_quiz
from app.services.lesson_resource_service import (
    create_lesson_resource,
    delete_lesson_resource,
    get_lesson_chapters,
    get_lesson_notes,
    list_lesson_resources,
    save_lesson_notes,
    update_lesson_chapters,
    upload_lesson_caption,
)
from app.services.bunny_thumbnail_service import (
    upload_course_thumbnail as upload_thumbnail_to_bunny,
    upload_draft_thumbnail as upload_draft_thumbnail_to_bunny,
)
from app.services.course_draft_cache import (
    delete_create_course_draft,
    get_create_course_draft,
    redis_draft_cache_available,
    set_create_course_draft,
)
from app.services.course_draft_service import (
    ensure_draft_shell,
    enrich_draft_media_urls,
    merge_thumbnail_url,
)
from app.services.bunny_stream_service import (
    create_direct_upload,
    get_asset_details,
    map_bunny_webhook_status,
    verify_bunny_webhook_signature,
)

from app.api.deps import get_current_active_user



router = APIRouter()
logger = logging.getLogger("lms.rest")





def _require_admin(user: User) -> None:

    if user.role != UserRole.ADMIN.value:

        raise HTTPException(

            status_code=status.HTTP_403_FORBIDDEN,

            detail="Not authorized",

        )





def _coerce_video_status(value: str | int | None) -> str:
    if isinstance(value, int):
        return map_bunny_webhook_status(value)
    state = (value or "").lower()
    if state in {"ready", "finished"}:
        return "ready"
    if state in {"error", "failed", "uploadfailed"}:
        return "failed"
    if state in {"uploaded"}:
        return "uploaded"
    if state in {"uploading"}:
        return "uploading"
    if state in {"processing", "transcoding", "encoding", "queued", "created"}:
        return "processing"
    return "pending_upload"


@router.get("/public", response_model=List[CourseListResponse])

def list_published_courses(db: Session = Depends(get_db)):

    return course_cache.list_published_courses_cached(db)


@router.get("/public/website", response_model=List[WebsiteCourseListItem])
def list_website_courses(db: Session = Depends(get_db)):
    """Published courses flagged for display on the marketing website."""
    return course_cache.list_website_courses_cached(db)


@router.get("/public/search", response_model=List[CourseListResponse])
def search_published_courses(
    q: str = "",
    db: Session = Depends(get_db),
):
    return course_cache.search_published_courses_cached(db, q)





@router.get("/public/{course_id}", response_model=CoursePublicDetailResponse)

def get_published_course_detail(course_id: UUID, db: Session = Depends(get_db)):

    course = course_cache.get_published_course_detail_cached(db, course_id)
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    return course


@router.get("/public/{course_id}/reviews", response_model=CourseRatingSummary)
def get_public_course_reviews(course_id: UUID, db: Session = Depends(get_db)):
    return get_course_rating_summary(db, course_id)


@router.get(
    "/public/{course_id}/available-coupons",
    response_model=AvailableCouponListResponse,
)
def get_public_available_coupons(course_id: UUID, db: Session = Depends(get_db)):
    items = list_available_coupons_for_course(db, course_id)
    return AvailableCouponListResponse(items=items)


@router.get(
    "/public/{course_id}/lessons/{lesson_id}/preview-embed",
    response_model=LessonEmbedResponse,
)
def get_public_preview_embed(
    course_id: UUID,
    lesson_id: UUID,
    db: Session = Depends(get_db),
):
    """Embed URL for a free preview lesson — no authentication/enrollment required."""
    return LessonEmbedResponse(**get_preview_lesson_embed(db, course_id, lesson_id))





@router.get("/admin", response_model=List[CourseListResponse])

def list_instructor_courses(

    db: Session = Depends(get_db),

    current_user: User = Depends(get_current_active_user),

):

    _require_admin(current_user)

    return course_cache.list_instructor_courses_cached(db, current_user.id)





@router.post("/admin", response_model=CourseListResponse, status_code=status.HTTP_201_CREATED)

def create_new_course(

    course: CourseCreate,

    db: Session = Depends(get_db),

    current_user: User = Depends(get_current_active_user),

):

    _require_admin(current_user)

    return create_course(db=db, course=course, instructor_id=current_user.id)





@router.post("/admin/with-content", response_model=CourseResponse, status_code=status.HTTP_201_CREATED)

def create_course_and_content(

    payload: CourseCreateWithContent,

    db: Session = Depends(get_db),

    current_user: User = Depends(get_current_active_user),

):

    _require_admin(current_user)

    logger.info(
        "create_course_with_content title=%r lessons=%d instructor=%s",
        payload.title,
        len(payload.content.lessons),
        current_user.id,
    )

    course_data = CourseCreate(
        title=payload.title,
        description=payload.description,
        category=payload.category,
        level=payload.level,
        price=payload.price,
        is_subscription=payload.is_subscription,
        thumbnail_url=payload.thumbnail_url,
        video_mode=payload.video_mode,
    )

    return create_course_with_content(

        db=db,

        course=course_data,

        content=payload.content,

        instructor_id=current_user.id,

    )





@router.get("/admin/create-draft", response_model=CourseCreateDraft)
def get_admin_create_draft(
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    if not redis_draft_cache_available():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="draft_cache_unavailable",
        )
    raw = get_create_course_draft(current_user.id)
    if not raw or not raw.get("curriculum", {}).get("modules"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No draft found")
    enriched = enrich_draft_media_urls(raw)
    set_create_course_draft(current_user.id, enriched)
    return CourseCreateDraft.model_validate(enriched)


@router.put("/admin/create-draft", response_model=CourseCreateDraft)
def upsert_admin_create_draft(
    payload: CourseCreateDraft,
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    if not redis_draft_cache_available():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="draft_cache_unavailable",
        )
    data = payload.model_dump(mode="json")
    data["savedAt"] = data.get("savedAt") or int(time.time() * 1000)
    data = enrich_draft_media_urls(data)
    if not set_create_course_draft(current_user.id, data):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="draft_cache_unavailable",
        )
    return CourseCreateDraft.model_validate(data)


@router.post("/admin/create-draft/thumbnail")
async def upload_create_draft_thumbnail(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    if not redis_draft_cache_available():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="draft_cache_unavailable",
        )
    file_bytes = await file.read()
    raw = get_create_course_draft(current_user.id)
    draft = ensure_draft_shell(current_user.id, raw)
    public_url, thumbnail_video_id = upload_draft_thumbnail_to_bunny(
        current_user.id,
        draft,
        file_bytes,
        file.content_type or "",
        file.filename,
    )
    merge_thumbnail_url(current_user.id, public_url, thumbnail_video_id=thumbnail_video_id)
    return {"thumbnail_url": public_url}


@router.delete("/admin/create-draft", status_code=status.HTTP_204_NO_CONTENT)
def delete_admin_create_draft(
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    delete_create_course_draft(current_user.id)


@router.get("/admin/{course_id}", response_model=CourseResponse)

def get_instructor_course_detail(

    course_id: UUID,

    db: Session = Depends(get_db),

    current_user: User = Depends(get_current_active_user),

):

    _require_admin(current_user)

    course = get_course(db, course_id)

    if not course or course.instructor_id != current_user.id:

        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")

    return course


@router.get(
    "/admin/{course_id}/lessons/{lesson_id}/embed",
    response_model=LessonEmbedResponse,
)
def get_admin_lesson_embed_endpoint(
    course_id: UUID,
    lesson_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return get_admin_lesson_embed(db, current_user.id, course_id, lesson_id)


@router.post(
    "/admin/videos/upload-session",
    response_model=StreamUploadSessionResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_stream_upload_session(
    payload: StreamUploadSessionRequest,
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    upload_title = (payload.title or payload.filename or "").strip() or "Untitled video"
    session = create_direct_upload(
        upload_title,
        max_duration_seconds=payload.max_duration_seconds or 21600,
    )
    return StreamUploadSessionResponse(
        asset_id=session.video_id,
        upload_url=session.upload_url,
        library_id=session.library_id,
        expiration_time=session.expiration_time,
        signature=session.signature,
    )


@router.get("/admin/videos/{asset_id}/status", response_model=StreamAssetStatusResponse)
def get_stream_asset_status(
    asset_id: str,
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    details = get_asset_details(asset_id, bypass_cache=True)
    return StreamAssetStatusResponse(
        asset_id=details.video_id,
        status=_coerce_video_status(details.status),
        duration_seconds=details.duration_seconds,
        max_height=details.max_height,
        playback_hls_url=details.playback_hls_url,
        thumbnail_url=details.thumbnail_url,
        encode_progress=details.encode_progress,
    )


@router.post("/admin/videos/webhook", status_code=status.HTTP_204_NO_CONTENT)
async def bunny_stream_webhook(
    request: Request,
    bunny_signature: str | None = Header(default=None, alias="X-BunnyStream-Signature"),
    bunny_signature_version: str | None = Header(
        default=None, alias="X-BunnyStream-Signature-Version"
    ),
    bunny_signature_algorithm: str | None = Header(
        default=None, alias="X-BunnyStream-Signature-Algorithm"
    ),
):
    from app.jobs.video_jobs import process_bunny_video_webhook

    body = await request.body()
    if not verify_bunny_webhook_signature(
        body,
        bunny_signature,
        algorithm_header=bunny_signature_algorithm,
        version_header=bunny_signature_version,
    ):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid webhook signature")

    payload = json.loads(body.decode("utf-8")) if body else {}
    if not isinstance(payload, dict) or not payload.get("VideoGuid"):
        return

    # Vercel serverless may terminate before BackgroundTasks finish.
    process_bunny_video_webhook(payload)


@router.get(
    "/admin/{course_id}/lessons/{lesson_id}/analytics",
    response_model=LessonAnalyticsResponse,
)
def get_admin_lesson_analytics_endpoint(
    course_id: UUID,
    lesson_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return analytics_cache.get_lesson_analytics_cached(
        db, current_user.id, course_id, lesson_id
    )


@router.post(
    "/admin/{course_id}/lessons/{lesson_id}/attach-video",
    response_model=LessonResponse,
)
def attach_lesson_video_endpoint(
    course_id: UUID,
    lesson_id: UUID,
    payload: AttachLessonVideoRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    lesson = attach_lesson_video_asset(
        db=db,
        instructor_id=current_user.id,
        course_id=course_id,
        lesson_id=lesson_id,
        asset_id=payload.asset_id.strip(),
    )
    analytics_cache.invalidate_instructor_analytics(current_user.id)
    return lesson


@router.get(
    "/admin/{course_id}/sections/{section_id}/quiz",
    response_model=QuizAdminResponse | None,
)
def get_admin_section_quiz(
    course_id: UUID,
    section_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return get_admin_quiz(db, current_user.id, course_id, section_id)


@router.put(
    "/admin/{course_id}/sections/{section_id}/quiz",
    response_model=QuizAdminResponse,
)
def upsert_admin_section_quiz(
    course_id: UUID,
    section_id: UUID,
    payload: QuizUpsertInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return upsert_admin_quiz(db, current_user.id, course_id, section_id, payload)


@router.delete(
    "/admin/{course_id}/sections/{section_id}/quiz",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_admin_section_quiz(
    course_id: UUID,
    section_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    delete_admin_quiz(db, current_user.id, course_id, section_id)


@router.get(
    "/admin/{course_id}/lessons/{lesson_id}/resources",
    response_model=List[LessonResourceResponse],
)
def list_admin_lesson_resources(
    course_id: UUID,
    lesson_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return list_lesson_resources(
        db, course_id, lesson_id, instructor_id=current_user.id
    )


@router.post(
    "/admin/{course_id}/lessons/{lesson_id}/resources",
    response_model=LessonResourceResponse,
    status_code=status.HTTP_201_CREATED,
)
def upload_admin_lesson_resource(
    course_id: UUID,
    lesson_id: UUID,
    title: str = Form(...),
    file_type: str | None = Form(None),
    position: int = Form(0),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return create_lesson_resource(
        db,
        current_user.id,
        course_id,
        lesson_id,
        title,
        file,
        file_type=file_type,
        position=position,
    )


@router.delete(
    "/admin/{course_id}/lessons/{lesson_id}/resources/{resource_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_admin_lesson_resource(
    course_id: UUID,
    lesson_id: UUID,
    resource_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    delete_lesson_resource(db, current_user.id, course_id, lesson_id, resource_id)


@router.get(
    "/admin/{course_id}/lessons/{lesson_id}/notes",
    response_model=LessonNotesResponse,
)
def get_admin_lesson_notes(
    course_id: UUID,
    lesson_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return get_lesson_notes(
        db, course_id, lesson_id, instructor_id=current_user.id
    )


@router.put(
    "/admin/{course_id}/lessons/{lesson_id}/notes",
    response_model=LessonNotesResponse,
)
def update_admin_lesson_notes(
    course_id: UUID,
    lesson_id: UUID,
    payload: LessonNotesInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return save_lesson_notes(
        db, current_user.id, course_id, lesson_id, payload
    )


@router.get(
    "/admin/{course_id}/lessons/{lesson_id}/chapters",
    response_model=List[LessonChapterResponse],
)
def get_admin_lesson_chapters(
    course_id: UUID,
    lesson_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return get_lesson_chapters(
        db, course_id, lesson_id, instructor_id=current_user.id
    )


@router.put(
    "/admin/{course_id}/lessons/{lesson_id}/chapters",
    response_model=List[LessonChapterResponse],
)
def update_admin_lesson_chapters(
    course_id: UUID,
    lesson_id: UUID,
    payload: LessonChaptersInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return update_lesson_chapters(
        db, current_user.id, course_id, lesson_id, payload
    )


@router.post(
    "/admin/{course_id}/lessons/{lesson_id}/captions",
    response_model=LessonResponse,
)
def upload_admin_lesson_caption(
    course_id: UUID,
    lesson_id: UUID,
    srclang: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    lesson = upload_lesson_caption(
        db, current_user.id, course_id, lesson_id, srclang, file
    )
    return lesson


@router.patch("/admin/{course_id}", response_model=CourseResponse)

def update_course_endpoint(

    course_id: UUID,

    payload: CourseUpdate,

    db: Session = Depends(get_db),

    current_user: User = Depends(get_current_active_user),

):

    _require_admin(current_user)

    return update_course(db, course_id, payload, current_user.id)





@router.put("/admin/{course_id}/content", response_model=CourseResponse)

def sync_course_content_endpoint(

    course_id: UUID,

    content: CourseContentInput,

    db: Session = Depends(get_db),

    current_user: User = Depends(get_current_active_user),

):

    _require_admin(current_user)

    return sync_course_content(db, course_id, current_user.id, content)


@router.patch("/admin/{course_id}/content/reorder", response_model=CourseResponse)
def reorder_course_content_endpoint(
    course_id: UUID,
    payload: CourseContentReorderInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return reorder_course_content(db, course_id, current_user.id, payload)


@router.get("/admin/{course_id}/students", response_model=CourseStudentListResponse)
def list_course_students(
    course_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    course = get_course(db, course_id)
    if not course or course.instructor_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")

    enrollments = get_course_students(db, course_id)
    items = [
        CourseStudentItem(
            student_id=e.student_id,
            enrollment_id=e.id,
            full_name=(e.student.full_name or e.student.email) if e.student else "Student",
            email=e.student.email if e.student else "",
            enrolled_at=e.enrollment_date,
            progress_pct=float(e.progress_percentage or 0),
            last_active=e.last_watched_at,
            completed=e.status == "completed",
        )
        for e in enrollments
    ]
    return CourseStudentListResponse(items=items, total=len(items))


@router.post("/admin/{course_id}/students/{student_id}/unenroll", status_code=status.HTTP_204_NO_CONTENT)
def unenroll_course_student(
    course_id: UUID,
    student_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    course = get_course(db, course_id)
    if not course or course.instructor_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    unenroll_student_from_course(db, course_id, student_id)


@router.post(
    "/admin/{course_id}/students/{student_id}/reset-progress",
    status_code=status.HTTP_204_NO_CONTENT,
)
def reset_course_student_progress(
    course_id: UUID,
    student_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    course = get_course(db, course_id)
    if not course or course.instructor_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    reset_student_course_progress(db, course_id, student_id)


@router.get(
    "/admin/{course_id}/announcements",
    response_model=List[CourseAnnouncementResponse],
)
def list_admin_course_announcements(
    course_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return list_course_announcements(db, course_id, current_user.id)


@router.post(
    "/admin/{course_id}/announcements",
    response_model=CourseAnnouncementResponse,
    status_code=status.HTTP_201_CREATED,
)
def post_course_announcement(
    course_id: UUID,
    payload: CourseAnnouncementCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    announcement = create_course_announcement(db, course_id, current_user.id, payload)
    background_tasks.add_task(
        send_announcement_emails_job,
        str(course_id),
        str(announcement.id),
    )
    return announcement


@router.post("/admin/{course_id}/thumbnail", response_model=CourseResponse)
async def upload_course_thumbnail_endpoint(
    course_id: UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    file_bytes = await file.read()
    public_url = upload_thumbnail_to_bunny(
        db,
        course_id=course_id,
        file_bytes=file_bytes,
        content_type=file.content_type or "application/octet-stream",
        filename=file.filename,
    )
    return set_course_thumbnail_for_admin(db, course_id, public_url)





@router.get("/admin/{course_id}/delete-impact", response_model=CourseDeleteImpact)
def get_course_delete_impact_endpoint(
    course_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    from app.services.archive_service import get_course_delete_impact

    return get_course_delete_impact(db, course_id, current_user.id)


@router.delete("/admin/{course_id}", response_model=CourseDeleteImpact)
def delete_course_endpoint(
    course_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    return delete_course(db, course_id, current_user.id, current_user.id)





@router.patch("/admin/{course_id}/publish", response_model=CourseListResponse)

def publish_course_endpoint(

    course_id: UUID,

    db: Session = Depends(get_db),

    current_user: User = Depends(get_current_active_user),

):

    _require_admin(current_user)

    return publish_course(db=db, course_id=course_id, instructor_id=current_user.id)





@router.patch("/admin/{course_id}/unpublish", response_model=CourseListResponse)

def unpublish_course_endpoint(

    course_id: UUID,

    db: Session = Depends(get_db),

    current_user: User = Depends(get_current_active_user),

):

    _require_admin(current_user)

    return unpublish_course(db=db, course_id=course_id, instructor_id=current_user.id)





@router.post("/admin/sections", response_model=SectionResponse, status_code=status.HTTP_201_CREATED)

def add_section(

    section: SectionCreate,

    db: Session = Depends(get_db),

    current_user: User = Depends(get_current_active_user),

):

    _require_admin(current_user)

    return create_section(db=db, section=section)





@router.post("/admin/lessons", response_model=LessonResponse, status_code=status.HTTP_201_CREATED)

def add_lesson(

    lesson: LessonCreate,

    db: Session = Depends(get_db),

    current_user: User = Depends(get_current_active_user),

):

    _require_admin(current_user)

    return create_lesson(db=db, lesson=lesson)





@router.patch("/admin/lessons/{lesson_id}", response_model=LessonResponse)

def update_lesson_endpoint(

    lesson_id: UUID,

    payload: LessonUpdate,

    db: Session = Depends(get_db),

    current_user: User = Depends(get_current_active_user),

):

    _require_admin(current_user)

    return update_lesson_for_admin(db, lesson_id, payload)





@router.delete("/admin/lessons/{lesson_id}", status_code=status.HTTP_204_NO_CONTENT)

def delete_lesson_endpoint(

    lesson_id: UUID,

    db: Session = Depends(get_db),

    current_user: User = Depends(get_current_active_user),

):

    _require_admin(current_user)

    delete_lesson(db, lesson_id, current_user.id)


