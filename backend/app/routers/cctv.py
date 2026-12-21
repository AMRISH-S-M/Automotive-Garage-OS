import uuid
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import AuthContext, assert_branch_access, record_audit, require_permission
from app.core.database import get_db
from app.models.cctv import Camera, CameraEvent

router = APIRouter(prefix="/api/cctv", tags=["smart-cctv"])


class CameraIn(BaseModel):
    branch_id: str
    name: str
    zone: str
    protocol: str = "SIMULATED"
    stream_url: str = ""
    pos_x: float = 0.0
    pos_y: float = 3.2
    pos_z: float = 0.0


class CameraEventIn(BaseModel):
    camera_id: str
    event_type: str
    detected_plate: str = ""
    confidence: float = 0.92
    snapshot_url: str = ""


class EventReviewIn(BaseModel):
    decision: str  # Confirmed | Dismissed
    linked_job_id: str = ""


@router.get("/cameras")
def list_cameras(
    branch_id: str | None = Query(default=None),
    auth: AuthContext = Depends(require_permission("jobs:read")),
    db: Session = Depends(get_db),
):
    if branch_id:
        assert_branch_access(auth, branch_id)
    rows = db.scalars(select(Camera).order_by(Camera.id)).all()
    return [
        {
            "id": c.id,
            "branchId": c.branch_id,
            "name": c.name,
            "zone": c.zone,
            "protocol": c.protocol,
            "streamUrl": c.stream_url,
            "position": {"x": c.pos_x, "y": c.pos_y, "z": c.pos_z},
            "status": c.status,
        }
        for c in rows
        if (branch_id and c.branch_id == branch_id)
        or (not branch_id and (c.branch_id in auth.branch_ids))
    ]


@router.post("/cameras", status_code=201)
def register_camera(
    body: CameraIn,
    auth: AuthContext = Depends(require_permission("users:write")),
    db: Session = Depends(get_db),
):
    assert_branch_access(auth, body.branch_id)
    cam = Camera(
        id=f"CAM-{uuid.uuid4().hex[:5].upper()}",
        branch_id=body.branch_id,
        name=body.name.strip(),
        zone=body.zone.strip(),
        protocol=body.protocol.upper(),
        stream_url=body.stream_url.strip(),
        pos_x=body.pos_x,
        pos_y=body.pos_y,
        pos_z=body.pos_z,
        status="Simulated" if body.protocol.upper() == "SIMULATED" else "Online",
    )
    db.add(cam)
    record_audit(db, auth, action="cctv.camera_register", entity_type="camera", entity_id=cam.id, branch_id=cam.branch_id)
    db.commit()
    return {"id": cam.id, "branchId": cam.branch_id, "name": cam.name, "status": cam.status}


@router.post("/events", status_code=201)
def ingest_camera_event(
    body: CameraEventIn,
    auth: AuthContext = Depends(require_permission("jobs:write")),
    db: Session = Depends(get_db),
):
    cam = db.get(Camera, body.camera_id)
    if not cam:
        raise HTTPException(status_code=404, detail="Camera not found")
    assert_branch_access(auth, cam.branch_id)

    # AI/Camera detections always enter Pending Review â€” never auto-confirm operational records
    ev = CameraEvent(
        id=f"CEV-{uuid.uuid4().hex[:8].upper()}",
        camera_id=cam.id,
        branch_id=cam.branch_id,
        event_type=body.event_type,
        detected_plate=body.detected_plate.strip().upper(),
        confidence=max(0.0, min(1.0, body.confidence)),
        snapshot_url=body.snapshot_url,
        review_status="Pending Review",
    )
    db.add(ev)
    db.commit()
    return {
        "id": ev.id,
        "cameraId": cam.id,
        "detectedPlate": ev.detected_plate,
        "confidence": ev.confidence,
        "reviewStatus": ev.review_status,
    }


@router.post("/events/{event_id}/review")
def review_camera_event(
    event_id: str,
    body: EventReviewIn,
    auth: AuthContext = Depends(require_permission("jobs:write")),
    db: Session = Depends(get_db),
):
    if body.decision not in {"Confirmed", "Dismissed"}:
        raise HTTPException(status_code=400, detail="Decision must be Confirmed or Dismissed")
    ev = db.get(CameraEvent, event_id)
    if not ev:
        raise HTTPException(status_code=404, detail="Camera event not found")
    assert_branch_access(auth, ev.branch_id)

    ev.review_status = body.decision
    ev.reviewed_by = auth.user.id
    if body.linked_job_id:
        ev.linked_job_id = body.linked_job_id
    record_audit(db, auth, action="cctv.event_review", entity_type="camera_event", entity_id=ev.id, branch_id=ev.branch_id, details={"decision": body.decision, "linked_job_id": ev.linked_job_id})
    db.commit()
    return {"id": ev.id, "reviewStatus": ev.review_status, "linkedJobId": ev.linked_job_id}


@router.get("/events")
def list_camera_events(
    branch_id: str | None = Query(default=None),
    auth: AuthContext = Depends(require_permission("jobs:read")),
    db: Session = Depends(get_db),
):
    if branch_id:
        assert_branch_access(auth, branch_id)
    rows = db.scalars(select(CameraEvent).order_by(CameraEvent.created_at.desc()).limit(100)).all()
    return [
        {
            "id": e.id,
            "cameraId": e.camera_id,
            "branchId": e.branch_id,
            "eventType": e.event_type,
            "detectedPlate": e.detected_plate,
            "confidence": e.confidence,
            "linkedJobId": e.linked_job_id,
            "reviewStatus": e.review_status,
        }
        for e in rows
        if (branch_id and e.branch_id == branch_id)
        or (not branch_id and (e.branch_id in auth.branch_ids))
    ]
