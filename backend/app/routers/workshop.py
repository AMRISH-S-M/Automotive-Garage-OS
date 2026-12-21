import uuid
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import AuthContext, assert_branch_access, record_audit, require_permission
from app.core.database import get_db
from app.core.realtime import workshop_ws
from app.models.core import Branch, JobCard, Customer, Vehicle
from app.models.workshop import EstimateRevision, IntakeInspection, QualityCheck, ServiceBay

router = APIRouter(prefix="/api/workshop", tags=["workshop"])


class CreateJobIn(BaseModel):
    branch_id: str
    division: str = "repair"
    service: str
    customer: str
    vehicle: str
    reg: str
    complaint: str = ""
    advisor: str = ""


class IntakeIn(BaseModel):
    odometer_km: int
    fuel_level: str = "50%"
    visible_damage: str = ""
    belongings: str = ""
    photos: list[str] = []


class EstimateIn(BaseModel):
    items: list[dict]
    discount_amount: int = 0
    gst_rate: float = 0.18


class EstimateDecisionIn(BaseModel):
    decision: str  # Approved | Partial | Rejected
    note: str = ""


class AssignIn(BaseModel):
    tech_name: str
    bay_id: str


class StatusIn(BaseModel):
    status: str


class QcIn(BaseModel):
    passed: bool
    checklist: list[dict] = []
    notes: str = ""


def _get_job_and_branch(db: Session, job_id: str, auth: AuthContext) -> tuple[JobCard, str]:
    job = db.get(JobCard, job_id, with_for_update=True)
    if not job or job.organization_id != auth.user.organization_id or (auth.user.role_key == "technician" and job.tech != auth.user.full_name):
        raise HTTPException(status_code=404, detail="Job card not found")
    branch = db.scalar(select(Branch).where(Branch.name == job.branch_name, Branch.organization_id == auth.user.organization_id))
    if not branch:
        raise HTTPException(404, "Unknown branch")
    branch_id = branch.id
    assert_branch_access(auth, branch_id)
    if auth.user.role_key in {"customer", "portal_user"}:
        owned = db.scalar(select(Vehicle.id).join(Customer).where(
            Vehicle.organization_id == auth.user.organization_id,
            Customer.organization_id == auth.user.organization_id,
            Customer.branch_id == branch_id, Customer.email == auth.user.email, Vehicle.reg_no == job.reg))
        if not owned:
            raise HTTPException(404, "Job card not found")
    return job, branch_id


@router.get("/bays")
def list_bays(
    auth: AuthContext = Depends(require_permission("jobs:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(ServiceBay).order_by(ServiceBay.id)).all()
    if not auth.is_org_wide:
        rows = [b for b in rows if b.branch_id in auth.branch_ids]
    return [
        {
            "id": b.id,
            "branchId": b.branch_id,
            "name": b.name,
            "category": b.category,
            "status": b.status,
            "currentJobId": b.current_job_id,
        }
        for b in rows
    ]


@router.post("/jobs", status_code=201)
async def create_job_card(
    body: CreateJobIn,
    auth: AuthContext = Depends(require_permission("jobs:write")),
    db: Session = Depends(get_db),
):
    assert_branch_access(auth, body.branch_id)
    branch = db.get(Branch, body.branch_id)
    if not branch:
        raise HTTPException(status_code=404, detail="Branch not found")

    prefix = "WD" if body.division == "wash" else "RO"
    job_id = f"{prefix}-{uuid.uuid4().hex[:5].upper()}"
    job = JobCard(
        id=job_id,
        organization_id=auth.user.organization_id,
        branch_name=branch.name,
        division=body.division,
        service=body.service,
        customer=body.customer,
        vehicle=body.vehicle,
        reg=body.reg.upper(),
        advisor=body.advisor or auth.user.full_name,
        status="Checked In",
        job_date=date.today().isoformat(),
        amount=0,
        payload={"complaint": body.complaint},
    )
    db.add(job)
    record_audit(db, auth, action="workshop.job_create", entity_type="job_card", entity_id=job.id, branch_id=branch.id, details={"service": job.service})
    db.commit()
    await workshop_ws.broadcast(auth.user.organization_id, branch.id)
    return {"id": job.id, "branch": job.branch_name, "status": job.status}


@router.post("/jobs/{job_id}/intake", status_code=201)
async def record_intake(
    job_id: str,
    body: IntakeIn,
    auth: AuthContext = Depends(require_permission("jobs:write")),
    db: Session = Depends(get_db),
):
    job, branch_id = _get_job_and_branch(db, job_id, auth)
    rec = IntakeInspection(
        job_card_id=job.id,
        branch_id=branch_id,
        odometer_km=body.odometer_km,
        fuel_level=body.fuel_level,
        visible_damage=body.visible_damage,
        belongings=body.belongings,
        photos=body.photos,
        recorded_by=auth.user.id,
    )
    job.status = "Inspection"
    db.add(rec)
    record_audit(db, auth, action="workshop.intake", entity_type="job_card", entity_id=job.id, branch_id=branch_id, details={"odometer_km": body.odometer_km})
    db.commit()
    await workshop_ws.broadcast(auth.user.organization_id, branch_id)
    return {"jobId": job.id, "status": job.status, "odometerKm": rec.odometer_km}


@router.post("/jobs/{job_id}/estimates", status_code=201)
async def create_estimate(
    job_id: str,
    body: EstimateIn,
    auth: AuthContext = Depends(require_permission("jobs:write")),
    db: Session = Depends(get_db),
):
    job, branch_id = _get_job_and_branch(db, job_id, auth)
    prev_versions = db.scalars(select(EstimateRevision).where(EstimateRevision.job_card_id == job.id)).all()
    next_ver = max([e.version for e in prev_versions], default=0) + 1

    labor_total = sum(int(i.get("amount", 0)) for i in body.items if i.get("type") == "labor")
    parts_total = sum(int(i.get("amount", 0)) for i in body.items if i.get("type") != "labor")
    subtotal = max(0, labor_total + parts_total - body.discount_amount)
    gst_amount = round(subtotal * body.gst_rate)
    grand_total = subtotal + gst_amount

    est = EstimateRevision(
        job_card_id=job.id,
        branch_id=branch_id,
        version=next_ver,
        labor_total=labor_total,
        parts_total=parts_total,
        discount_amount=body.discount_amount,
        gst_amount=gst_amount,
        grand_total=grand_total,
        items=body.items,
        status="Pending",
    )
    job.status = "Estimate Pending"
    job.amount = grand_total
    db.add(est)
    record_audit(db, auth, action="workshop.estimate_create", entity_type="estimate", entity_id=f"{job.id}:v{next_ver}", branch_id=branch_id, details={"grand_total": grand_total})
    db.commit()
    await workshop_ws.broadcast(auth.user.organization_id, branch_id)
    return {"jobId": job.id, "version": next_ver, "grandTotal": grand_total, "status": est.status}


@router.post("/jobs/{job_id}/estimates/{version}/decision")
async def decide_estimate(
    job_id: str,
    version: int,
    body: EstimateDecisionIn,
    auth: AuthContext = Depends(require_permission("portal:read")),
    db: Session = Depends(get_db),
):
    if body.decision not in {"Approved", "Partial", "Rejected"}:
        raise HTTPException(status_code=400, detail="Decision must be Approved, Partial, or Rejected")
    job, branch_id = _get_job_and_branch(db, job_id, auth)
    est = db.scalar(
        select(EstimateRevision).where(EstimateRevision.job_card_id == job.id, EstimateRevision.version == version)
    )
    if not est:
        raise HTTPException(status_code=404, detail="Estimate revision not found")

    latest = db.scalar(select(EstimateRevision.version).where(EstimateRevision.job_card_id == job.id).order_by(EstimateRevision.version.desc()))
    if latest != version or est.status != "Pending":
        raise HTTPException(409, "Only the latest pending revision can be decided")
    if auth.user.role_key not in {"customer", "portal_user", "service_advisor", "branch_admin", "business_admin", "super_admin"}:
        raise HTTPException(403, "Estimate decision not permitted")
    est.status = body.decision
    est.decision_by = auth.user.full_name
    est.decision_note = body.note
    job.status = "Approved" if body.decision in {"Approved", "Partial"} else "Estimate Rejected"
    record_audit(db, auth, action="workshop.estimate_decision", entity_type="estimate", entity_id=f"{job.id}:v{version}", branch_id=branch_id, details={"decision": body.decision})
    db.commit()
    await workshop_ws.broadcast(auth.user.organization_id, branch_id)
    return {"jobId": job.id, "version": version, "decision": est.status, "jobStatus": job.status}


@router.post("/jobs/{job_id}/assign")
async def assign_technician_and_bay(
    job_id: str,
    body: AssignIn,
    auth: AuthContext = Depends(require_permission("jobs:write")),
    db: Session = Depends(get_db),
):
    job, branch_id = _get_job_and_branch(db, job_id, auth)
    if job.status not in {"Approved", "In Progress"}:
        raise HTTPException(409, "Obtain estimate approval before assigning a bay")
    bay = db.get(ServiceBay, body.bay_id, with_for_update=True)
    if not bay or bay.branch_id != branch_id:
        raise HTTPException(status_code=404, detail="Service bay not found in this branch")

    if bay.current_job_id and bay.current_job_id != job.id:
        raise HTTPException(409, "Bay already occupied")
    for previous in db.scalars(select(ServiceBay).where(ServiceBay.current_job_id == job.id, ServiceBay.id != bay.id).with_for_update()):
        previous.current_job_id = ""
        previous.status = "Available"
    bay.status = "Occupied"
    bay.current_job_id = job.id
    job.tech = body.tech_name
    job.bay = bay.name
    job.status = "In Progress"
    record_audit(db, auth, action="workshop.assign", entity_type="job_card", entity_id=job.id, branch_id=branch_id, details={"tech": body.tech_name, "bay": bay.name})
    db.commit()
    await workshop_ws.broadcast(auth.user.organization_id, branch_id)
    return {"jobId": job.id, "tech": job.tech, "bay": bay.name, "status": job.status}


@router.post("/jobs/{job_id}/qc", status_code=201)
async def submit_qc(
    job_id: str,
    body: QcIn,
    auth: AuthContext = Depends(require_permission("jobs:write")),
    db: Session = Depends(get_db),
):
    job, branch_id = _get_job_and_branch(db, job_id, auth)
    if job.status not in {"Quality Control", "In Progress"}:
        raise HTTPException(409, "Quality control requires active work")
    qc = QualityCheck(
        job_card_id=job.id,
        branch_id=branch_id,
        passed=body.passed,
        checklist=body.checklist,
        notes=body.notes,
        qc_by=auth.user.id,
    )
    job.status = "Ready for Delivery" if body.passed else "In Progress"
    if body.passed and job.bay:
        bay = db.scalar(select(ServiceBay).where(ServiceBay.branch_id == branch_id, ServiceBay.current_job_id == job.id))
        if bay:
            bay.status = "Available"
            bay.current_job_id = ""
    db.add(qc)
    record_audit(db, auth, action="workshop.qc", entity_type="job_card", entity_id=job.id, branch_id=branch_id, details={"passed": body.passed})
    db.commit()
    await workshop_ws.broadcast(auth.user.organization_id, branch_id)
    return {"jobId": job.id, "passed": body.passed, "status": job.status}


@router.patch("/jobs/{job_id}/status")
async def update_job_status(
    job_id: str,
    body: StatusIn,
    auth: AuthContext = Depends(require_permission("jobs:write")),
    db: Session = Depends(get_db),
):
    job, branch_id = _get_job_and_branch(db, job_id, auth)
    allowed = {"Ready for Delivery": {"Delivered"}, "In Progress": {"Paused", "Quality Control"},
               "Paused": {"In Progress"}, "Quality Control": {"In Progress"}}
    if body.status not in allowed.get(job.status, set()):
        raise HTTPException(409, "Use the appropriate workflow step before this transition")
    job.status = body.status
    record_audit(db, auth, action="workshop.status", entity_type="job_card", entity_id=job.id, branch_id=branch_id, details={"status": body.status})
    db.commit()
    await workshop_ws.broadcast(auth.user.organization_id, branch_id)
    return {"jobId": job.id, "status": job.status}


@router.get("/jobs/{job_id}/detail")
def get_job_detail(
    job_id: str,
    auth: AuthContext = Depends(require_permission("portal:read")),
    db: Session = Depends(get_db),
):
    job, _ = _get_job_and_branch(db, job_id, auth)
    intakes = db.scalars(select(IntakeInspection).where(IntakeInspection.job_card_id == job.id)).all()
    estimates = db.scalars(select(EstimateRevision).where(EstimateRevision.job_card_id == job.id).order_by(EstimateRevision.version)).all()
    qcs = db.scalars(select(QualityCheck).where(QualityCheck.job_card_id == job.id)).all()
    return {
        "job": {
            "id": job.id,
            "branch": job.branch_name,
            "division": job.division,
            "service": job.service,
            "customer": job.customer,
            "vehicle": job.vehicle,
            "reg": job.reg,
            "tech": job.tech,
            "bay": job.bay,
            "status": job.status,
            "amount": job.amount,
        },
        "intakes": [{"odometerKm": i.odometer_km, "fuelLevel": i.fuel_level, "visibleDamage": i.visible_damage} for i in intakes],
        "estimates": [{"version": e.version, "grandTotal": e.grand_total, "gstAmount": e.gst_amount, "status": e.status} for e in estimates],
        "qc": [{"passed": q.passed, "notes": q.notes} for q in qcs],
    }


@router.websocket("/ws")
async def workshop_websocket(ws: WebSocket):
    import asyncio
    import time
    from fastapi.security import HTTPAuthorizationCredentials
    from starlette.concurrency import run_in_threadpool
    from app.core.auth import get_current_auth
    from app.core.database import SessionLocal
    from app.core.security import decode_access_token

    def scope(token):
        with SessionLocal() as db:
            auth = get_current_auth(HTTPAuthorizationCredentials(scheme="Bearer", credentials=token), db)
            if "jobs:read" not in auth.permissions or auth.user.role_key in {"customer", "portal_user"}:
                raise HTTPException(403)
            return auth.user.organization_id, frozenset(auth.branch_ids), decode_access_token(token)["exp"]

    await ws.accept()
    try:
        token = await asyncio.wait_for(ws.receive_text(), 8)
        while True:
            access = await run_in_threadpool(scope, token)
            workshop_ws.active[ws] = access
            await ws.send_json({"event": "ready"})
            try:
                await asyncio.wait_for(ws.receive_text(), min(60, max(1, access[2] - time.time())))
                break
            except asyncio.TimeoutError:
                continue
    except (HTTPException, asyncio.TimeoutError):
        await ws.close(code=1008)
    except WebSocketDisconnect:
        pass
    finally:
        workshop_ws.active.pop(ws, None)
