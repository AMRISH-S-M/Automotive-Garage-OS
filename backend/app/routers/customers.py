import re
import uuid
from fastapi import Request, Response, APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import AuthContext, assert_branch_access, record_audit, require_permission
from app.core.database import get_db
from app.models.core import Branch, Customer, Invoice, JobCard, Vehicle, VehicleDocument

router = APIRouter(prefix="/api", tags=["customers-vehicles"])


class CustomerIn(BaseModel):
    branch_id: str
    name: str
    phone: str
    email: str = ""
    address: str = ""
    comm_preferences: dict = {"sms": True, "whatsapp": True, "email": True}
    tier: str = "Standard"


class VehicleIn(BaseModel):
    customer_id: str
    reg_no: str
    make: str
    model: str
    variant: str = ""
    fuel: str = "Petrol"
    year: int = 2022
    vin: str = ""
    engine_no: str = ""
    odometer_km: int = 0
    insurance_provider: str = ""
    insurance_policy_no: str = ""
    insurance_valid_till: str = ""


class VehicleDocIn(BaseModel):
    doc_type: str
    title: str
    file_url: str


def _norm_reg(reg: str) -> str:
    return re.sub(r"\s+", " ", reg.strip().upper())


@router.post("/customers", status_code=201)
def create_customer(
    body: CustomerIn,
    auth: AuthContext = Depends(require_permission("customers:write")),
    db: Session = Depends(get_db),
):
    assert_branch_access(auth, body.branch_id)
    if not db.get(Branch, body.branch_id):
        raise HTTPException(status_code=404, detail="Branch not found")

    phone_clean = body.phone.strip()
    existing = db.scalar(select(Customer).where(Customer.phone == phone_clean))
    if existing:
        raise HTTPException(status_code=409, detail=f"Customer with phone '{phone_clean}' already exists ({existing.id})")

    cust = Customer(
        id=f"CU-{uuid.uuid4().hex[:6].upper()}",
        organization_id=auth.user.organization_id,
        branch_id=body.branch_id,
        name=body.name.strip(),
        phone=phone_clean,
        email=body.email.strip().lower(),
        address=body.address.strip(),
        comm_preferences=body.comm_preferences,
        tier=body.tier,
    )
    db.add(cust)
    record_audit(db, auth, action="customers.create", entity_type="customer", entity_id=cust.id, branch_id=cust.branch_id, details={"name": cust.name})
    db.commit()
    return {"id": cust.id, "branchId": cust.branch_id, "name": cust.name, "phone": cust.phone, "tier": cust.tier}


@router.get("/customers/{customer_id}")
def get_customer_profile(
    customer_id: str,
    auth: AuthContext = Depends(require_permission("customers:read")),
    db: Session = Depends(get_db),
):
    cust = db.get(Customer, customer_id)
    if not cust:
        raise HTTPException(status_code=404, detail="Customer not found")
    assert_branch_access(auth, cust.branch_id)

    vehicles = db.scalars(select(Vehicle).where(Vehicle.customer_id == cust.id)).all()
    reg_set = {v.reg_no for v in vehicles}
    jobs = [
        j
        for j in db.scalars(select(JobCard).order_by(JobCard.created_at.desc())).all()
        if j.reg in reg_set or j.customer == cust.name
    ]
    return {
        "id": cust.id,
        "branchId": cust.branch_id,
        "name": cust.name,
        "phone": cust.phone,
        "email": cust.email,
        "address": cust.address,
        "commPreferences": cust.comm_preferences,
        "tier": cust.tier,
        "vehicles": [
            {"id": v.id, "regNo": v.reg_no, "make": v.make, "model": v.model, "fuel": v.fuel, "year": v.year, "odometerKm": v.odometer_km}
            for v in vehicles
        ],
        "serviceHistory": [
            {"id": j.id, "division": j.division, "service": j.service, "vehicle": j.vehicle, "reg": j.reg, "status": j.status, "date": j.job_date, "amount": j.amount}
            for j in jobs
        ],
    }


@router.post("/vehicles", status_code=201)
def create_vehicle(
    body: VehicleIn,
    auth: AuthContext = Depends(require_permission("customers:write")),
    db: Session = Depends(get_db),
):
    cust = db.get(Customer, body.customer_id)
    if not cust:
        raise HTTPException(status_code=404, detail="Customer not found")
    assert_branch_access(auth, cust.branch_id)

    reg_norm = _norm_reg(body.reg_no)
    if db.scalar(select(Vehicle).where(Vehicle.reg_no == reg_norm)):
        raise HTTPException(status_code=409, detail=f"Vehicle '{reg_norm}' is already registered")
    if body.vin.strip() and db.scalar(select(Vehicle).where(Vehicle.vin == body.vin.strip().upper())):
        raise HTTPException(status_code=409, detail="Vehicle with this VIN already exists")

    veh = Vehicle(
        id=f"VH-{uuid.uuid4().hex[:6].upper()}",
        organization_id=auth.user.organization_id,
        customer_id=cust.id,
        reg_no=reg_norm,
        make=body.make.strip(),
        model=body.model.strip(),
        variant=body.variant.strip(),
        fuel=body.fuel,
        year=body.year,
        vin=body.vin.strip().upper(),
        engine_no=body.engine_no.strip().upper(),
        odometer_km=body.odometer_km,
        insurance_provider=body.insurance_provider.strip(),
        insurance_policy_no=body.insurance_policy_no.strip(),
        insurance_valid_till=body.insurance_valid_till.strip(),
    )
    db.add(veh)
    record_audit(db, auth, action="vehicles.create", entity_type="vehicle", entity_id=veh.id, branch_id=cust.branch_id, details={"reg_no": reg_norm})
    db.commit()
    return {"id": veh.id, "customerId": veh.customer_id, "regNo": veh.reg_no, "make": veh.make, "model": veh.model}


@router.get("/vehicles/search")
def search_vehicles(
    q: str = Query(default="", min_length=1),
    auth: AuthContext = Depends(require_permission("customers:read")),
    db: Session = Depends(get_db),
):
    term = q.strip().lower()
    allowed_customers = {
        c.id: c
        for c in db.scalars(select(Customer)).all()
        if c.branch_id in auth.branch_ids
    }
    rows = db.scalars(select(Vehicle)).all()
    matches = []
    for v in rows:
        cust = allowed_customers.get(v.customer_id)
        if not cust:
            continue
        haystack = f"{v.reg_no} {v.vin} {v.make} {v.model} {cust.name} {cust.phone}".lower()
        if term in haystack:
            matches.append(
                {
                    "id": v.id,
                    "regNo": v.reg_no,
                    "make": v.make,
                    "model": v.model,
                    "fuel": v.fuel,
                    "year": v.year,
                    "odometerKm": v.odometer_km,
                    "customerId": cust.id,
                    "customerName": cust.name,
                    "branchId": cust.branch_id,
                }
            )
    return matches


@router.get("/vehicles/{vehicle_id}/passport")
def get_vehicle_passport(
    vehicle_id: str,
    auth: AuthContext = Depends(require_permission("customers:read")),
    db: Session = Depends(get_db),
):
    veh = db.get(Vehicle, vehicle_id)
    if not veh:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    cust = db.get(Customer, veh.customer_id)
    if not cust:
        raise HTTPException(status_code=404, detail="Owner not found")
    assert_branch_access(auth, cust.branch_id)

    from app.models.workshop import EstimateRevision, IntakeInspection
    from app.models.inventory import StockMovement
    allowed = select(Branch.name).where(Branch.id.in_(auth.branch_ids))
    jobs = db.scalars(select(JobCard).where(JobCard.reg == veh.reg_no, JobCard.organization_id == auth.user.organization_id, JobCard.branch_name.in_(allowed)).order_by(JobCard.created_at.desc())).all()
    job_ids = {j.id for j in jobs}
    invoices = [
        inv
        for inv in db.scalars(select(Invoice).order_by(Invoice.created_at.desc())).all()
        if inv.job_id in job_ids
    ]
    docs = db.scalars(select(VehicleDocument).where(VehicleDocument.vehicle_id == veh.id).order_by(VehicleDocument.created_at.desc())).all()

    return {
        "vehicle": {
            "id": veh.id,
            "regNo": veh.reg_no,
            "make": veh.make,
            "model": veh.model,
            "variant": veh.variant,
            "fuel": veh.fuel,
            "year": veh.year,
            "vin": veh.vin,
            "engineNo": veh.engine_no,
            "odometerKm": veh.odometer_km,
            "insurance": {
                "provider": veh.insurance_provider,
                "policyNo": veh.insurance_policy_no,
                "validTill": veh.insurance_valid_till,
            },
        },
        "owner": {
            "id": cust.id,
            "name": cust.name,
            "phone": cust.phone,
            "email": cust.email,
            "tier": cust.tier,
            "branchId": cust.branch_id,
        },
        "estimates": [{"jobId": e.job_card_id, "version": e.version, "total": e.grand_total, "status": e.status, "items": e.items}
                      for e in db.scalars(select(EstimateRevision).where(EstimateRevision.job_card_id.in_(job_ids)))],
        "inspections": [{"jobId": i.job_card_id, "damage": i.visible_damage, "photos": i.photos, "odometer": i.odometer_km}
                        for i in db.scalars(select(IntakeInspection).where(IntakeInspection.job_card_id.in_(job_ids)))],
        "partsAllocated": [{"jobId": m.reference_id, "partId": m.part_id, "quantity": -m.qty_delta}
                           for m in db.scalars(select(StockMovement).where(StockMovement.reference_id.in_(job_ids), StockMovement.movement_type == "ALLOCATE"))],
        "timeline": [
            {
                "jobId": j.id,
                "complaint": j.payload.get("complaint", ""),
                "division": j.division,
                "service": j.service,
                "branch": j.branch_name,
                "status": j.status,
                "date": j.job_date,
                "amount": j.amount,
            }
            for j in jobs
        ],
        "invoices": [
            {"id": inv.id, "jobId": inv.job_id, "status": inv.status, "paid": inv.paid}
            for inv in invoices
        ],
        "documents": [
            {
                "id": d.id,
                "docType": d.doc_type,
                "title": d.title,
                "fileUrl": d.file_url,
                "createdAt": d.created_at.isoformat() if d.created_at else None,
            }
            for d in docs
        ],
    }


@router.post("/vehicles/{vehicle_id}/documents", status_code=201)
def attach_vehicle_document(
    vehicle_id: str,
    body: VehicleDocIn,
    auth: AuthContext = Depends(require_permission("customers:write")),
    db: Session = Depends(get_db),
):
    veh = db.get(Vehicle, vehicle_id)
    if not veh:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    cust = db.get(Customer, veh.customer_id)
    if not cust:
        raise HTTPException(status_code=404, detail="Owner not found")
    assert_branch_access(auth, cust.branch_id)

    doc = VehicleDocument(
        id=f"DOC-{uuid.uuid4().hex[:8].upper()}",
        vehicle_id=veh.id,
        branch_id=cust.branch_id,
        doc_type=body.doc_type.strip(),
        title=body.title.strip(),
        file_url=body.file_url.strip(),
        uploaded_by=auth.user.id,
    )
    db.add(doc)
    record_audit(db, auth, action="vehicles.document_attach", entity_type="vehicle_document", entity_id=doc.id, branch_id=cust.branch_id, details={"vehicle_id": veh.id, "doc_type": doc.doc_type})
    db.commit()
    return {"id": doc.id, "vehicleId": doc.vehicle_id, "docType": doc.doc_type, "title": doc.title}


@router.post("/vehicles/{vehicle_id}/evidence", status_code=201)
async def upload_evidence(vehicle_id: str, request: Request, title: str = Query(min_length=1, max_length=160),
                          auth: AuthContext = Depends(require_permission("customers:write")), db: Session = Depends(get_db)):
    from app.models.session import Evidence
    owner = db.scalar(select(Customer).join(Vehicle).where(Vehicle.id == vehicle_id, Customer.organization_id == auth.user.organization_id))
    if not owner:
        raise HTTPException(404, "Vehicle not found")
    assert_branch_access(auth, owner.branch_id)
    signatures = {"image/jpeg": b"\xff\xd8\xff", "image/png": b"\x89PNG\r\n\x1a\n", "application/pdf": b"%PDF-"}
    mime = request.headers.get("content-type", "")
    if mime not in signatures:
        raise HTTPException(415, "Choose a JPEG, PNG or PDF")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > 5 * 1024 * 1024:
            raise HTTPException(413, "Maximum size is 5 MiB")
        data.extend(chunk)
    if not data.startswith(signatures[mime]):
        raise HTTPException(415, "Unexpected file format")
    key = "DOC-" + uuid.uuid4().hex
    url = f"/api/evidence/{key}"
    db.add(Evidence(id=key, content_type=mime, content=bytes(data)))
    db.add(VehicleDocument(id=key, vehicle_id=vehicle_id, branch_id=owner.branch_id, doc_type=mime,
                           title=title, file_url=url, uploaded_by=auth.user.id))
    record_audit(db, auth, "evidence.upload", "vehicle_document", key, owner.branch_id)
    db.commit()
    return {"id": key, "url": url}


@router.get("/evidence/{key}")
def download_evidence(key: str, auth: AuthContext = Depends(require_permission("customers:read")), db: Session = Depends(get_db)):
    from app.models.session import Evidence
    doc = db.get(VehicleDocument, key)
    if not doc:
        raise HTTPException(404)
    assert_branch_access(auth, doc.branch_id)
    file = db.get(Evidence, key)
    if not file:
        raise HTTPException(404)
    record_audit(db, auth, "evidence.download", "vehicle_document", key, doc.branch_id)
    response = Response(file.content, media_type=file.content_type, headers={"Cache-Control": "private, no-store",
                        "Content-Disposition": "attachment", "Content-Security-Policy": "sandbox"})
    db.commit()
    return response
