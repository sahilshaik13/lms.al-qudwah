from sqlalchemy.orm import Session, joinedload
from sqlalchemy import and_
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
from app.services.bunny_stream_service import get_asset_details
from fastapi import HTTPException, status


def get_courses(db: Session, status: Optional[CourseStatus] = None) -> List[Course]:
    query = db.query(Course)
    if status:
        query = query.filter(Course.status == status.value)
    return query.order_by(Course.created_at.desc()).all()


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
        instructor_id=instructor_id,
        price=course.price,
        is_subscription=course.is_subscription,
        thumbnail_url=course.thumbnail_url,
        status=CourseStatus.DRAFT.value,
        video_mode=getattr(course, "video_mode", VideoMode.SINGLE.value),
    )
    db.add(db_course)
    db.flush()
    if not db_course.slug:
        db_course.slug = slugify_title(db_course.title, str(db_course.id)[:8])
    db.commit()
    db.refresh(db_course)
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
    lesson.video_provider = "bunny"
    lesson.video_asset_id = asset_id
    lesson.video_status = status_value or "uploaded"
    lesson.video_duration_seconds = duration_seconds
    lesson.video_max_height = max_height
    if lesson.duration_minutes is None:
        lesson.duration_minutes = 0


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


def sync_course_content(
    db: Session,
    course_id: UUID,
    instructor_id: UUID,
    content: CourseContentInput,
) -> Course:
    course = _verify_course_owner(get_course(db, course_id), instructor_id)

    if content.video_mode == "single" and len(content.lessons) > 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Single video mode allows only one lesson",
        )
    if not content.lessons:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one video lesson is required",
        )

    course.video_mode = content.video_mode
    section = _get_or_create_primary_section(db, course_id, course.title)

    existing_lessons = (
        db.query(Lesson).filter(Lesson.section_id == section.id).all()
    )
    existing_by_id = {lesson.id: lesson for lesson in existing_lessons}
    keep_ids: set[UUID] = set()

    for index, item in enumerate(content.lessons):
        if not item.video_asset_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Lesson {index + 1} is missing a video asset",
            )
        order_index = item.order_index if item.order_index else index
        lesson_title = item.title.strip() if item.title else f"Video {index + 1}"

        if item.id and item.id in existing_by_id:
            lesson = existing_by_id[item.id]
            lesson.title = lesson_title
            lesson.description = item.description
            if item.video_asset_id:
                _apply_video_asset_to_lesson(
                    lesson,
                    item.video_asset_id,
                    status_value=item.video_status,
                    duration_seconds=item.video_duration_seconds,
                    max_height=item.video_max_height,
                )
            lesson.order_index = order_index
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
            keep_ids.add(lesson.id)

    for lesson in existing_lessons:
        if lesson.id not in keep_ids:
            db.delete(lesson)

    db.commit()
    return get_course(db, course_id)


def create_course_with_content(
    db: Session,
    course: CourseCreate,
    content: CourseContentInput,
    instructor_id: UUID,
) -> Course:
    db_course = create_course(db=db, course=course, instructor_id=instructor_id)
    db_course.video_mode = course.video_mode
    db.commit()
    return sync_course_content(db, db_course.id, instructor_id, content)


def set_course_thumbnail(
    db: Session, course_id: UUID, instructor_id: UUID, thumbnail_url: str
) -> Course:
    course = _verify_course_owner(get_course(db, course_id), instructor_id)
    course.thumbnail_url = thumbnail_url
    db.commit()
    return get_course(db, course_id)


def delete_course(db: Session, course_id: UUID, instructor_id: UUID) -> None:
    course = _verify_course_owner(db.query(Course).filter(Course.id == course_id).first(), instructor_id)
    db.delete(course)
    db.commit()


def unpublish_course(db: Session, course_id: UUID, instructor_id: UUID) -> Course:
    return update_course(
        db, course_id, CourseUpdate(status=CourseStatus.DRAFT), instructor_id
    )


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

    db.commit()
    db.refresh(lesson)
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
    db.commit()
    db.refresh(lesson)
    return lesson
