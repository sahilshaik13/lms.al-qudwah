from fastapi import APIRouter
from app.api.v1.endpoints import (
    auth,
    consent,
    courses,
    enrollments,
    admin,
    certificates,
    notifications,
    payments,
    playback,
)

api_router = APIRouter()
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(consent.router, prefix="/consent", tags=["consent"])
api_router.include_router(courses.router, prefix="/courses", tags=["courses"])
api_router.include_router(enrollments.router, prefix="/student", tags=["enrollments"])
api_router.include_router(playback.router, prefix="/student", tags=["playback"])
api_router.include_router(payments.router, prefix="/student", tags=["payments"])
api_router.include_router(payments.router, prefix="/webhooks", tags=["webhooks"])
api_router.include_router(certificates.router, prefix="/certificates", tags=["certificates"])
api_router.include_router(notifications.router, prefix="/notifications", tags=["notifications"])
api_router.include_router(admin.router, prefix="/admin", tags=["admin"])
