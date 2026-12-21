import uuid
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import AuthContext, assert_branch_access, record_audit, require_permission
from app.core.database import get_db
from app.models.insurance import InsuranceClaim, SupplierPayment
from app.models.inventory import PurchaseOrder, Supplier

router = APIRouter(prefix="/api", tags=["insurance-suppliers"])


class ClaimCreateIn(BaseModel):
    branch_id: str
    job_card_id: str = ""
    vehicle_reg: str
    insurer_name: str
    policy_number: str
    policy_valid_till: str = ""
    accident_summary: str = ""
    damage_photos: list[str] = []
    estimated_amount: int = 0
    pending_docs: list[str] = []


class SurveyorAssignIn(BaseModel):
    surveyor_name: str
    surveyor_phone: str = ""


class ClaimDecisionIn(BaseModel):
    approved: bool
    approved_amount: int = 0
    deductible_amount: int = 0


class ClaimSettleIn(BaseModel):
    settled_amount: int


class SupplierPayIn(BaseModel):
    branch_id: str
    purchase_order_id: str = ""
    amount: int
    mode: str = "Bank Transfer"
    reference_no: str = ""


@router.get("/insurance/claims")
def list_claims(
    branch_id: str | None = Query(default=None),
    auth: AuthContext = Depends(require_permission("jobs:read")),
    db: Session = Depends(get_db),
):
    if branch_id:
        assert_branch_access(auth, branch_id)
    rows = db.scalars(select(InsuranceClaim).order_by(InsuranceClaim.created_at.desc())).all()
    return [
        {
            "id": c.id,
            "branchId": c.branch_id,
            "vehicleReg": c.vehicle_reg,
            "insurerName": c.insurer_name,
            "policyNumber": c.policy_number,
            "estimatedAmount": c.estimated_amount,
            "approvedAmount": c.approved_amount,
            "deductibleAmount": c.deductible_amount,
            "settledAmount": c.settled_amount,
            "status": c.status,
            "surveyorName": c.surveyor_name,
        }
        for c in rows
        if (branch_id and c.branch_id == branch_id)
        or (not branch_id and (c.branch_id in auth.branch_ids))
    ]


@router.post("/insurance/claims", status_code=201)
def register_claim(
    body: ClaimCreateIn,
    auth: AuthContext = Depends(require_permission("jobs:write")),
    db: Session = Depends(get_db),
):
    assert_branch_access(auth, body.branch_id)
    claim = InsuranceClaim(
        id=f"CLM-{uuid.uuid4().hex[:6].upper()}",
        branch_id=body.branch_id,
        job_card_id=body.job_card_id,
        vehicle_reg=body.vehicle_reg.strip().upper(),
        insurer_name=body.insurer_name.strip(),
        policy_number=body.policy_number.strip(),
        policy_valid_till=body.policy_valid_till,
        accident_summary=body.accident_summary.strip(),
        damage_photos=body.damage_photos,
        estimated_amount=body.estimated_amount,
        pending_docs=body.pending_docs,
        status="Registered",
    )
    db.add(claim)
    record_audit(db, auth, action="insurance.claim_create", entity_type="insurance_claim", entity_id=claim.id, branch_id=claim.branch_id)
    db.commit()
    return {"id": claim.id, "status": claim.status, "vehicleReg": claim.vehicle_reg}


@router.patch("/insurance/claims/{claim_id}/surveyor")
def assign_surveyor(
    claim_id: str,
    body: SurveyorAssignIn,
    auth: AuthContext = Depends(require_permission("jobs:write")),
    db: Session = Depends(get_db),
):
    claim = db.get(InsuranceClaim, claim_id, with_for_update=True)
    if not claim:
        raise HTTPException(status_code=404, detail="Insurance claim not found")
    assert_branch_access(auth, claim.branch_id)

    if claim.status not in {"Registered", "Surveyor Assigned"}:
        raise HTTPException(409, "Claim already decided")
    claim.surveyor_name = body.surveyor_name.strip()
    claim.surveyor_phone = body.surveyor_phone.strip()
    claim.status = "Surveyor Assigned"
    record_audit(db, auth, action="insurance.surveyor_assign", entity_type="insurance_claim", entity_id=claim.id, branch_id=claim.branch_id)
    db.commit()
    return {"id": claim.id, "status": claim.status, "surveyorName": claim.surveyor_name}


@router.patch("/insurance/claims/{claim_id}/decision")
def decide_claim(
    claim_id: str,
    body: ClaimDecisionIn,
    auth: AuthContext = Depends(require_permission("jobs:write")),
    db: Session = Depends(get_db),
):
    claim = db.get(InsuranceClaim, claim_id, with_for_update=True)
    if not claim:
        raise HTTPException(status_code=404, detail="Insurance claim not found")
    assert_branch_access(auth, claim.branch_id)

    if claim.status != "Surveyor Assigned":
        raise HTTPException(409, "Assign a surveyor before deciding a claim")
    if min(body.approved_amount, body.deductible_amount) < 0 or (body.approved and not body.approved_amount):
        raise HTTPException(422, "Invalid claim amounts")
    claim.approved_amount = body.approved_amount if body.approved else 0
    claim.deductible_amount = body.deductible_amount
    claim.status = "Approved" if body.approved else "Rejected"
    record_audit(db, auth, action="insurance.claim_decision", entity_type="insurance_claim", entity_id=claim.id, branch_id=claim.branch_id, details={"approved": body.approved, "approved_amount": claim.approved_amount})
    db.commit()
    return {"id": claim.id, "status": claim.status, "approvedAmount": claim.approved_amount, "deductibleAmount": claim.deductible_amount}


@router.post("/insurance/claims/{claim_id}/settle")
def settle_claim(
    claim_id: str,
    body: ClaimSettleIn,
    auth: AuthContext = Depends(require_permission("billing:write")),
    db: Session = Depends(get_db),
):
    claim = db.get(InsuranceClaim, claim_id, with_for_update=True)
    if not claim:
        raise HTTPException(status_code=404, detail="Insurance claim not found")
    assert_branch_access(auth, claim.branch_id)

    if claim.status not in {"Approved", "Part Settled"} or not 0 < body.settled_amount <= claim.approved_amount - claim.settled_amount:
        raise HTTPException(409, "Settlement exceeds the outstanding approved amount or claim is closed")
    claim.settled_amount += body.settled_amount
    claim.status = "Settled" if claim.settled_amount == claim.approved_amount else "Part Settled"
    record_audit(db, auth, action="insurance.claim_settle", entity_type="insurance_claim", entity_id=claim.id, branch_id=claim.branch_id, details={"settled": body.settled_amount})
    db.commit()
    return {"id": claim.id, "status": claim.status, "settledAmount": claim.settled_amount}


@router.get("/suppliers/performance")
def supplier_performance(
    auth: AuthContext = Depends(require_permission("inventory:read")),
    db: Session = Depends(get_db),
):
    suppliers = db.scalars(select(Supplier).where(Supplier.organization_id == auth.user.organization_id)).all()
    pos = db.scalars(select(PurchaseOrder)).all()
    payments = db.scalars(select(SupplierPayment)).all()

    out = []
    for s in suppliers:
        s_pos = [p for p in pos if p.supplier_id == s.id and (p.branch_id in auth.branch_ids)]
        received = [p for p in s_pos if p.status == "Received"]
        total_billed = sum(p.qty * p.unit_cost for p in received)
        s_paid = sum(pay.amount for pay in payments if pay.supplier_id == s.id and (pay.branch_id in auth.branch_ids))
        out.append(
            {
                "id": s.id,
                "name": s.name,
                "creditDays": s.credit_days,
                "totalOrders": len(s_pos),
                "receivedOrders": len(received),
                "fulfilmentRate": round((len(received) / len(s_pos)) * 100) if s_pos else 100,
                "totalPayable": total_billed,
                "totalPaid": s_paid,
                "outstandingBalance": max(0, total_billed - s_paid),
            }
        )
    return out


@router.post("/suppliers/{supplier_id}/payments", status_code=201)
def record_supplier_payment(
    supplier_id: str,
    body: SupplierPayIn,
    auth: AuthContext = Depends(require_permission("billing:write")),
    db: Session = Depends(get_db),
):
    assert_branch_access(auth, body.branch_id)
    if body.amount <= 0:
        raise HTTPException(422, "Payment must be positive")
    if body.purchase_order_id:
        po = db.get(PurchaseOrder, body.purchase_order_id)
        if not po or po.branch_id != body.branch_id or po.supplier_id != supplier_id:
            raise HTTPException(409, "Purchase order must match supplier and branch")
    if not db.scalar(select(Supplier).where(Supplier.id == supplier_id, Supplier.organization_id == auth.user.organization_id)):
        raise HTTPException(status_code=404, detail="Supplier not found")
    pay = SupplierPayment(
        id=f"SPAY-{uuid.uuid4().hex[:6].upper()}",
        supplier_id=supplier_id,
        branch_id=body.branch_id,
        purchase_order_id=body.purchase_order_id,
        amount=body.amount,
        mode=body.mode,
        reference_no=body.reference_no,
        recorded_by=auth.user.id,
    )
    db.add(pay)
    record_audit(db, auth, action="suppliers.payment", entity_type="supplier_payment", entity_id=pay.id, branch_id=body.branch_id, details={"supplier_id": supplier_id, "amount": body.amount})
    db.commit()
    return {"id": pay.id, "supplierId": supplier_id, "amount": pay.amount}
