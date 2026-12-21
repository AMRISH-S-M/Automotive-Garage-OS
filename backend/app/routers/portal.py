import uuid
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import AuthContext, assert_branch_access, record_audit, require_permission
from app.core.database import get_db
from app.models.core import Branch, Customer, JobCard, Vehicle
from app.models.engagement import CustomerFeedback, LoyaltyEntry, RetentionCampaign
from app.models.workshop import EstimateRevision, IntakeInspection, QualityCheck

router = APIRouter(prefix="/api", tags=["portal-retention"])


class FeedbackIn(BaseModel):
    branch_id: str
    customer_id: str
    job_card_id: str = ""
    kind: str = "Feedback"
    rating: int = 5
    comment: str = ""


class ResolveFeedbackIn(BaseModel):
    resolution_note: str


class LoyaltyAwardIn(BaseModel):
    customer_id: str
    branch_id: str
    points_delta: int
    reason: str
    reference_id: str = ""


class CampaignIn(BaseModel):
    branch_id: str = "ALL"
    name: str
    segment: str
    channel: str = "whatsapp"
    message: str


def _check_customer(db, auth, customer_id, branch_id=None):
    customer = db.get(Customer, customer_id)
    if not customer or customer.organization_id != auth.user.organization_id or (branch_id and branch_id != customer.branch_id):
        raise HTTPException(404, "Customer not found")
    assert_branch_access(auth, customer.branch_id)
    if auth.user.role_key in {"customer", "portal_user"} and customer.email != auth.user.email:
        raise HTTPException(403, "Customer account mismatch")


@router.get("/portal/journey/{job_id}")
def get_vehicle_journey(
    job_id: str,
    auth: AuthContext = Depends(require_permission("portal:read")),
    db: Session = Depends(get_db),
):
    from app.routers.workshop import _get_job_and_branch
    job, _ = _get_job_and_branch(db, job_id, auth)

    has_intake = db.scalar(select(IntakeInspection).where(IntakeInspection.job_card_id == job.id).limit(1)) is not None
    estimates = db.scalars(select(EstimateRevision).where(EstimateRevision.job_card_id == job.id)).all()
    has_estimate = len(estimates) > 0
    is_approved = any(e.status in {"Approved", "Partial"} for e in estimates)
    qcs = db.scalars(select(QualityCheck).where(QualityCheck.job_card_id == job.id)).all()
    qc_passed = any(q.passed for q in qcs)

    stages = [
        {"stage": "Vehicle Received", "completed": True},
        {"stage": "Inspection", "completed": has_intake or job.status in {"Inspection", "Estimate Pending", "Approved", "In Progress", "Ready for Delivery", "Delivered"}},
        {"stage": "Estimate Sent", "completed": has_estimate or job.status in {"Estimate Pending", "Approved", "In Progress", "Ready for Delivery", "Delivered"}},
        {"stage": "Approved", "completed": is_approved or job.status in {"Approved", "In Progress", "Ready for Delivery", "Delivered"}},
        {"stage": "Work in Progress", "completed": job.status in {"In Progress", "Ready for Delivery", "Delivered"}},
        {"stage": "QC Passed", "completed": qc_passed or job.status in {"Ready for Delivery", "Delivered"}},
        {"stage": "Delivered", "completed": job.status == "Delivered"},
    ]
    return {"jobId": job.id, "vehicle": job.vehicle, "reg": job.reg, "currentStatus": job.status, "stages": stages}


@router.post("/portal/feedback", status_code=201)
def submit_feedback(
    body: FeedbackIn,
    auth: AuthContext = Depends(require_permission("portal:read")),
    db: Session = Depends(get_db),
):
    assert_branch_access(auth, body.branch_id)
    _check_customer(db, auth, body.customer_id, body.branch_id)
    fb = CustomerFeedback(
        id=f"FB-{uuid.uuid4().hex[:6].upper()}",
        branch_id=body.branch_id,
        customer_id=body.customer_id,
        job_card_id=body.job_card_id,
        kind=body.kind,
        rating=max(1, min(5, body.rating)),
        comment=body.comment.strip(),
        status="Open" if (body.kind == "Complaint" or body.rating <= 2) else "Resolved",
    )
    db.add(fb)
    record_audit(db, auth, action="portal.feedback", entity_type="feedback", entity_id=fb.id, branch_id=body.branch_id, details={"kind": fb.kind, "rating": fb.rating})
    db.commit()
    return {"id": fb.id, "kind": fb.kind, "rating": fb.rating, "status": fb.status}


@router.patch("/portal/feedback/{feedback_id}/resolve")
def resolve_feedback(
    feedback_id: str,
    body: ResolveFeedbackIn,
    auth: AuthContext = Depends(require_permission("customers:write")),
    db: Session = Depends(get_db),
):
    fb = db.get(CustomerFeedback, feedback_id)
    if not fb:
        raise HTTPException(status_code=404, detail="Feedback record not found")
    assert_branch_access(auth, fb.branch_id)
    fb.status = "Resolved"
    fb.resolution_note = body.resolution_note.strip()
    record_audit(db, auth, action="portal.feedback_resolve", entity_type="feedback", entity_id=fb.id, branch_id=fb.branch_id)
    db.commit()
    return {"id": fb.id, "status": fb.status}


@router.post("/portal/loyalty/award", status_code=201)
def award_loyalty(
    body: LoyaltyAwardIn,
    auth: AuthContext = Depends(require_permission("customers:write")),
    db: Session = Depends(get_db),
):
    assert_branch_access(auth, body.branch_id)
    _check_customer(db, auth, body.customer_id, body.branch_id)
    entry = LoyaltyEntry(
        customer_id=body.customer_id,
        branch_id=body.branch_id,
        points_delta=body.points_delta,
        reason=body.reason.strip(),
        reference_id=body.reference_id,
    )
    db.add(entry)
    db.commit()
    rows = db.scalars(select(LoyaltyEntry).where(LoyaltyEntry.customer_id == body.customer_id)).all()
    balance = sum(r.points_delta for r in rows)
    return {"customerId": body.customer_id, "pointsDelta": body.points_delta, "balance": balance}


@router.get("/portal/loyalty/{customer_id}")
def get_loyalty(
    customer_id: str,
    auth: AuthContext = Depends(require_permission("portal:read")),
    db: Session = Depends(get_db),
):
    _check_customer(db, auth, customer_id)
    rows = db.scalars(select(LoyaltyEntry).where(LoyaltyEntry.customer_id == customer_id).order_by(LoyaltyEntry.id.desc())).all()
    return {
        "customerId": customer_id,
        "balance": sum(r.points_delta for r in rows),
        "history": [{"pointsDelta": r.points_delta, "reason": r.reason, "ref": r.reference_id} for r in rows],
    }


@router.get("/retention/segments")
def retention_segments(
    auth: AuthContext = Depends(require_permission("customers:read")),
    db: Session = Depends(get_db),
):
    customers = [c for c in db.scalars(select(Customer)).all() if c.branch_id in auth.branch_ids]
    vehicles = db.scalars(select(Vehicle)).all()
    open_complaints = {
        f.customer_id
        for f in db.scalars(select(CustomerFeedback)).all()
        if f.kind == "Complaint" and f.status == "Open"
    }
    veh_counts: dict[str, int] = {}
    for v in vehicles:
        veh_counts[v.customer_id] = veh_counts.get(v.customer_id, 0) + 1

    multi_vehicle = [c.id for c in customers if veh_counts.get(c.id, 0) >= 2]
    unresolved = [c.id for c in customers if c.id in open_complaints]
    opted_out = [c.id for c in customers if isinstance(c.comm_preferences, dict) and c.comm_preferences.get("whatsapp") is False]

    return {
        "totalCustomers": len(customers),
        "multiVehicleOwners": multi_vehicle,
        "unresolvedComplaints": unresolved,
        "whatsappOptedOut": opted_out,
    }


@router.post("/retention/campaigns", status_code=201)
def create_retention_campaign(
    body: CampaignIn,
    auth: AuthContext = Depends(require_permission("customers:write")),
    db: Session = Depends(get_db),
):
    if body.branch_id != "ALL":
        assert_branch_access(auth, body.branch_id)
    customers = [
        c
        for c in db.scalars(select(Customer)).all()
        if (body.branch_id == "ALL" and (c.branch_id in auth.branch_ids)) or c.branch_id == body.branch_id
    ]
    channel = body.channel.lower()
    eligible = []
    skipped = 0
    for c in customers:
        prefs = c.comm_preferences if isinstance(c.comm_preferences, dict) else {}
        if prefs.get(channel, True) is False:
            skipped += 1
        else:
            eligible.append(c.id)

    camp = RetentionCampaign(
        id=f"CMP-{uuid.uuid4().hex[:6].upper()}",
        branch_id=body.branch_id,
        name=body.name.strip(),
        segment=body.segment,
        channel=channel,
        message=body.message.strip(),
        recipients=eligible,
        skipped_no_consent=skipped,
        status="Simulated",
        created_by=auth.user.id,
    )
    db.add(camp)
    record_audit(db, auth, action="retention.campaign_create", entity_type="campaign", entity_id=camp.id, branch_id=body.branch_id, details={"recipients": len(eligible), "skipped_no_consent": skipped})
    db.commit()
    return {"id": camp.id, "recipientsCount": len(eligible), "skippedNoConsent": skipped, "status": camp.status}
