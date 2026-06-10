"""In-app notifications (quiz pass, certificates, etc.)."""

from uuid import UUID

from sqlalchemy.orm import Session

from app.models.course import Course
from app.models.notification import Notification
from app.models.user import User


def create_notification(
    db: Session,
    user_id: UUID,
    notification_type: str,
    title: str,
    body: str | None = None,
) -> Notification:
    row = Notification(
        user_id=user_id,
        type=notification_type,
        title=title,
        body=body,
    )
    db.add(row)
    db.flush()
    return row


def list_notifications(db: Session, user_id: UUID, limit: int = 30) -> tuple[list[Notification], int]:
    rows = (
        db.query(Notification)
        .filter(Notification.user_id == user_id)
        .order_by(Notification.created_at.desc())
        .limit(limit)
        .all()
    )
    unread = (
        db.query(Notification)
        .filter(Notification.user_id == user_id, Notification.is_read.is_(False))
        .count()
    )
    return rows, unread


def mark_notification_read(db: Session, user_id: UUID, notification_id: UUID) -> Notification | None:
    row = (
        db.query(Notification)
        .filter(Notification.id == notification_id, Notification.user_id == user_id)
        .first()
    )
    if not row:
        return None
    row.is_read = True
    db.commit()
    db.refresh(row)
    return row


def notify_students_new_course(db: Session, course: Course) -> int:
    """Notify all students when a course is published for the first time."""
    student_ids = [
        row[0]
        for row in db.query(User.id).filter(User.role == "student").all()
    ]
    if not student_ids:
        return 0

    title = "New course available"
    body = (
        f'"{course.title}" is now in the catalog — browse courses and enroll when you are ready.'
    )
    for user_id in student_ids:
        create_notification(db, user_id, "new_course", title, body)
    db.commit()
    return len(student_ids)


def mark_all_notifications_read(db: Session, user_id: UUID) -> int:
    updated = (
        db.query(Notification)
        .filter(Notification.user_id == user_id, Notification.is_read.is_(False))
        .update({Notification.is_read: True}, synchronize_session=False)
    )
    db.commit()
    return int(updated or 0)
