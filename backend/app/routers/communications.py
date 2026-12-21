from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.auth import AuthContext, get_current_auth, record_audit
from app.core.database import get_db
from app.models.auth import AuditLog
from app.services.email import EmailSendError, send_email

router = APIRouter(prefix="/api/communications", tags=["communications"])

EMAIL_ALLOWED_ROLES = {
    "super_admin",
    "business_admin",
    "branch_admin",
    "service_advisor",
    "workshop_manager",
    "billing",
    "accounts_finance",
}

BILLING_EMAIL_ROLES = {
    "super_admin",
    "business_admin",
    "branch_admin",
    "service_advisor",
    "billing",
    "accounts_finance",
}


class SendEmailRequest(BaseModel):
    to: str = Field(..., min_length=3, max_length=320)
    subject: str = Field(..., min_length=1, max_length=200)
    body: str = Field(..., min_length=1, max_length=20000)
    category: Literal["feedback", "reminder", "bill", "custom"] = "custom"
    customer_id: str | None = None
    work_order_id: str | None = None
    branch_id: str | None = None


class SendEmailResponse(BaseModel):
    id: str
    status: str = "sent"
    to: str
    subject: str
    category: str
    sent_by: str
    role_key: str


@router.post("/email", response_model=SendEmailResponse)
def send_customer_email(
    payload: SendEmailRequest,
    auth: AuthContext = Depends(get_current_auth),
    db: Session = Depends(get_db),
):
    role_key = auth.user.role_key
    if role_key not in EMAIL_ALLOWED_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Role '{role_key}' is not permitted to send customer emails",
        )
    if payload.category == "bill" and role_key not in BILLING_EMAIL_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Role '{role_key}' is not permitted to send billing emails",
        )

    html_body = payload.body.replace("\n", "<br>")
    reply_to = auth.user.email if getattr(auth.user, "email", None) else None

    try:
        result = send_email(
            to=payload.to.strip(),
            subject=payload.subject.strip(),
            html=f"<div style=\"font-family: sans-serif; line-height: 1.5;\">{html_body}</div>",
            text=payload.body,
            reply_to=reply_to,
        )
    except EmailSendError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    message_id = str(result.get("id") or "")
    target_branch = payload.branch_id or (auth.branch_ids[0] if auth.branch_ids else "ALL")

    record_audit(
        db,
        auth,
        action="communication.email.sent",
        entity_type="customer_email",
        entity_id=message_id or payload.work_order_id or payload.customer_id or payload.to,
        branch_id=target_branch,
        details={
            "to": payload.to.strip(),
            "subject": payload.subject.strip(),
            "category": payload.category,
            "customer_id": payload.customer_id,
            "work_order_id": payload.work_order_id,
            "resend_id": message_id,
            "role_key": role_key,
        },
    )
    db.commit()

    return SendEmailResponse(
        id=message_id,
        to=payload.to.strip(),
        subject=payload.subject.strip(),
        category=payload.category,
        sent_by=auth.user.full_name or auth.user.email,
        role_key=role_key,
    )


@router.get("/email/logs")
def list_email_logs(
    limit: int = Query(default=25, ge=1, le=100),
    auth: AuthContext = Depends(get_current_auth),
    db: Session = Depends(get_db),
):
    if auth.user.role_key not in EMAIL_ALLOWED_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Role '{auth.user.role_key}' is not permitted to view email logs",
        )

    stmt = (
        select(AuditLog)
        .where(AuditLog.action == "communication.email.sent")
        .order_by(desc(AuditLog.created_at))
        .limit(limit)
    )
    rows = db.scalars(stmt).all()
    return [
        {
            "id": row.entity_id,
            "created_at": row.created_at.isoformat() if row.created_at else None,
            "actor_user_id": row.actor_user_id,
            "branch_id": row.branch_id,
            "metadata": row.details or {},
        }
        for row in rows
    ]
