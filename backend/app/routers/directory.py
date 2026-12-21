"""Branch records used by the workspace editors."""
import re
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.auth import AuthContext, assert_branch_access, get_current_auth, record_audit
from app.core.database import get_db
from app.models.core import Branch, Customer, Vehicle, Part, Invoice, WorkspaceRecord
from app.models.inventory import StockMovement
from app.models.finance import PaymentTransaction
from app.models.workforce import Employee

router = APIRouter(prefix="/api/directory")
rights = {"customers": "customers", "vehicles":"customers", "employees":"users", "parts":"inventory"}


class Change(BaseModel):
    table: str
    row: dict
    revision: int = Field(default=0, ge=0)
    delete: bool = False


@router.get("")
def directory(auth: AuthContext = Depends(get_current_auth), db: Session = Depends(get_db)):
    result = {}
    for table, permission in rights.items():
        if permission + ":read" in auth.permissions or (table == "employees" and ("jobs:write" in auth.permissions or auth.user.role_key=="accounts_finance")):
            result[table] = []
    entries = db.scalars(select(WorkspaceRecord).where(WorkspaceRecord.branch_name.in_(auth.branch_ids),
        WorkspaceRecord.kind.in_(["directory:"+k for k in result]), WorkspaceRecord.status=="Active"))
    for entry in entries:
        k = entry.kind.split(":")[1]
        row = entry.payload
        if k == "employees" and "users:read" not in auth.permissions and auth.user.role_key!="accounts_finance":
            row = {key: row[key] for key in ("id","name","branch","role","skills","shift","attendance") if key in row}
            row["salary"] = ""
        result[k].append(row)
    if "billing:read" in auth.permissions:
        invoices = db.scalars(select(Invoice).where(Invoice.organization_id==auth.user.organization_id)).all()
        payments = {}
        for payment in db.scalars(select(PaymentTransaction).where(PaymentTransaction.branch_id.in_(auth.branch_ids)).order_by(PaymentTransaction.created_at)):
            payments.setdefault(payment.invoice_id,[]).append({"method":payment.mode,"amount":payment.amount,"reference":payment.reference_no})
        result["bills"] = []
        for inv in invoices:
            data = inv.payload
            if data.get("branchId") not in auth.branch_ids or "workspaceLines" not in data:
                continue
            rows = payments.get(inv.id,[])
            result["bills"].append(dict(id=inv.id,job=inv.job_id,branch=data["branchId"],base=data["taxable"],
                tax=data["taxRate"],lines=data["workspaceLines"],interState=bool(data["igst"]),paid=inv.paid,
                entries=rows,method="Split" if len(rows)>1 else rows[0]["method"] if rows else "—",
                status="Part paid" if inv.status=="Part Paid" else inv.status,date=inv.created_at.date().isoformat()))
    return result


@router.post("")
def save_directory(changes: list[Change], auth: AuthContext = Depends(get_current_auth), db: Session = Depends(get_db)):
    # Lock each affected branch once in stable order before checking revision numbers.
    if len(changes)>100:
        raise HTTPException(422,"Save up to 100 changes at once")
    sites = {}
    for bid in sorted({str(c.row.get("branch","")) for c in changes}):
        assert_branch_access(auth, bid)
        sites[bid] = db.get(Branch,bid,with_for_update=True)
    for change in changes:
        table, data = change.table, change.row
        if table not in rights or (rights[table]+":write" not in auth.permissions and not (table=="employees" and auth.user.role_key=="accounts_finance")):
            raise HTTPException(403, "Editing this record requires a different role")
        bid, uid = data["branch"],data["id"]
        if not isinstance(uid,str) or not uid or len(uid)>32:
            raise HTTPException(422,"Invalid identifier")
        site = sites[bid]
        kind = "directory:"+table
        old = db.scalar(select(WorkspaceRecord).where(WorkspaceRecord.kind==kind, WorkspaceRecord.title==uid).with_for_update())
        if old and (old.branch_name!=bid or old.status!="Active" or old.payload["revision"]!=change.revision):
            raise HTTPException(409, "Record changed. Reload before editing.")
        if not old and change.revision:
            raise HTTPException(409, "Record missing")
        if not old:
            old = WorkspaceRecord(kind=kind,title=uid,branch_name=bid,status="Active")
            db.add(old)
        org = auth.user.organization_id
        cls = dict(customers=Customer,vehicles=Vehicle,employees=Employee,parts=Part)[table]
        row = db.get(cls,uid,with_for_update=True)
        if row and (not change.revision or row.organization_id!=org):
            raise HTTPException(409, "ID is already in use")
        if change.delete:
            if table!="parts" or not row or row.stock or old.payload.get("reserved"):
                raise HTTPException(409, "Only empty unreserved parts can be retired")
            old.status="Archived"
            row.category="Archived"
        else:
            if not row:
                row=cls(id=uid,organization_id=org)
                db.add(row)
            if table=="customers":
                if not re.fullmatch(r"[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+",data["email"].strip()) or not re.fullmatch(r"[+]?[0-9]{7,15}",re.sub(r"[ ()-]","",data["phone"])):
                    raise HTTPException(422,"Enter a valid email address and phone number")
                row.name,row.email,row.phone=data["name"],data["email"].strip().lower(),data["phone"]
                row.address=data.get("address","")
                row.branch_id=bid
                row.comm_preferences={"channel":data.get("channel"),"consent":bool(data.get("consent"))}
            elif table=="vehicles":
                customer=db.get(Customer,data["owner"])
                if not customer or customer.branch_id!=bid or customer.organization_id!=org:
                    raise HTTPException(403,"Vehicle owner must be registered at this branch")
                row.customer_id=customer.id
                row.reg_no=data["reg"].strip().upper()
                if db.scalar(select(Vehicle.id).where(Vehicle.reg_no==row.reg_no,Vehicle.id!=uid)):
                    raise HTTPException(409,"Registration already exists")
                row.make,row.model,row.variant=data["make"],data["model"],data.get("variant","")
                row.year,row.odometer_km=int(data["year"]),int(data["km"])
                row.vin=data.get("vin","").upper()
                if row.vin and db.scalar(select(Vehicle.id).where(Vehicle.vin==row.vin,Vehicle.id!=uid)):
                    raise HTTPException(409,"VIN is already registered")
            elif table=="employees":
                row.name,row.phone,row.branch_id=data["name"],data["phone"],bid
                row.role,row.skills,row.shift_name=data["role"],data["skills"],data["shift"]
                row.base_salary=int(data["salary"])
            else:
                if min(data["stock"],data["reserved"],data["min"],data["price"])<0 or data["stock"]<data["reserved"]:
                    raise HTTPException(422,"Invalid quantity or price")
                if db.scalar(select(Part.id).where(Part.oem==data["oem"],Part.branch_name==site.name,Part.id!=uid,Part.category!="Archived")):
                    raise HTTPException(409,"SKU already exists")
                if change.revision and row.stock!=old.payload["stock"]-old.payload["reserved"]:
                    raise HTTPException(409,"Stock changed outside this workspace")
                row.name,row.oem,row.branch_name=data["name"],data["oem"],site.name
                row.category,row.price,row.reorder="Parts and tools",data["price"],data["min"]
                available=data["stock"]-data["reserved"]
                delta=available-(row.stock or 0)
                row.stock=available
                if delta:
                    db.flush()
                    db.add(StockMovement(part_id=uid,branch_name=site.name,movement_type="ADJUST",
                        qty_delta=delta,reference_id=uid,actor_user_id=auth.user.id))
            old.payload={**data,"revision":change.revision+1}
        record_audit(db,auth,"directory.retire" if change.delete else "directory.save",table,uid,bid)
        db.flush()
    db.commit()
    return {"saved":len(changes)}

