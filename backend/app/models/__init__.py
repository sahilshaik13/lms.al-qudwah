from app.models.user import User, UserRole
from app.models.course import Course, Section, Lesson, CourseStatus
from app.models.enrollment import Enrollment, Progress, EnrollmentStatus
from app.models.payment import Payment, PaymentStatus
from app.models.lesson_engagement import (
    LessonComment,
    LessonReaction,
    LessonWatchBucket,
    LessonWatchSession,
    WatchEvent,
)
from app.models.quiz import Quiz, QuizAttempt, QuizQuestion
from app.models.certificate import Certificate
from app.models.lesson_resource import LessonResource
from app.models.notification import Notification
from app.models.learning_activity import LearningActivity
from app.models.record_archive import RecordArchive
from app.models.student_lesson_note import StudentLessonNote
from app.models.course_review import CourseReview
from app.models.course_announcement import CourseAnnouncement
from app.models.coupon import Coupon
from app.models.cookie_consent import CookieConsentRecord
from app.models.user_device_session import UserDeviceSession
from app.models.video_playback_lock import VideoPlaybackLock
from sqlalchemy.orm import relationship

# Add relationships to User model after all models are imported
User.courses = relationship("Course", back_populates="instructor", foreign_keys="[Course.instructor_id]")
User.enrollments = relationship("Enrollment", back_populates="student")
User.payments = relationship(
    "Payment", back_populates="student", foreign_keys="[Payment.student_id]"
)

# Add relationship to Course model
Course.payments = relationship(
    "Payment", back_populates="course", cascade="all, delete-orphan"
)
