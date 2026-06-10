from __future__ import annotations

import io
from typing import List, Optional
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.models.course import Course, Lesson, Section
from app.models.student_lesson_note import StudentLessonNote
from app.schemas.student_lesson_note import (
    StudentLessonNoteCreate,
    StudentLessonNoteResponse,
    StudentLessonNoteUpdate,
)
from app.services.video_service import verify_student_enrollment


def _note_response(note: StudentLessonNote) -> StudentLessonNoteResponse:
    lesson = note.lesson
    section = lesson.section if lesson else None
    return StudentLessonNoteResponse(
        id=note.id,
        lesson_id=note.lesson_id,
        lesson_title=lesson.title if lesson else None,
        section_title=section.title if section else None,
        content=note.content,
        timestamp_sec=note.timestamp_sec,
        created_at=note.created_at,
        updated_at=note.updated_at,
    )


def _lesson_in_course(db: Session, course_id: UUID, lesson_id: UUID) -> Optional[Lesson]:
    return (
        db.query(Lesson)
        .join(Section, Lesson.section_id == Section.id)
        .filter(Lesson.id == lesson_id, Section.course_id == course_id)
        .first()
    )


def list_lesson_notes(
    db: Session, student_id: UUID, course_id: UUID, lesson_id: UUID
) -> List[StudentLessonNoteResponse]:
    verify_student_enrollment(db, student_id, course_id)
    if not _lesson_in_course(db, course_id, lesson_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")

    rows = (
        db.query(StudentLessonNote)
        .options(joinedload(StudentLessonNote.lesson).joinedload(Lesson.section))
        .filter(
            StudentLessonNote.student_id == student_id,
            StudentLessonNote.lesson_id == lesson_id,
        )
        .order_by(StudentLessonNote.timestamp_sec.asc().nulls_last(), StudentLessonNote.created_at.asc())
        .all()
    )
    return [_note_response(row) for row in rows]


def list_course_notes(
    db: Session, student_id: UUID, course_id: UUID
) -> List[StudentLessonNoteResponse]:
    verify_student_enrollment(db, student_id, course_id)
    rows = (
        db.query(StudentLessonNote)
        .join(Lesson, StudentLessonNote.lesson_id == Lesson.id)
        .join(Section, Lesson.section_id == Section.id)
        .options(joinedload(StudentLessonNote.lesson).joinedload(Lesson.section))
        .filter(
            StudentLessonNote.student_id == student_id,
            Section.course_id == course_id,
        )
        .order_by(Section.order_index.asc(), Lesson.order_index.asc(), StudentLessonNote.created_at.asc())
        .all()
    )
    return [_note_response(row) for row in rows]


def create_lesson_note(
    db: Session,
    student_id: UUID,
    course_id: UUID,
    lesson_id: UUID,
    payload: StudentLessonNoteCreate,
) -> StudentLessonNoteResponse:
    verify_student_enrollment(db, student_id, course_id)
    if not _lesson_in_course(db, course_id, lesson_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")

    note = StudentLessonNote(
        student_id=student_id,
        lesson_id=lesson_id,
        content=payload.content.strip(),
        timestamp_sec=payload.timestamp_sec,
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    note = (
        db.query(StudentLessonNote)
        .options(joinedload(StudentLessonNote.lesson).joinedload(Lesson.section))
        .filter(StudentLessonNote.id == note.id)
        .first()
    )
    return _note_response(note)


def update_student_note(
    db: Session,
    student_id: UUID,
    note_id: UUID,
    payload: StudentLessonNoteUpdate,
) -> StudentLessonNoteResponse:
    note = (
        db.query(StudentLessonNote)
        .options(joinedload(StudentLessonNote.lesson).joinedload(Lesson.section))
        .filter(StudentLessonNote.id == note_id, StudentLessonNote.student_id == student_id)
        .first()
    )
    if not note:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Note not found")

    note.content = payload.content.strip()
    note.timestamp_sec = payload.timestamp_sec
    db.commit()
    db.refresh(note)
    return _note_response(note)


def _format_timestamp(seconds: int | None) -> str:
    if seconds is None:
        return "General"
    minutes = seconds // 60
    secs = seconds % 60
    return f"{minutes}:{secs:02d}"


def export_course_notes_pdf(
    db: Session, student_id: UUID, course_id: UUID
) -> tuple[bytes, str]:
    verify_student_enrollment(db, student_id, course_id)
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")

    notes = list_course_notes(db, student_id, course_id)
    if not notes:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No notes to export")

    try:
        from reportlab.lib.pagesizes import letter
        from reportlab.lib.units import inch
        from reportlab.pdfgen import canvas
    except ImportError as exc:
        raise RuntimeError("reportlab is required for notes PDF export") from exc

    buffer = io.BytesIO()
    width, height = letter
    c = canvas.Canvas(buffer, pagesize=letter)
    margin = inch
    y = height - margin

    def new_page_if_needed(line_height: float = 14) -> None:
        nonlocal y
        if y < margin + line_height:
            c.showPage()
            y = height - margin

    c.setFont("Helvetica-Bold", 18)
    c.drawString(margin, y, f"Study Notes — {course.title}")
    y -= 28
    c.setFont("Helvetica", 10)
    c.drawString(margin, y, f"Total notes: {len(notes)}")
    y -= 24

    current_section = None
    current_lesson = None
    for note in notes:
        section_title = note.section_title or "Module"
        lesson_title = note.lesson_title or "Lesson"
        if section_title != current_section or lesson_title != current_lesson:
            current_section = section_title
            current_lesson = lesson_title
            new_page_if_needed(20)
            c.setFont("Helvetica-Bold", 12)
            c.drawString(margin, y, f"{section_title} · {lesson_title}")
            y -= 18

        new_page_if_needed(40)
        c.setFont("Helvetica-Bold", 10)
        c.drawString(margin, y, _format_timestamp(note.timestamp_sec))
        y -= 14
        c.setFont("Helvetica", 10)
        for line in note.content.splitlines() or [note.content]:
            wrapped = line or ""
            while len(wrapped) > 90:
                new_page_if_needed(14)
                c.drawString(margin + 12, y, wrapped[:90])
                y -= 14
                wrapped = wrapped[90:]
            new_page_if_needed(14)
            c.drawString(margin + 12, y, wrapped)
            y -= 14
        y -= 8

    c.save()
    safe_title = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in course.title)[:40]
    filename = f"{safe_title or 'course'}-notes.pdf"
    return buffer.getvalue(), filename


def delete_student_note(db: Session, student_id: UUID, note_id: UUID) -> None:
    note = (
        db.query(StudentLessonNote)
        .filter(StudentLessonNote.id == note_id, StudentLessonNote.student_id == student_id)
        .first()
    )
    if not note:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Note not found")
    db.delete(note)
    db.commit()
