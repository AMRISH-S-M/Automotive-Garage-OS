from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import AuthContext, assert_branch_access, require_permission
from app.core.database import get_db
from app.models.auth import AuditLog
from app.models.cctv import Camera, CameraEvent
from app.models.core import Branch, JobCard, Part
from app.models.wash import WashBooking
from app.models.workforce import Employee
from app.models.workshop import ServiceBay

router = APIRouter(prefix="/api/digital-twin", tags=["digital-twin"])


@router.get("")
def list_digital_twin_branches(
    auth: AuthContext = Depends(require_permission("inventory:read")),
    db: Session = Depends(get_db),
):
    branches = db.scalars(select(Branch).where(Branch.organization_id == auth.user.organization_id).order_by(Branch.id)).all()
    if not auth.is_org_wide:
        branches = [b for b in branches if b.id in auth.branch_ids]

    all_bays = db.scalars(select(ServiceBay)).all()
    all_cams = db.scalars(select(Camera)).all()
    all_washes = db.scalars(select(WashBooking)).all()

    return [
        {
            "id": b.id,
            "name": b.name,
            "city": b.city,
            "repairBays": b.repair_bays,
            "washBays": b.wash_bays,
            "occupiedBays": sum(1 for bay in all_bays if bay.branch_id == b.id and bay.status == "Occupied"),
            "totalBays": sum(1 for bay in all_bays if bay.branch_id == b.id),
            "activeWashes": sum(
                1 for w in all_washes if w.branch_id == b.id and w.status not in {"Delivered", "Cancelled"}
            ),
            "camerasOnline": sum(1 for c in all_cams if c.branch_id == b.id),
        }
        for b in branches
    ]


@router.get("/{branch_id}")
def get_digital_twin_scene(
    branch_id: str,
    auth: AuthContext = Depends(require_permission("inventory:read")),
    db: Session = Depends(get_db),
):
    assert_branch_access(auth, branch_id)
    branch = db.get(Branch, branch_id)
    if not branch:
        raise HTTPException(status_code=404, detail="Branch not found")

    bays = db.scalars(select(ServiceBay).where(ServiceBay.branch_id == branch_id).order_by(ServiceBay.id)).all()
    jobs_by_id = {j.id: j for j in db.scalars(select(JobCard).where(JobCard.branch_name == branch.name)).all()}
    cams = db.scalars(select(Camera).where(Camera.branch_id == branch_id).order_by(Camera.id)).all()
    wash_q = [
        w
        for w in db.scalars(select(WashBooking).where(WashBooking.branch_id == branch_id)).all()
        if w.status not in {"Delivered", "Cancelled"}
    ]
    parts = db.scalars(select(Part).where(Part.branch_name == branch.name)).all()
    staff = db.scalars(select(Employee).where(Employee.branch_id == branch_id)).all()
    cam_events = db.scalars(
        select(CameraEvent).where(CameraEvent.branch_id == branch_id).order_by(CameraEvent.created_at.desc()).limit(25)
    ).all()
    audit_events = db.scalars(
        select(AuditLog).where(AuditLog.branch_id == branch_id).order_by(AuditLog.id.desc()).limit(25)
    ).all()

    # Arrange bays along main diagonal workshop floor (matching architectural cutaway layout)
    scene_bays = []
    for idx, b in enumerate(bays):
        job = jobs_by_id.get(b.current_job_id) if b.current_job_id else None
        col = idx % 6
        x_pos = -6.5 + col * 3.1
        z_pos = 1.6 - (col % 2) * 0.15 if len(bays) <= 4 else 1.8 - (idx % 2) * 0.35
        scene_bays.append(
            {
                "id": b.id,
                "name": b.name,
                "category": b.category,
                "status": b.status,
                "liftRaised": bool(job and job.status in {"In Progress", "Work in Progress", "QC"}),
                "position": {"x": round(x_pos, 2), "z": round(z_pos, 2)},
                "currentJob": (
                    {
                        "id": job.id,
                        "vehicle": job.vehicle,
                        "reg": job.reg,
                        "tech": job.tech,
                        "status": job.status,
                        "service": job.service,
                    }
                    if job
                    else None
                ),
            }
        )

    scene_cameras = [
        {
            "id": c.id,
            "name": c.name,
            "zone": c.zone,
            "protocol": c.protocol,
            "streamUrl": c.stream_url,
            "status": c.status,
            "position": {"x": c.pos_x, "y": c.pos_y, "z": c.pos_z},
            "eventCount": sum(1 for e in cam_events if e.camera_id == c.id),
        }
        for c in cams
    ]

    replay = []
    for e in cam_events:
        replay.append(
            {
                "source": "cctv",
                "id": e.id,
                "label": f"{e.event_type} ({e.detected_plate or 'Vehicle'})",
                "status": e.review_status,
                "refId": e.linked_job_id or e.camera_id,
                "timestamp": e.created_at.isoformat() if e.created_at else "",
            }
        )
    for a in audit_events:
        replay.append(
            {
                "source": "workflow",
                "id": str(a.id),
                "label": f"{a.action} Â· {a.entity_type}",
                "status": a.actor_role,
                "refId": a.entity_id,
                "timestamp": a.created_at.isoformat() if a.created_at else "",
            }
        )
    replay.sort(key=lambda r: r["timestamp"], reverse=True)

    return {
        "branch": {
            "id": branch.id,
            "name": branch.name,
            "city": branch.city,
            "manager": branch.manager,
            "repairBays": branch.repair_bays,
            "washBays": branch.wash_bays,
        },
        "bays": scene_bays,
        "washQueue": [
            {
                "id": w.id,
                "customerName": w.customer_name,
                "vehicleName": w.vehicle_name,
                "vehicleReg": w.vehicle_reg,
                "slotTime": w.slot_time,
                "staff": w.assigned_staff,
                "status": w.status,
            }
            for w in wash_q
        ],
        "inventorySummary": {
            "totalSkus": len(parts),
            "lowStockCount": sum(1 for p in parts if p.stock <= p.reorder),
            "items": [
                {"id": p.id, "name": p.name, "stock": p.stock, "reorder": p.reorder, "category": p.category}
                for p in parts[:8]
            ],
        },
        "staffOnFloor": [{"id": s.id, "name": s.name, "role": s.role} for s in staff],
        "cameras": scene_cameras,
        "replayEvents": replay[:30],
    }
