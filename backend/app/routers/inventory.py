import uuid
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import AuthContext, assert_branch_access, record_audit, require_permission
from app.core.database import get_db
from app.models.core import Branch, Part, JobCard
from app.models.inventory import PurchaseOrder, StockMovement, Supplier

router = APIRouter(prefix="/api/inventory", tags=["inventory"])


class AllocateIn(BaseModel):
    job_id: str
    qty: int


class TransferIn(BaseModel):
    source_part_id: str
    target_branch_id: str
    qty: int


class PurchaseOrderIn(BaseModel):
    branch_id: str
    supplier_id: str
    part_id: str
    qty: int
    unit_cost: int = 0


def _branch_id_for_name(db: Session, branch_name: str) -> str:
    b = db.scalar(select(Branch).where(Branch.name == branch_name))
    if not b:
        raise HTTPException(404, "Unknown stock location")
    return b.id


@router.get("/parts")
def list_parts(
    low_stock_only: bool = Query(default=False),
    auth: AuthContext = Depends(require_permission("inventory:read")),
    db: Session = Depends(get_db),
):
    branch_map = {b.id: b.name for b in db.scalars(select(Branch).where(Branch.organization_id == auth.user.organization_id)).all()}
    allowed_names = set(branch_map.values()) if auth.is_org_wide else {branch_map[b] for b in auth.branch_ids if b in branch_map}

    rows = db.scalars(select(Part).order_by(Part.id)).all()
    out = []
    for p in rows:
        if p.category == "Archived" or p.branch_name not in allowed_names:
            continue
        if low_stock_only and p.stock > p.reorder:
            continue
        out.append(
            {
                "id": p.id,
                "branch": p.branch_name,
                "oem": p.oem,
                "name": p.name,
                "category": p.category,
                "stock": p.stock,
                "reorder": p.reorder,
                "cost": p.cost,
                "price": p.price,
            }
        )
    return out


@router.post("/parts/{part_id}/reservation/{action}")
def change_reservation(part_id: str, action: str, body: AllocateIn,
                       auth: AuthContext = Depends(require_permission("inventory:write")), db: Session = Depends(get_db)):
    if action not in {"reserve", "release", "consume"} or body.qty <= 0:
        raise HTTPException(422, "Use a positive quantity and reserve, release or consume")
    part = db.get(Part, part_id, with_for_update=True)
    if not part or part.organization_id != auth.user.organization_id:
        raise HTTPException(404, "Part not found")
    bid = _branch_id_for_name(db, part.branch_name)
    assert_branch_access(auth, bid)
    job = db.get(JobCard, body.job_id, with_for_update=True)
    if not job or job.organization_id != auth.user.organization_id or job.branch_name != part.branch_name:
        raise HTTPException(404, "Job not found in the stock branch")
    held = -sum(db.scalars(select(StockMovement.qty_delta).where(
        StockMovement.part_id == part.id, StockMovement.reference_id == job.id,
        StockMovement.movement_type.in_(["RESERVE", "RELEASE"]))))
    if action == "reserve":
        if job.status in {"Delivered", "Cancelled", "Completed"} or body.qty > part.stock:
            raise HTTPException(409, "Job closed or available stock exceeded")
    elif body.qty > held:
        raise HTTPException(409, "Reserved quantity exceeded")

    def move(kind, qty):
        part.stock += qty
        db.add(StockMovement(part_id=part.id, branch_name=part.branch_name, movement_type=kind,
                             qty_delta=qty, reference_id=job.id, actor_user_id=auth.user.id))

    if action == "reserve":
        move("RESERVE", -body.qty)
        held += body.qty
    else:
        move("RELEASE", body.qty)
        held -= body.qty
        if action == "consume":
            move("ALLOCATE", -body.qty)
    record_audit(db, auth, "inventory." + action, "part", part.id, bid, {"job": job.id, "quantity": body.qty})
    result = {"held": held, "available": part.stock, "lowStock": part.stock <= part.reorder}
    db.commit()
    return result


@router.post("/parts/{part_id}/allocate")
def allocate_part_to_job(
    part_id: str,
    body: AllocateIn,
    auth: AuthContext = Depends(require_permission("inventory:write")),
    db: Session = Depends(get_db),
):
    if body.qty <= 0:
        raise HTTPException(status_code=400, detail="Quantity must be positive")

    part = db.scalar(select(Part).where(Part.id == part_id).with_for_update())
    if not part:
        raise HTTPException(status_code=404, detail="Part not found")
    branch_id = _branch_id_for_name(db, part.branch_name)
    assert_branch_access(auth, branch_id)

    if part.stock < body.qty:
        raise HTTPException(status_code=409, detail=f"Insufficient stock: available {part.stock}, requested {body.qty}")

    part.stock -= body.qty
    db.add(
        StockMovement(
            part_id=part.id,
            branch_name=part.branch_name,
            movement_type="ALLOCATE",
            qty_delta=-body.qty,
            reference_id=body.job_id,
            actor_user_id=auth.user.id,
        )
    )
    record_audit(db, auth, action="inventory.allocate", entity_type="part", entity_id=part.id, branch_id=branch_id, details={"job_id": body.job_id, "qty": body.qty})
    db.commit()
    return {"partId": part.id, "remainingStock": part.stock, "jobId": body.job_id}


@router.post("/transfer")
def transfer_stock(
    body: TransferIn,
    auth: AuthContext = Depends(require_permission("inventory:write")),
    db: Session = Depends(get_db),
):
    if body.qty <= 0:
        raise HTTPException(status_code=400, detail="Transfer quantity must be positive")

    src = db.scalar(select(Part).where(Part.id == body.source_part_id).with_for_update())
    if not src:
        raise HTTPException(status_code=404, detail="Source part not found")
    target_branch = db.get(Branch, body.target_branch_id)
    if not target_branch:
        raise HTTPException(status_code=404, detail="Target branch not found")
    assert_branch_access(auth, target_branch.id)
    assert_branch_access(auth, _branch_id_for_name(db, src.branch_name))
    if src.branch_name == target_branch.name:
        raise HTTPException(422, "Choose a different destination")
    if src.stock < body.qty:
        raise HTTPException(status_code=409, detail=f"Insufficient stock to transfer: available {src.stock}")

    src.stock -= body.qty
    dst = db.scalar(
        select(Part).where(Part.branch_name == target_branch.name, Part.oem == src.oem).with_for_update()
    )
    if dst:
        dst.stock += body.qty
    else:
        dst = Part(
            id=f"PT-{uuid.uuid4().hex[:6].upper()}",
            organization_id=src.organization_id,
            branch_name=target_branch.name,
            oem=src.oem,
            name=src.name,
            category=src.category,
            stock=body.qty,
            reorder=src.reorder,
            cost=src.cost,
            price=src.price,
        )
        db.add(dst)
        db.flush()

    ref = f"TRF-{uuid.uuid4().hex[:6].upper()}"
    db.add(StockMovement(part_id=src.id, branch_name=src.branch_name, movement_type="TRANSFER_OUT", qty_delta=-body.qty, reference_id=ref, actor_user_id=auth.user.id))
    db.add(StockMovement(part_id=dst.id, branch_name=dst.branch_name, movement_type="TRANSFER_IN", qty_delta=body.qty, reference_id=ref, actor_user_id=auth.user.id))
    record_audit(db, auth, action="inventory.transfer", entity_type="part", entity_id=ref, branch_id=target_branch.id, details={"oem": src.oem, "qty": body.qty})
    db.commit()
    return {"reference": ref, "sourceRemaining": src.stock, "targetPartId": dst.id, "targetStock": dst.stock}


@router.post("/purchase-orders", status_code=201)
def create_purchase_order(
    body: PurchaseOrderIn,
    auth: AuthContext = Depends(require_permission("inventory:write")),
    db: Session = Depends(get_db),
):
    assert_branch_access(auth, body.branch_id)
    if body.qty <= 0 or body.unit_cost < 0:
        raise HTTPException(422, "Invalid purchase quantity or cost")
    if not db.scalar(select(Supplier).where(Supplier.id == body.supplier_id, Supplier.organization_id == auth.user.organization_id)):
        raise HTTPException(status_code=404, detail="Supplier not found")
    part = db.get(Part, body.part_id)
    if not part:
        raise HTTPException(status_code=404, detail="Part not found")

    if _branch_id_for_name(db, part.branch_name) != body.branch_id:
        raise HTTPException(409, "Stock and order locations differ")
    po = PurchaseOrder(
        id=f"PO-{uuid.uuid4().hex[:6].upper()}",
        branch_id=body.branch_id,
        supplier_id=body.supplier_id,
        part_id=part.id,
        qty=body.qty,
        unit_cost=body.unit_cost or part.cost,
        status="Requested",
        requested_by=auth.user.id,
    )
    db.add(po)
    record_audit(db, auth, action="procurement.po_create", entity_type="purchase_order", entity_id=po.id, branch_id=body.branch_id, details={"part_id": part.id, "qty": body.qty})
    db.commit()
    return {"id": po.id, "status": po.status, "qty": po.qty}


@router.post("/purchase-orders/{po_id}/approve")
def approve_purchase_order(
    po_id: str,
    auth: AuthContext = Depends(require_permission("inventory:write")),
    db: Session = Depends(get_db),
):
    po = db.get(PurchaseOrder, po_id)
    if not po:
        raise HTTPException(status_code=404, detail="Purchase order not found")
    assert_branch_access(auth, po.branch_id)
    if po.status != "Requested":
        raise HTTPException(status_code=409, detail=f"PO is already {po.status}")

    po.status = "Approved"
    po.approved_by = auth.user.id
    record_audit(db, auth, action="procurement.po_approve", entity_type="purchase_order", entity_id=po.id, branch_id=po.branch_id)
    db.commit()
    return {"id": po.id, "status": po.status}


@router.post("/purchase-orders/{po_id}/receive")
def receive_purchase_order(
    po_id: str,
    auth: AuthContext = Depends(require_permission("inventory:write")),
    db: Session = Depends(get_db),
):
    po = db.scalar(select(PurchaseOrder).where(PurchaseOrder.id == po_id).with_for_update())
    if not po:
        raise HTTPException(status_code=404, detail="Purchase order not found")
    assert_branch_access(auth, po.branch_id)
    if po.status != "Approved":
        raise HTTPException(status_code=409, detail="PO must be Approved before goods receipt")

    part = db.scalar(select(Part).where(Part.id == po.part_id).with_for_update())
    if not part:
        raise HTTPException(status_code=404, detail="Part not found")

    po.status = "Received"
    part.stock += po.qty
    db.add(
        StockMovement(
            part_id=part.id,
            branch_name=part.branch_name,
            movement_type="RECEIPT",
            qty_delta=po.qty,
            reference_id=po.id,
            actor_user_id=auth.user.id,
        )
    )
    record_audit(db, auth, action="procurement.po_receive", entity_type="purchase_order", entity_id=po.id, branch_id=po.branch_id, details={"qty": po.qty, "new_stock": part.stock})
    db.commit()
    return {"id": po.id, "status": po.status, "newStock": part.stock}


@router.get("/movements")
def list_movements(
    auth: AuthContext = Depends(require_permission("inventory:read")),
    db: Session = Depends(get_db),
):
    branch_map = {b.id: b.name for b in db.scalars(select(Branch).where(Branch.organization_id == auth.user.organization_id)).all()}
    allowed_names = set(branch_map.values()) if auth.is_org_wide else {branch_map[b] for b in auth.branch_ids if b in branch_map}
    rows = db.scalars(select(StockMovement).order_by(StockMovement.id.desc()).limit(100)).all()
    return [
        {
            "id": m.id,
            "partId": m.part_id,
            "branch": m.branch_name,
            "type": m.movement_type,
            "qtyDelta": m.qty_delta,
            "referenceId": m.reference_id,
            "createdAt": m.created_at.isoformat() if m.created_at else None,
        }
        for m in rows
        if m.branch_name in allowed_names
    ]
