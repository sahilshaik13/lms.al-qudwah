from fastapi import APIRouter, BackgroundTasks, Depends, Request, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_active_user, get_db
from app.jobs.email_jobs import send_enrollment_email_job
from app.models.user import User
from app.schemas.payment import (
    CheckoutCompleteRequest,
    CheckoutCompleteResponse,
    CheckoutCreateRequest,
    CheckoutIntentResponse,
)
from app.services.payment_service import create_checkout_intent, fulfill_paid_enrollment, handle_stripe_webhook

router = APIRouter()


@router.post("/checkout/intent", response_model=CheckoutIntentResponse)
def create_intent(
    body: CheckoutCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    data = create_checkout_intent(
        db,
        student_id=current_user.id,
        course_id=body.course_id,
        coupon_code=body.coupon_code,
    )
    return CheckoutIntentResponse.model_validate(data)


@router.post("/checkout/complete", response_model=CheckoutCompleteResponse)
def complete_checkout(
    body: CheckoutCompleteRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    result = fulfill_paid_enrollment(
        db,
        payment_intent_id=body.payment_intent_id,
        student_id=current_user.id,
    )
    if result.created:
        background_tasks.add_task(
            send_enrollment_email_job,
            str(current_user.id),
            str(result.enrollment.course_id),
        )
    return CheckoutCompleteResponse(
        enrolled=True,
        course_id=result.enrollment.course_id,
        enrollment_id=result.enrollment.id,
    )


@router.post("/stripe", status_code=status.HTTP_204_NO_CONTENT)
async def stripe_webhook(
    request: Request,
    db: Session = Depends(get_db),
):
    payload = await request.body()
    signature = request.headers.get("stripe-signature")
    handle_stripe_webhook(db, payload, signature)
