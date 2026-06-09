from app.models.user import User, UserRole
from app.models.course import Course, Section, Lesson, CourseStatus
from app.models.enrollment import Enrollment, Progress, EnrollmentStatus
from app.models.payment import Payment, PaymentStatus
from app.models.lesson_engagement import (
    LessonComment,
    LessonReaction,
    LessonWatchBucket,
    LessonWatchSession,
)
from sqlalchemy.orm import relationship

# Add relationships to User model after all models are imported
User.courses = relationship("Course", back_populates="instructor", foreign_keys="[Course.instructor_id]")
User.enrollments = relationship("Enrollment", back_populates="student")
User.payments = relationship("Payment", back_populates="student")

# Add relationship to Course model
Course.payments = relationship("Payment", back_populates="course")
