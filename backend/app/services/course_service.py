from sqlalchemy.orm import Session, joinedload
from sqlalchemy import and_, func, or_, text
from typing import List, Optional
from uuid import UUID
from app.models.course import Course, Section, Lesson, CourseStatus, slugify_title
from app.schemas.course import (
    CourseCreate,
    CourseUpdate,
    SectionCreate,
    LessonCreate,
    LessonUpdate,
    CourseContentInput,
    LessonInput,
)
from app.models.course import VideoMode
from app.services.bunny_stream_service import get_asset_details, sync_video_title
from fastapi import HTTPException, status


def _bust_course_cache(
    course: Course | None = None,
    *,
    course_id: UUID | None = None,
    instructor_id: UUID | None = None,
) -> None:
    from app.services.course_cache_invalidate import invalidate_course_caches

    if course is not None:
        invalidate_course_caches(course_id=course.id, instructor_id=course.instructor_id)
        return
    invalidate_course_caches(course_id=course_id, instructor_id=instructor_id)


def _as_video_mode(value) -> str:
    if value is None:
        return VideoMode.SINGLE.value
    if isinstance(value, VideoMode):
        return value.value
    return str(value)


def get_courses(db: Session, status: Optional[CourseStatus] = None) -> List[Course]:
    query = db.query(Course)
    if status:
        query = query.filter(Course.status == status.value)
    return query.order_by(Course.created_at.desc()).all()


def get_website_courses(db: Session) -> List[Course]:
    return (
        db.query(Course)
        .filter(
            Course.status == CourseStatus.PUBLISHED.value,
            Course.show_on_website.is_(True),
        )
        .order_by(Course.created_at.desc())
        .all()
    )


def search_published_courses(db: Session, query_text: str, limit: int = 50) -> List[Course]:
    term = (query_text or "").strip()
    if not term:
        return get_courses(db, status=CourseStatus.PUBLISHED)

    ts_query = func.plainto_tsquery("english", term)
    ranked = (
        db.query(Course)
        .filter(
            Course.status == CourseStatus.PUBLISHED.value,
            text("search_vector @@ plainto_tsquery('english', :q)").bindparams(q=term),
        )
        .order_by(func.ts_rank(Course.search_vector, ts_query).desc(), Course.created_at.desc())
        .limit(limit)
        .all()
    )
    if ranked:
        return ranked

    pattern = f"%{term}%"
    return (
        db.query(Course)
        .filter(
            Course.status == CourseStatus.PUBLISHED.value,
            or_(
                Course.title.ilike(pattern),
                Course.description.ilike(pattern),
                Course.category.ilike(pattern),
            ),
        )
        .order_by(Course.created_at.desc())
        .limit(limit)
        .all()
    )


def get_course(db: Session, course_id: UUID) -> Optional[Course]:
    return (
        db.query(Course)
        .options(joinedload(Course.sections).joinedload(Section.lessons))
        .filter(Course.id == course_id)
        .first()
    )


def get_published_course(db: Session, course_id: UUID) -> Optional[Course]:
    return (
        db.query(Course)
        .options(joinedload(Course.sections).joinedload(Section.lessons))
        .filter(and_(Course.id == course_id, Course.status == CourseStatus.PUBLISHED.value))
        .first()
    )


def create_course(db: Session, course: CourseCreate, instructor_id: UUID) -> Course:
    db_course = Course(
        title=course.title,
        description=course.description,
        category=getattr(course, "category", None),
        level=getattr(course, "level", None),
        instructor_id=instructor_id,
        price=course.price,
        is_subscription=course.is_subscription,
        thumbnail_url=course.thumbnail_url,
        status=CourseStatus.DRAFT.value,
        show_on_website=bool(getattr(course, "show_on_website", False)),
        video_mode=_as_video_mode(getattr(course, "video_mode", VideoMode.SINGLE)),
    )
    db.add(db_course)
    db.flush()
    if not db_course.slug:
        db_course.slug = slugify_title(db_course.title, str(db_course.id)[:8])
    db.commit()
    db.refresh(db_course)
    _bust_course_cache(db_course)
    return db_course


def _verify_course_owner(course: Course | None, instructor_id: UUID) -> Course:
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found",
        )
    if course.instructor_id != instructor_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to update this course",
        )
    return course


def _apply_video_asset_to_lesson(
    lesson: Lesson,
    asset_id: str,
    status_value: str | None = None,
    duration_seconds: int | None = None,
    max_height: int | None = None,
) -> None:
    from datetime import datetime, timezone

    lesson.video_provider = "bunny"
    if lesson.video_asset_id != asset_id:
        lesson.video_uploaded_at = datetime.now(timezone.utc)
    lesson.video_asset_id = asset_id
    lesson.video_status = status_value or "uploaded"
    lesson.video_duration_seconds = duration_seconds
    lesson.video_max_height = max_height
    if lesson.duration_minutes is None:
        lesson.duration_minutes = 0


def _maybe_sync_lesson_video_title(lesson: Lesson) -> None:
    if lesson.video_asset_id and lesson.title:
        try:
            sync_video_title(lesson.video_asset_id, lesson.title)
        except Exception:
            pass


def _get_or_create_primary_section(
    db: Session, course_id: UUID, section_title: str
) -> Section:
    section = (
        db.query(Section)
        .filter(Section.course_id == course_id)
        .order_by(Section.order_index.asc())
        .first()
    )
    if section:
        section.title = section_title
        db.commit()
        db.refresh(section)
        return section

    section = Section(
        course_id=course_id,
        title=section_title,
        order_index=0,
    )
    db.add(section)
    db.commit()
    db.refresh(section)
    return section


def _sync_lessons_in_section(
    db: Session,
    section: Section,
    lessons_input: list,
) -> None:
    existing_lessons = db.query(Lesson).filter(Lesson.section_id == section.id).all()
    existing_by_id = {lesson.id: lesson for lesson in existing_lessons}
    keep_ids: set[UUID] = set()

    for index, item in enumerate(lessons_input):
        if not item.video_asset_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Lesson {index + 1} in module '{section.title}' is missing a video asset",
            )
        order_index = item.order_index if item.order_index else index
        lesson_title = item.title.strip() if item.title else f"Lesson {index + 1}"

        if item.id and item.id in existing_by_id:
            lesson = existing_by_id[item.id]
            lesson.title = lesson_title
            lesson.description = item.description
            _apply_video_asset_to_lesson(
                lesson,
                item.video_asset_id,
                status_value=item.video_status,
                duration_seconds=item.video_duration_seconds,
                max_height=item.video_max_height,
            )
            lesson.order_index = order_index
            _maybe_sync_lesson_video_title(lesson)
            keep_ids.add(lesson.id)
        else:
            lesson = Lesson(
                section_id=section.id,
                title=lesson_title,
                description=item.description,
                video_provider="bunny",
                video_asset_id=item.video_asset_id,
                video_status=item.video_status or "uploaded",
                video_duration_seconds=item.video_duration_seconds,
                video_max_height=item.video_max_height,
                order_index=order_index,
                duration_minutes=0,
                is_preview=False,
            )
            db.add(lesson)
            db.flush()
            _maybe_sync_lesson_video_title(lesson)
            keep_ids.add(lesson.id)

    for lesson in existing_lessons:
        if lesson.id not in keep_ids:
            db.delete(lesson)


def sync_course_content(
    db: Session,
    course_id: UUID,
    instructor_id: UUID,
    content: CourseContentInput,
) -> Course:
    course = _verify_course_owner(get_course(db, course_id), instructor_id)

    if content.sections is not None:
        course.video_mode = _as_video_mode(content.video_mode or VideoMode.MODULE)
        existing_sections = (
            db.query(Section).filter(Section.course_id == course_id).all()
        )
        existing_by_id = {section.id: section for section in existing_sections}
        keep_section_ids: set[UUID] = set()

        for sec_index, sec_in in enumerate(content.sections):
            if not sec_in.lessons:
                continue
            if sec_in.id and sec_in.id in existing_by_id:
                section = existing_by_id[sec_in.id]
                section.title = sec_in.title.strip() or f"Module {sec_index + 1}"
                section.order_index = sec_in.order_index if sec_in.order_index else sec_index
            else:
                section = Section(
                    course_id=course_id,
                    title=sec_in.title.strip() or f"Module {sec_index + 1}",
                    order_index=sec_in.order_index if sec_in.order_index else sec_index,
                )
                db.add(section)
                db.flush()
            keep_section_ids.add(section.id)
            _sync_lessons_in_section(db, section, sec_in.lessons)

        for section in existing_sections:
            if section.id not in keep_section_ids:
                db.delete(section)

        db.commit()
        course = get_course(db, course_id)
        _bust_course_cache(course)
        return course

    if _as_video_mode(content.video_mode) == VideoMode.SINGLE.value and len(content.lessons) > 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Single video mode allows only one lesson",
        )
    if not content.lessons:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one video lesson is required",
        )

    course.video_mode = _as_video_mode(content.video_mode)
    section = _get_or_create_primary_section(db, course_id, course.title)
    _sync_lessons_in_section(db, section, content.lessons)

    db.commit()
    course = get_course(db, course_id)
    _bust_course_cache(course)
    return course


def create_course_with_content(
    db: Session,
    course: CourseCreate,
    content: CourseContentInput,
    instructor_id: UUID,
) -> Course:
    db_course = create_course(db=db, course=course, instructor_id=instructor_id)
    db_course.video_mode = _as_video_mode(course.video_mode)
    db.commit()
    return sync_course_content(db, db_course.id, instructor_id, content)


def reorder_course_content(
    db: Session,
    course_id: UUID,
    instructor_id: UUID,
    payload,
) -> Course:
    from app.schemas.course import CourseContentReorderInput

    data = (
        payload
        if isinstance(payload, CourseContentReorderInput)
        else CourseContentReorderInput.model_validate(payload)
    )
    course = _verify_course_owner(get_course(db, course_id), instructor_id)

    section_ids = {s.id for s in course.sections}
    for item in data.sections:
        if item.id not in section_ids:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Section {item.id} not in course",
            )
        section = db.query(Section).filter(Section.id == item.id).first()
        if section:
            section.order_index = item.order_index

    lesson_ids = {
        lesson.id
        for section in course.sections
        for lesson in section.lessons
    }
    for item in data.lessons:
        if item.id not in lesson_ids:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Lesson {item.id} not in course",
            )
        lesson = db.query(Lesson).filter(Lesson.id == item.id).first()
        if lesson:
            lesson.order_index = item.order_index

    db.commit()
    course = get_course(db, course_id)
    _bust_course_cache(course)
    return course


def set_course_thumbnail(
    db: Session, course_id: UUID, instructor_id: UUID, thumbnail_url: str
) -> Course:
    course = _verify_course_owner(get_course(db, course_id), instructor_id)
    course.thumbnail_url = thumbnail_url
    db.commit()
    course = get_course(db, course_id)
    _bust_course_cache(course)
    return course


def set_course_thumbnail_for_admin(
    db: Session, course_id: UUID, thumbnail_url: str
) -> Course:
    """Any platform admin may set a course thumbnail (not limited to instructor_id)."""
    course = get_course(db, course_id)
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found",
        )
    course.thumbnail_url = thumbnail_url
    db.commit()
    course = get_course(db, course_id)
    _bust_course_cache(course)
    return course


def delete_course(
    db: Session, course_id: UUID, instructor_id: UUID, deleted_by: UUID
) -> dict:
    from app.services.archive_service import hard_delete_course

    course = get_course(db, course_id)
    if course and course.instructor_id == instructor_id:
        _bust_course_cache(course)
    return hard_delete_course(db, course_id, instructor_id)


def unpublish_course(db: Session, course_id: UUID, instructor_id: UUID) -> Course:
    return update_course(
        db, course_id, CourseUpdate(status=CourseStatus.DRAFT), instructor_id
    )


def update_lesson_for_admin(
    db: Session, lesson_id: UUID, lesson_update: LessonUpdate
) -> Lesson:
    """Platform admin may update any lesson (not limited to instructor_id)."""
    lesson = db.query(Lesson).filter(Lesson.id == lesson_id).first()
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")

    section = db.query(Section).filter(Section.id == lesson.section_id).first()
    course = db.query(Course).filter(Course.id == section.course_id).first() if section else None

    update_data = lesson_update.model_dump(exclude_unset=True)
    if "video_asset_id" in update_data and update_data["video_asset_id"]:
        lesson.video_provider = "bunny"
        lesson.video_asset_id = update_data["video_asset_id"]
        lesson.video_status = update_data.get("video_status") or lesson.video_status or "uploaded"
        lesson.video_duration_seconds = update_data.get("video_duration_seconds")
        lesson.video_max_height = update_data.get("video_max_height")

    for field, value in update_data.items():
        if field == "video_asset_id":
            continue
        setattr(lesson, field, value)

    if "title" in update_data:
        _maybe_sync_lesson_video_title(lesson)

    db.commit()
    db.refresh(lesson)
    if course:
        _bust_course_cache(course)
    return lesson


def update_lesson(
    db: Session, lesson_id: UUID, lesson_update: LessonUpdate, instructor_id: UUID
) -> Lesson:
    lesson = db.query(Lesson).filter(Lesson.id == lesson_id).first()
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")

    section = db.query(Section).filter(Section.id == lesson.section_id).first()
    course = db.query(Course).filter(Course.id == section.course_id).first()
    _verify_course_owner(course, instructor_id)

    update_data = lesson_update.model_dump(exclude_unset=True)
    if "video_asset_id" in update_data and update_data["video_asset_id"]:
        lesson.video_provider = "bunny"
        lesson.video_asset_id = update_data["video_asset_id"]
        lesson.video_status = update_data.get("video_status") or lesson.video_status or "uploaded"
        lesson.video_duration_seconds = update_data.get("video_duration_seconds")
        lesson.video_max_height = update_data.get("video_max_height")

    for field, value in update_data.items():
        if field == "video_asset_id":
            continue
        setattr(lesson, field, value)

    if "title" in update_data:
        _maybe_sync_lesson_video_title(lesson)

    db.commit()
    db.refresh(lesson)
    if course:
        _bust_course_cache(course)
    return lesson


def delete_lesson(db: Session, lesson_id: UUID, instructor_id: UUID) -> None:
    lesson = db.query(Lesson).filter(Lesson.id == lesson_id).first()
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")

    section = db.query(Section).filter(Section.id == lesson.section_id).first()
    course = db.query(Course).filter(Course.id == section.course_id).first()
    _verify_course_owner(course, instructor_id)
    db.delete(lesson)
    db.commit()
    if course:
        _bust_course_cache(course)


def update_course(
    db: Session, course_id: UUID, course_update: CourseUpdate, instructor_id: UUID
) -> Course:
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found",
        )
    if course.instructor_id != instructor_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to update this course",
        )

    previous_status = course.status
    update_data = course_update.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        if field == "status" and hasattr(value, "value"):
            value = value.value
        setattr(course, field, value)

    if "title" in update_data:
        primary = (
            db.query(Section)
            .filter(Section.course_id == course_id)
            .order_by(Section.order_index.asc())
            .first()
        )
        if primary:
            primary.title = course.title

    db.commit()
    db.refresh(course)

    if (
        "status" in update_data
        and previous_status != CourseStatus.PUBLISHED.value
        and course.status == CourseStatus.PUBLISHED.value
    ):
        from app.services.catalog_realtime_service import broadcast_catalog_updated
        from app.services.notification_service import notify_students_new_course

        notify_students_new_course(db, course)
        broadcast_catalog_updated(course.id)

    _bust_course_cache(course)
    return course


def publish_course(db: Session, course_id: UUID, instructor_id: UUID) -> Course:
    course = _verify_course_owner(get_course(db, course_id), instructor_id)
    lessons = [
        lesson
        for section in (course.sections or [])
        for lesson in (section.lessons or [])
        if lesson.video_asset_id
    ]
    if not lessons:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Upload at least one video before publishing",
        )
    pending = [lesson.title for lesson in lessons if lesson.video_asset_id and lesson.video_status != "ready"]
    if pending:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Wait for video processing to finish before publishing",
        )
    return update_course(
        db, course_id, CourseUpdate(status=CourseStatus.PUBLISHED), instructor_id
    )


def create_section(db: Session, section: SectionCreate) -> Section:
    course = db.query(Course).filter(Course.id == section.course_id).first()
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found",
        )

    db_section = Section(
        course_id=section.course_id,
        title=section.title,
        order_index=section.order_index,
    )
    db.add(db_section)
    db.commit()
    db.refresh(db_section)
    if course:
        _bust_course_cache(course)
    return db_section


def create_lesson(db: Session, lesson: LessonCreate) -> Lesson:
    section = db.query(Section).filter(Section.id == lesson.section_id).first()
    if not section:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Section not found",
        )

    if not lesson.video_asset_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Video asset is required",
        )

    db_lesson = Lesson(
        section_id=lesson.section_id,
        title=lesson.title,
        description=lesson.description,
        video_provider="bunny",
        video_asset_id=lesson.video_asset_id,
        video_status=lesson.video_status or "uploaded",
        video_duration_seconds=lesson.video_duration_seconds,
        video_max_height=lesson.video_max_height,
        order_index=lesson.order_index,
        duration_minutes=lesson.duration_minutes or 0,
        is_preview=False,
    )
    db.add(db_lesson)
    db.commit()
    db.refresh(db_lesson)
    course = db.query(Course).filter(Course.id == section.course_id).first()
    if course:
        _bust_course_cache(course)
    return db_lesson


def get_instructor_courses(db: Session, instructor_id: UUID) -> List[Course]:
    return (
        db.query(Course)
        .filter(Course.instructor_id == instructor_id)
        .order_by(Course.created_at.desc())
        .all()
    )


def attach_lesson_video_asset(
    db: Session, instructor_id: UUID, course_id: UUID, lesson_id: UUID, asset_id: str
) -> Lesson:
    course = _verify_course_owner(get_course(db, course_id), instructor_id)
    lesson = (
        db.query(Lesson)
        .join(Section, Lesson.section_id == Section.id)
        .filter(Lesson.id == lesson_id, Section.course_id == course.id)
        .first()
    )
    if not lesson:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")

    details = get_asset_details(asset_id)
    _apply_video_asset_to_lesson(
        lesson,
        asset_id=details.video_id,
        status_value=details.status,
        duration_seconds=details.duration_seconds,
        max_height=details.max_height,
    )
    _maybe_sync_lesson_video_title(lesson)
    db.commit()
    db.refresh(lesson)
    _bust_course_cache(course)
    return lesson
