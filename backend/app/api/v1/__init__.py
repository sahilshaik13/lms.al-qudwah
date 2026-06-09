from fastapi import APIRouter
from app.api.v1.endpoints import auth, courses, enrollments, admin

api_router = APIRouter()
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(courses.router, prefix="/courses", tags=["courses"])
api_router.include_router(enrollments.router, prefix="/student", tags=["enrollments"])
api_router.include_router(admin.router, prefix="/admin", tags=["admin"])
