from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import select, text
from sqlalchemy.orm import Session

import app.models.auth  # noqa: F401
import app.models.cctv  # noqa: F401
import app.models.engagement  # noqa: F401
import app.models.finance  # noqa: F401
import app.models.insurance  # noqa: F401
import app.models.inventory  # noqa: F401
import app.models.wash  # noqa: F401
import app.models.workforce  # noqa: F401
import app.models.workshop  # noqa: F401
from app.core.auth import AuthContext, assert_branch_access, record_audit, require_permission
from app.core.config import settings
from app.core.database import Base, SessionLocal, engine, get_db
from app.models.core import Branch, Customer, JobCard, Vehicle, WorkspaceRecord
from app.routers.auth import router as auth_router
from app.routers.cctv import router as cctv_router
from app.routers.communications import router as communications_router
from app.routers.copilot import router as copilot_router
from app.routers.customers import router as customers_router
from app.routers.digital_twin import router as digital_twin_router
from app.routers.finance import router as finance_router
from app.routers.insurance import router as insurance_router
from app.routers.intelligence import router as intelligence_router
from app.routers.inventory import router as inventory_router
from app.routers.portal import router as portal_router
from app.routers.wash import router as wash_router
from app.routers.workforce import router as workforce_router
from app.routers.workshop import router as workshop_router
from app.seed import seed_initial_data
import app.core.live_records  # noqa: F401


@asynccontextmanager
async def lifespan(_: FastAPI):
    if engine.dialect.name == "sqlite":
        Base.metadata.create_all(bind=engine)
    else:
        with engine.connect() as conn:
            if conn.scalar(text("SELECT version_num FROM alembic_version")) != "002_sessions":
                raise RuntimeError("Run alembic upgrade head before starting the API")
    if engine.dialect.name == "sqlite" or settings.seed_demo:
        with SessionLocal() as db:
            seed_initial_data(db)
    yield


app = FastAPI(title=settings.app_name, version=settings.app_version, lifespan=lifespan)


@app.middleware("http")
async def add_security_headers(request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=(), geolocation=()"
    return response

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from app.routers.operations import router as operations_router
from app.routers.directory import router as directory_router
app.include_router(directory_router)
app.include_router(operations_router)
app.include_router(auth_router)
app.include_router(communications_router)
app.include_router(customers_router)
app.include_router(workshop_router)
app.include_router(inventory_router)
app.include_router(finance_router)
app.include_router(wash_router)
app.include_router(workforce_router)
app.include_router(insurance_router)
app.include_router(portal_router)
app.include_router(intelligence_router)
app.include_router(cctv_router)
app.include_router(digital_twin_router)
app.include_router(copilot_router)


class StateSnapshotIn(BaseModel):
    payload: dict


class BranchIn(BaseModel):
    id: str | None = None
    name: str
    city: str
    phone: str
    manager: str
    hours: str = "09:00-19:00"
    repair_bays: int = 4
    wash_bays: int = 2
    status: str = "Active"


class JobCardIn(BaseModel):
    id: str
    branch_name: str
    division: str
    service: str
    customer: str
    vehicle: str
    reg: str
    advisor: str = ""
    tech: str = ""
    bay: str = ""
    status: str = "Checked In"
    job_date: str
    amount: int = 0
    payload: dict = {}


@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    branch_count = len(db.scalars(select(Branch)).all())
    return {"status": "ok", "product": "Automotive Garage OS", "branches": branch_count}


@app.get("/api/health/ready")
def readiness(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ready", "database": engine.dialect.name}


@app.get("/api/branches")
def list_branches(
    auth: AuthContext = Depends(require_permission("branches:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(Branch).order_by(Branch.id)).all()
    if not auth.is_org_wide:
        rows = [b for b in rows if b.id in auth.branch_ids]
    return [
        {
            "id": b.id,
            "name": b.name,
            "city": b.city,
            "phone": b.phone,
            "manager": b.manager,
            "hours": b.hours,
            "repairBays": b.repair_bays,
            "washBays": b.wash_bays,
            "status": b.status,
        }
        for b in rows
    ]


@app.post("/api/branches", status_code=201)
def create_branch(
    body: BranchIn,
    auth: AuthContext = Depends(require_permission("branches:write")),
    db: Session = Depends(get_db),
):
    branch_id = body.id or f"BR-{len(db.scalars(select(Branch)).all()) + 1:02d}"
    if db.get(Branch, branch_id):
        raise HTTPException(status_code=409, detail="Branch ID already exists")
    branch = Branch(
        id=branch_id,
        name=body.name,
        city=body.city,
        phone=body.phone,
        manager=body.manager,
        hours=body.hours,
        repair_bays=body.repair_bays,
        wash_bays=body.wash_bays,
        status=body.status,
    )
    db.add(branch)
    record_audit(db, auth, action="branches.create", entity_type="branch", entity_id=branch.id, branch_id=branch.id, details={"name": branch.name})
    db.commit()
    db.refresh(branch)
    return {"id": branch.id, "name": branch.name, "city": branch.city, "status": branch.status}


@app.get("/api/customers")
def list_customers(
    branch_id: str | None = Query(default=None),
    auth: AuthContext = Depends(require_permission("customers:read")),
    db: Session = Depends(get_db),
):
    if branch_id:
        assert_branch_access(auth, branch_id)
    rows = db.scalars(select(Customer).order_by(Customer.id)).all()
    if branch_id:
        rows = [c for c in rows if c.branch_id == branch_id]
    elif not auth.is_org_wide:
        rows = [c for c in rows if c.branch_id in auth.branch_ids]
    return [
        {"id": c.id, "branchId": c.branch_id, "name": c.name, "phone": c.phone, "email": c.email, "tier": c.tier}
        for c in rows
    ]


@app.get("/api/vehicles")
def list_vehicles(
    auth: AuthContext = Depends(require_permission("customers:read")),
    db: Session = Depends(get_db),
):
    allowed_customers = {
        c.id
        for c in db.scalars(select(Customer)).all()
        if auth.is_org_wide or c.branch_id in auth.branch_ids
    }
    rows = db.scalars(select(Vehicle).order_by(Vehicle.id)).all()
    return [
        {
            "id": v.id,
            "customerId": v.customer_id,
            "regNo": v.reg_no,
            "make": v.make,
            "model": v.model,
            "fuel": v.fuel,
            "year": v.year,
            "odometerKm": v.odometer_km,
        }
        for v in rows
        if v.customer_id in allowed_customers
    ]


@app.get("/api/jobs")
def list_jobs(
    branch_id: str | None = Query(default=None),
    auth: AuthContext = Depends(require_permission("jobs:read")),
    db: Session = Depends(get_db),
):
    if branch_id:
        assert_branch_access(auth, branch_id)
    if auth.user.role_key in {"customer", "portal_user"}:
        return []
    branch_map = {b.id: b.name for b in db.scalars(select(Branch).where(Branch.organization_id == auth.user.organization_id)).all()}
    allowed_names = set(branch_map.values()) if auth.is_org_wide else {branch_map[b] for b in auth.branch_ids if b in branch_map}
    if branch_id and branch_id in branch_map:
        allowed_names = {branch_map[branch_id]}

    rows = db.scalars(select(JobCard).order_by(JobCard.created_at.desc())).all()
    return [
        {
            "id": j.id,
            "branch": j.branch_name,
            "division": j.division,
            "service": j.service,
            "customer": j.customer,
            "vehicle": j.vehicle,
            "reg": j.reg,
            "advisor": j.advisor,
            "tech": j.tech,
            "bay": j.bay,
            "status": j.status,
            "date": j.job_date,
            "amount": j.amount,
            **j.payload,
        }
        for j in rows
        if j.branch_name in allowed_names and j.organization_id == auth.user.organization_id
        and (auth.user.role_key != "technician" or j.tech == auth.user.full_name)
    ]


@app.post("/api/jobs", status_code=201)
def upsert_job(
    body: JobCardIn,
    auth: AuthContext = Depends(require_permission("jobs:write")),
    db: Session = Depends(get_db),
):
    def check_branch(name: str):
        branch = db.scalar(select(Branch).where(Branch.name == name, Branch.organization_id == auth.user.organization_id))
        if not branch:
            raise HTTPException(status_code=404, detail="Unknown branch")
        assert_branch_access(auth, branch.id)
        return branch

    branch_obj = check_branch(body.branch_name)
    existing = db.get(JobCard, body.id)
    if existing:
        if existing.organization_id != auth.user.organization_id:
            raise HTTPException(status_code=403, detail="Account cannot modify this job")
        check_branch(existing.branch_name)
    if auth.user.role_key == "technician" and (
        not existing or existing.tech != auth.user.full_name or body.tech != existing.tech
    ):
        raise HTTPException(status_code=403, detail="Technicians can update only assigned work")
    if existing:
        existing.branch_name = body.branch_name
        existing.division = body.division
        existing.service = body.service
        existing.customer = body.customer
        existing.vehicle = body.vehicle
        existing.reg = body.reg
        existing.advisor = body.advisor
        existing.tech = body.tech
        existing.bay = body.bay
        existing.status = body.status
        existing.job_date = body.job_date
        existing.amount = body.amount
        existing.payload = body.payload
        action = "jobs.update"
    else:
        existing = JobCard(organization_id=auth.user.organization_id, **body.model_dump())
        db.add(existing)
        action = "jobs.create"
    record_audit(
        db,
        auth,
        action=action,
        entity_type="job_card",
        entity_id=existing.id,
        branch_id=branch_obj.id if branch_obj else "ALL",
        details={"status": existing.status, "branch": existing.branch_name},
    )
    db.commit()
    from anyio import from_thread
    from app.core.realtime import workshop_ws
    from_thread.run(workshop_ws.broadcast, auth.user.organization_id, branch_obj.id)
    return {"id": existing.id, "status": existing.status}


def _snapshot_key(auth: AuthContext) -> str:
    # Snapshots contain complete prototype tables. Keep private edits separate
    # from operational endpoints and never expose a global snapshot to a role.
    return f"workspace:{auth.user.organization_id}:{auth.user.id}"


@app.get("/api/state")
def get_workspace_state(
    auth: AuthContext = Depends(require_permission("state:sync")),
    db: Session = Depends(get_db),
):
    rec = db.scalar(select(WorkspaceRecord).where(WorkspaceRecord.kind == _snapshot_key(auth)).limit(1))
    return {"payload": rec.payload if rec else None, "role": auth.user.role_key}


@app.put("/api/state")
def save_workspace_state(
    body: StateSnapshotIn,
    auth: AuthContext = Depends(require_permission("state:sync")),
    db: Session = Depends(get_db),
):
    rec = db.scalar(select(WorkspaceRecord).where(WorkspaceRecord.kind == _snapshot_key(auth)).limit(1))
    if rec:
        rec.payload = body.payload
    else:
        rec = WorkspaceRecord(
            kind=_snapshot_key(auth),
            branch_name="All",
            title="Automotive Garage OS Workspace State",
            status="Active",
            payload=body.payload,
        )
        db.add(rec)
    db.commit()
    return {"saved": True}
