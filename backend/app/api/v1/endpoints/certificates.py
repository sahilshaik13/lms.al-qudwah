from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from typing import List

from app.api.deps import get_current_active_user
from app.db.base import get_db
from app.models.user import User
from app.schemas.certificate import CertificateResponse, CertificateVerifyResponse
from app.services.certificate_service import list_student_certificates, verify_certificate

router = APIRouter()


@router.get("/verify/{verify_token}", response_model=CertificateVerifyResponse)
def verify_certificate_public(verify_token: str, db: Session = Depends(get_db)):
    return verify_certificate(db, verify_token)


@router.get("/mine", response_model=List[CertificateResponse])
def list_my_certificates(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    return list_student_certificates(db, current_user.id)
