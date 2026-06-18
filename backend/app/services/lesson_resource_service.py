"""Lesson downloadable resources and video chapters."""

from __future__ import annotations

import mimetypes
import uuid
from typing import List, Optional
from uuid import UUID

from fastapi import HTTPException, UploadFile, status
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.core.supabase import get_supabase_admin
from app.models.course import Course, Lesson, Section
from app.models.lesson_resource import LessonResource
from app.schemas.lesson_resource import (
    LessonChapterResponse,
    LessonChaptersInput,
    LessonNotesInput,
    LessonNotesResponse,
    LessonResourceResponse,
)
from app.services.bunny_stream_service import (
    chapters_from_bunny,
    get_video,
    moments_from_bunny,
    sync_lesson_captions,
    sync_lesson_chapters,
    sync_lesson_moments,
)

LESSON_RESOURCES_BUCKET = "lesson-resources"
MAX_RESOURCE_BYTES = 50 * 1024 * 1024
ALLOWED_RESOURCE_TYPES = {
    "application/pdf",
    "application/zip",
    "application/x-zip-compressed",
    "text/plain",
    "text/markdown",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.ms-powerpoint",
}


def _lesson_in_course(db: Session, course_id: UUID, lesson_id: UUID) -> Optional[Lesson]:
    return (
        db.query(Lesson)
        .join(Section, Lesson.section_id == Section.id)
        .filter(Lesson.id == lesson_id, Section.course_id == course_id)
        .first()
    )


def _verify_instructor(db: Session, course_id: UUID, instructor_id: UUID) -> Course:
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    if course.instructor_id != instructor_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")
    return course


def _bust_course_catalog_cache(course_id: UUID, instructor_id: UUID) -> None:
    from app.services.course_cache_invalidate import invalidate_course_caches

    invalidate_course_caches(course_id=course_id, instructor_id=instructor_id)


def _verify_enrolled(db: Session, student_id: UUID, course_id: UUID) -> None:
    from app.models.enrollment import Enrollment

    exists = (
        db.query(Enrollment.id)
        .filter(Enrollment.student_id == student_id, Enrollment.course_id == course_id)
        .first()
    )
    if not exists:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not enrolled")


def list_lesson_resources(
    db: Session,
    course_id: UUID,
    lesson_id: UUID,
    *,
    student_id: Optional[UUID] = None,
    instructor_id: Optional[UUID] = None,
) -> List[LessonResourceResponse]:
    if instructor_id:
        _verify_instructor(db, course_id, instructor_id)
    elif student_id:
        _verify_enrolled(db, student_id, course_id)
    else:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")

    if not _lesson_in_course(db, course_id, lesson_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")

    rows = (
        db.query(LessonResource)
        .filter(LessonResource.lesson_id == lesson_id)
        .order_by(LessonResource.position.asc(), LessonResource.created_at.asc())
        .all()
    )
    return [LessonResourceResponse.model_validate(r) for r in rows]


def _upload_resource_file(
    course_id: UUID, lesson_id: UUID, filename: str, content_type: str, file_bytes: bytes
) -> str:
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "bin"
    path = f"{course_id}/{lesson_id}/{uuid.uuid4()}.{ext}"
    supabase = get_supabase_admin()
    try:
        supabase.storage.from_(LESSON_RESOURCES_BUCKET).upload(
            path,
            file_bytes,
            file_options={"content-type": content_type, "upsert": "false"},
        )
    except Exception as exc:
        detail = str(exc)
        if "Bucket not found" in detail or "bucket not found" in detail.lower():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Lesson resources storage is not configured. "
                    "Run backend/scripts/ensure_storage_buckets.py or "
                    "frontend/scripts/setup-storage.sql in Supabase."
                ),
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to upload resource: {detail}",
        ) from exc
    return supabase.storage.from_(LESSON_RESOURCES_BUCKET).get_public_url(path)


def create_lesson_resource(
    db: Session,
    instructor_id: UUID,
    course_id: UUID,
    lesson_id: UUID,
    title: str,
    file: UploadFile,
    file_type: Optional[str] = None,
    position: int = 0,
) -> LessonResourceResponse:
    _verify_instructor(db, course_id, instructor_id)
    lesson = _lesson_in_course(db, course_id, lesson_id)
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")

    file_bytes = file.file.read()
    if len(file_bytes) > MAX_RESOURCE_BYTES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File too large (max 50MB)")

    content_type = (file.content_type or "").split(";")[0].strip().lower()
    if not content_type:
        guessed, _ = mimetypes.guess_type(file.filename or "")
        content_type = guessed or "application/octet-stream"

    file_url = _upload_resource_file(
        course_id, lesson_id, file.filename or "resource", content_type, file_bytes
    )

    row = LessonResource(
        lesson_id=lesson_id,
        title=title.strip() or (file.filename or "Resource"),
        file_url=file_url,
        file_type=file_type,
        file_size_bytes=len(file_bytes),
        position=position,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return LessonResourceResponse.model_validate(row)


def delete_lesson_resource(
    db: Session, instructor_id: UUID, course_id: UUID, lesson_id: UUID, resource_id: UUID
) -> None:
    _verify_instructor(db, course_id, instructor_id)
    row = (
        db.query(LessonResource)
        .filter(LessonResource.id == resource_id, LessonResource.lesson_id == lesson_id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resource not found")
    db.delete(row)
    db.commit()


def _normalize_takeaways(raw) -> list[str]:
    if not isinstance(raw, list):
        return []
    return [str(item).strip() for item in raw if str(item).strip()]


def get_lesson_notes(
    db: Session,
    course_id: UUID,
    lesson_id: UUID,
    *,
    student_id: Optional[UUID] = None,
    instructor_id: Optional[UUID] = None,
) -> LessonNotesResponse:
    if instructor_id:
        _verify_instructor(db, course_id, instructor_id)
    elif student_id:
        _verify_enrolled(db, student_id, course_id)
    else:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")

    lesson = _lesson_in_course(db, course_id, lesson_id)
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")

    takeaways = _normalize_takeaways(lesson.key_takeaways)
    if lesson.video_asset_id:
        try:
            video = get_video(lesson.video_asset_id)
            bunny_takeaways = moments_from_bunny(video.get("moments"))
            if bunny_takeaways:
                takeaways = bunny_takeaways
                lesson.key_takeaways = takeaways
                flag_modified(lesson, "key_takeaways")
                db.commit()
        except Exception:
            pass

    return LessonNotesResponse(
        instructor_notes=lesson.instructor_notes,
        key_takeaways=takeaways,
    )


def save_lesson_notes(
    db: Session,
    instructor_id: UUID,
    course_id: UUID,
    lesson_id: UUID,
    payload: LessonNotesInput,
) -> LessonNotesResponse:
    course = _verify_instructor(db, course_id, instructor_id)
    lesson = _lesson_in_course(db, course_id, lesson_id)
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")

    lesson.instructor_notes = (payload.instructor_notes or "").strip() or None
    lesson.key_takeaways = _normalize_takeaways(payload.key_takeaways)
    flag_modified(lesson, "key_takeaways")
    db.commit()
    db.refresh(lesson)

    if lesson.video_asset_id:
        try:
            chapters = lesson.chapters if isinstance(lesson.chapters, list) else []
            sync_lesson_moments(
                lesson.video_asset_id,
                lesson.key_takeaways or [],
                chapters=chapters,
                duration_seconds=lesson.video_duration_seconds,
            )
        except Exception:
            pass

    _bust_course_catalog_cache(course.id, course.instructor_id)
    return LessonNotesResponse(
        instructor_notes=lesson.instructor_notes,
        key_takeaways=_normalize_takeaways(lesson.key_takeaways),
    )


def get_lesson_chapters(
    db: Session,
    course_id: UUID,
    lesson_id: UUID,
    *,
    student_id: Optional[UUID] = None,
    instructor_id: Optional[UUID] = None,
) -> List[LessonChapterResponse]:
    if instructor_id:
        _verify_instructor(db, course_id, instructor_id)
    elif student_id:
        _verify_enrolled(db, student_id, course_id)
    else:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized")

    lesson = _lesson_in_course(db, course_id, lesson_id)
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")

    if lesson.video_asset_id:
        try:
            video = get_video(lesson.video_asset_id)
            chapters = chapters_from_bunny(video.get("chapters"))
            if chapters:
                lesson.chapters = chapters
                flag_modified(lesson, "chapters")
                db.commit()
                return [LessonChapterResponse(**ch) for ch in chapters]
        except Exception:
            pass

    chapters = lesson.chapters if isinstance(lesson.chapters, list) else []
    return [LessonChapterResponse(**ch) for ch in chapters]


def update_lesson_chapters(
    db: Session,
    instructor_id: UUID,
    course_id: UUID,
    lesson_id: UUID,
    payload: LessonChaptersInput,
) -> List[LessonChapterResponse]:
    course = _verify_instructor(db, course_id, instructor_id)
    lesson = _lesson_in_course(db, course_id, lesson_id)
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")

    chapters = [c.model_dump() for c in payload.chapters]
    if not lesson.video_asset_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Lesson has no video — upload a video before saving sections",
        )

    try:
        sync_lesson_chapters(lesson.video_asset_id, chapters)
        video = get_video(lesson.video_asset_id)
        chapters = chapters_from_bunny(video.get("chapters")) or chapters
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to save sections to video host: {exc}",
        ) from exc

    lesson.chapters = chapters
    flag_modified(lesson, "chapters")
    db.commit()
    db.refresh(lesson)
    _bust_course_catalog_cache(course.id, course.instructor_id)
    return [LessonChapterResponse(**ch) for ch in chapters]


def upload_lesson_caption(
    db: Session,
    instructor_id: UUID,
    course_id: UUID,
    lesson_id: UUID,
    srclang: str,
    file: UploadFile,
) -> Lesson:
    _verify_instructor(db, course_id, instructor_id)
    lesson = _lesson_in_course(db, course_id, lesson_id)
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")
    if not lesson.video_asset_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Lesson has no video")

    lang = srclang.strip().lower()[:10]
    if not lang:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Language code required")

    content = file.file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Caption file too large")

    sync_lesson_captions(lesson.video_asset_id, lang, content, file.filename or f"{lang}.vtt")

    langs = list(lesson.caption_languages or [])
    if lang not in langs:
        langs.append(lang)
    lesson.caption_languages = langs
    lesson.captions_available = True
    db.commit()
    db.refresh(lesson)
    return lesson
