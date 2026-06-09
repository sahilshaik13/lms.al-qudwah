import json
import logging

from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Header, Request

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

    CourseContentInput,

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

)

from app.models.user import User, UserRole

from app.models.course import CourseStatus, Lesson

from app.services.course_service import (

    get_courses,

    get_published_course,

    get_course,

    create_course,

    create_course_with_content,

    update_course,

    publish_course,

    unpublish_course,

    delete_course,

    sync_course_content,

    set_course_thumbnail,

    create_section,

    create_lesson,

    update_lesson,

    delete_lesson,
    attach_lesson_video_asset,

)

from app.services.video_service import course_to_public_detail, get_admin_lesson_embed, get_preview_lesson_embed
from app.services import analytics_cache
from app.schemas.lesson_analytics import LessonAnalyticsResponse
from app.services.storage_service import upload_course_thumbnail as upload_thumbnail_to_storage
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

    return get_courses(db, status=CourseStatus.PUBLISHED)





@router.get("/public/{course_id}", response_model=CoursePublicDetailResponse)

def get_published_course_detail(course_id: UUID, db: Session = Depends(get_db)):

    course = get_published_course(db, course_id)
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    return course_to_public_detail(course)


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

    from app.services.course_service import get_instructor_courses



    return get_instructor_courses(db, current_user.id)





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
    session = create_direct_upload(
        filename=payload.filename,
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
    details = get_asset_details(asset_id)
    return StreamAssetStatusResponse(
        asset_id=details.video_id,
        status=_coerce_video_status(details.status),
        duration_seconds=details.duration_seconds,
        max_height=details.max_height,
        playback_hls_url=details.playback_hls_url,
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
    db: Session = Depends(get_db),
):
    body = await request.body()
    if not verify_bunny_webhook_signature(
        body,
        bunny_signature,
        algorithm_header=bunny_signature_algorithm,
        version_header=bunny_signature_version,
    ):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid webhook signature")

    payload = json.loads(body.decode("utf-8")) if body else {}
    if not isinstance(payload, dict):
        return

    video_id = payload.get("VideoGuid")
    if not video_id:
        return

    status_value = map_bunny_webhook_status(payload.get("Status"))
    duration_value = None
    max_height = None
    if status_value in {"ready", "uploaded", "processing"}:
        try:
            details = get_asset_details(video_id)
            status_value = _coerce_video_status(details.status)
            duration_value = details.duration_seconds
            max_height = details.max_height
        except HTTPException:
            pass

    lessons = db.query(Lesson).filter(Lesson.video_asset_id == video_id).all()
    for lesson in lessons:
        lesson.video_status = status_value
        if isinstance(duration_value, int):
            lesson.video_duration_seconds = duration_value
        if max_height is not None:
            lesson.video_max_height = max_height
        if lesson.section and lesson.section.course:
            analytics_cache.invalidate_instructor_analytics(lesson.section.course.instructor_id)
    db.commit()
    return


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





@router.post("/admin/{course_id}/thumbnail", response_model=CourseResponse)
async def upload_course_thumbnail_endpoint(
    course_id: UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    _require_admin(current_user)
    file_bytes = await file.read()
    public_url = upload_thumbnail_to_storage(
        course_id=course_id,
        file_bytes=file_bytes,
        content_type=file.content_type or "application/octet-stream",
        filename=file.filename,
    )
    return set_course_thumbnail(db, course_id, current_user.id, public_url)





@router.delete("/admin/{course_id}", status_code=status.HTTP_204_NO_CONTENT)

def delete_course_endpoint(

    course_id: UUID,

    db: Session = Depends(get_db),

    current_user: User = Depends(get_current_active_user),

):

    _require_admin(current_user)

    delete_course(db, course_id, current_user.id)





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

    return update_lesson(db, lesson_id, payload, current_user.id)





@router.delete("/admin/lessons/{lesson_id}", status_code=status.HTTP_204_NO_CONTENT)

def delete_lesson_endpoint(

    lesson_id: UUID,

    db: Session = Depends(get_db),

    current_user: User = Depends(get_current_active_user),

):

    _require_admin(current_user)

    delete_lesson(db, lesson_id, current_user.id)


