import uuid
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import AuthContext, assert_branch_access, record_audit, require_permission
from app.core.database import get_db
from app.models.core import Branch, JobCard
from app.models.wash import WashBooking, WashService

router = APIRouter(prefix="/api/wash", tags=["car-wash"])

DEFAULT_SLOTS = ["09:00", "10:00", "11:00", "12:00", "14:00", "15:00", "16:00", "17:00"]


class WashBookingIn(BaseModel):
    branch_id: str
    service_id: str
    customer_name: str
    vehicle_name: str = ""
    vehicle_reg: str
    slot_date: str = ""
    slot_time: str = "10:00"
    booking_type: str = "Scheduled"


class WashStageIn(BaseModel):
    status: str
    assigned_staff: str = ""


@router.get("/services")
def list_wash_services(
    auth: AuthContext = Depends(require_permission("jobs:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(WashService).where(WashService.is_active.is_(True))).all()
    return [
        {
            "id": s.id,
            "category": s.category,
            "name": s.name,
            "description": s.description,
            "price": s.price,
            "durationMins": s.duration_mins,
            "vehicleCategory": s.vehicle_category,
            "gstRate": s.gst_rate,
        }
        for s in rows
    ]


@router.get("/slots")
def get_wash_slots(
    branch_id: str = Query(...),
    slot_date: str = Query(default=""),
    auth: AuthContext = Depends(require_permission("jobs:read")),
    db: Session = Depends(get_db),
):
    assert_branch_access(auth, branch_id)
    branch = db.get(Branch, branch_id)
    if not branch:
        raise HTTPException(status_code=404, detail="Branch not found")
    day = slot_date or date.today().isoformat()

    bookings = db.scalars(
        select(WashBooking).where(
            WashBooking.branch_id == branch_id,
            WashBooking.slot_date == day,
            WashBooking.status != "Cancelled",
        )
    ).all()
    counts: dict[str, int] = {}
    for b in bookings:
        counts[b.slot_time] = counts.get(b.slot_time, 0) + 1

    return [
        {
            "time": t,
            "capacity": branch.wash_bays,
            "booked": counts.get(t, 0),
            "available": max(0, branch.wash_bays - counts.get(t, 0)),
        }
        for t in DEFAULT_SLOTS
    ]


@router.post("/bookings", status_code=201)
def create_wash_booking(
    body: WashBookingIn,
    auth: AuthContext = Depends(require_permission("jobs:read")),
    db: Session = Depends(get_db),
):
    assert_branch_access(auth, body.branch_id)
    branch = db.get(Branch, body.branch_id, with_for_update=True)
    if not branch:
        raise HTTPException(status_code=404, detail="Branch not found")
    svc = db.get(WashService, body.service_id)
    if not svc or not svc.is_active:
        raise HTTPException(status_code=404, detail="Wash service not found")

    day = body.slot_date or date.today().isoformat()
    try:
        day = date.fromisoformat(day).isoformat()
    except ValueError:
        raise HTTPException(422, "Invalid booking date")
    if body.booking_type == "Scheduled":
        slots = get_wash_slots(body.branch_id, day, auth, db)
        if not any(s["time"] == body.slot_time and s["available"] > 0 for s in slots):
            raise HTTPException(409, "Choose another time slot")
    elif body.booking_type not in {"Walk-in", "Walk In", "WalkIn"}:
        raise HTTPException(422, "Unsupported booking type")
    reg_norm = body.vehicle_reg.strip().upper()
    job_id = f"WD-{uuid.uuid4().hex[:5].upper()}"
    booking_id = f"WB-{uuid.uuid4().hex[:6].upper()}"

    # Create unified JobCard so Vehicle Digital Passport captures wash + repair history together
    job = JobCard(
        id=job_id,
        organization_id=auth.user.organization_id,
        branch_name=branch.name,
        division="wash",
        service=svc.name,
        customer=body.customer_name.strip(),
        vehicle=body.vehicle_name.strip() or "Customer Vehicle",
        reg=reg_norm,
        advisor=auth.user.full_name,
        status="Booked" if body.booking_type == "Scheduled" else "In Queue",
        job_date=day,
        amount=round(svc.price * (1 + svc.gst_rate)),
        payload={"washBookingId": booking_id, "slotTime": body.slot_time},
    )
    db.add(job)
    db.flush()

    booking = WashBooking(
        id=booking_id,
        branch_id=branch.id,
        service_id=svc.id,
        customer_name=body.customer_name.strip(),
        vehicle_name=body.vehicle_name.strip(),
        vehicle_reg=reg_norm,
        slot_date=day,
        slot_time=body.slot_time,
        booking_type=body.booking_type,
        status=job.status,
        job_card_id=job.id,
    )
    db.add(booking)
    record_audit(db, auth, action="wash.booking_create", entity_type="wash_booking", entity_id=booking.id, branch_id=branch.id, details={"service": svc.name, "reg": reg_norm})
    db.commit()
    return {"id": booking.id, "jobCardId": job.id, "status": booking.status, "slotDate": day, "slotTime": body.slot_time}


@router.patch("/bookings/{booking_id}/stage")
def update_wash_stage(
    booking_id: str,
    body: WashStageIn,
    auth: AuthContext = Depends(require_permission("jobs:write")),
    db: Session = Depends(get_db),
):
    booking = db.get(WashBooking, booking_id, with_for_update=True)
    if not booking:
        raise HTTPException(status_code=404, detail="Wash booking not found")
    assert_branch_access(auth, booking.branch_id)

    if booking.status in {"Delivered", "Cancelled"} or body.status not in {
        "In Queue", "Washing", "Detailing", "Drying", "QC", "Ready", "Delivered", "Cancelled"
    }:
        raise HTTPException(409, "Invalid wash transition")
    if body.status == "Delivered" and booking.status in {"Booked", "In Queue"}:
        raise HTTPException(409, "Start wash work before delivery")
    booking.status = body.status
    if body.assigned_staff:
        booking.assigned_staff = body.assigned_staff

    if booking.job_card_id:
        job = db.get(JobCard, booking.job_card_id)
        if job:
            job.status = body.status
            if body.assigned_staff:
                job.tech = body.assigned_staff

    record_audit(db, auth, action="wash.stage_update", entity_type="wash_booking", entity_id=booking.id, branch_id=booking.branch_id, details={"status": body.status})
    db.commit()
    return {"id": booking.id, "status": booking.status, "assignedStaff": booking.assigned_staff}


@router.get("/queue")
def list_wash_queue(
    branch_id: str | None = Query(default=None),
    auth: AuthContext = Depends(require_permission("jobs:read")),
    db: Session = Depends(get_db),
):
    if branch_id:
        assert_branch_access(auth, branch_id)
    rows = db.scalars(select(WashBooking).order_by(WashBooking.created_at.desc())).all()
    out = []
    for b in rows:
        if branch_id and b.branch_id != branch_id:
            continue
        if b.branch_id not in auth.branch_ids:
            continue
        out.append(
            {
                "id": b.id,
                "branchId": b.branch_id,
                "customerName": b.customer_name,
                "vehicleReg": b.vehicle_reg,
                "slotDate": b.slot_date,
                "slotTime": b.slot_time,
                "status": b.status,
                "jobCardId": b.job_card_id,
            }
        )
    return out
