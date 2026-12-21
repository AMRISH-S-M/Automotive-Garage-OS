import uuid
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import AuthContext, assert_branch_access, record_audit, require_permission
from app.core.database import get_db
from app.models.core import Branch, Invoice
from app.models.finance import CreditNote, ExpenseRecord, PaymentTransaction, ServiceCatalogItem

router = APIRouter(prefix="/api/finance", tags=["finance"])


class CatalogItemIn(BaseModel):
    division: str = "repair"
    name: str
    base_rate: int
    gst_rate: float = 0.18


class InvoiceIn(BaseModel):
    job_id: str
    branch_id: str
    customer: str
    items: list[dict]  # [{name, qty, rate}]
    discount_amount: int = 0
    gst_rate: float = 0.18
    interstate: bool = False
    workspace: bool = False


class SplitPaymentItem(BaseModel):
    mode: str
    amount: int
    reference_no: str = ""


class PaymentIn(BaseModel):
    payments: list[SplitPaymentItem]


class CreditNoteIn(BaseModel):
    amount: int
    reason: str


class ExpenseIn(BaseModel):
    branch_id: str
    category: str
    description: str = ""
    amount: int
    expense_date: str = ""


@router.get("/catalog")
def list_service_catalog(
    auth: AuthContext = Depends(require_permission("billing:read")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(ServiceCatalogItem).where(ServiceCatalogItem.is_active.is_(True))).all()
    return [
        {"id": r.id, "division": r.division, "name": r.name, "baseRate": r.base_rate, "gstRate": r.gst_rate}
        for r in rows
    ]


@router.post("/catalog", status_code=201)
def create_service_catalog_item(
    body: CatalogItemIn,
    auth: AuthContext = Depends(require_permission("billing:write")),
    db: Session = Depends(get_db),
):
    # Master pricing configuration is restricted to Super Admin or Branch Admin
    if auth.user.role_key not in {"super_admin", "branch_admin"}:
        raise HTTPException(status_code=403, detail="Only Super Admin or Branch Manager can configure master rates")

    item = ServiceCatalogItem(
        id=f"SRV-{uuid.uuid4().hex[:6].upper()}",
        organization_id=auth.user.organization_id,
        division=body.division,
        name=body.name.strip(),
        base_rate=body.base_rate,
        gst_rate=body.gst_rate,
        is_active=True,
    )
    db.add(item)
    record_audit(db, auth, action="finance.catalog_create", entity_type="service_catalog", entity_id=item.id, details={"name": item.name, "base_rate": item.base_rate})
    db.commit()
    return {"id": item.id, "name": item.name, "baseRate": item.base_rate}


@router.post("/invoices", status_code=201)
def create_invoice(
    body: InvoiceIn,
    auth: AuthContext = Depends(require_permission("billing:write")),
    db: Session = Depends(get_db),
):
    assert_branch_access(auth, body.branch_id)
    branch = db.get(Branch, body.branch_id)
    if not branch:
        raise HTTPException(status_code=404, detail="Branch not found")

    if not body.items or any(type(i.get("qty", 1)) != int or i.get("qty", 1) <= 0 or
                             type(i.get("rate")) != int or i["rate"] < 0 for i in body.items):
        raise HTTPException(422, "Invalid invoice line")
    subtotal = sum(i.get("qty", 1) * i["rate"] for i in body.items)
    if not 0 <= body.discount_amount <= subtotal or not 0 <= body.gst_rate <= 1:
        raise HTTPException(422, "Invalid discount or tax rate")
    taxable = max(0, subtotal - body.discount_amount)
    gst_total = int(taxable * body.gst_rate + 0.50000001)
    cgst = 0 if body.interstate else gst_total // 2
    sgst = 0 if body.interstate else gst_total - cgst
    igst = gst_total if body.interstate else 0
    grand_total = taxable + gst_total

    if body.workspace:
        from app.models.core import JobCard
        job = db.get(JobCard,body.job_id,with_for_update=True)
        if not job or job.branch_name!=branch.name or job.organization_id!=auth.user.organization_id:
            raise HTTPException(409,"Wait for the shared work order to sync")
        if db.scalar(select(Invoice).where(Invoice.job_id==job.id,Invoice.organization_id==auth.user.organization_id)):
            raise HTTPException(409,"An invoice already exists for this order")
    inv = Invoice(
        id=f"INV-{uuid.uuid4().hex[:6].upper()}",
        organization_id=auth.user.organization_id,
        job_id=body.job_id,
        branch_name=branch.name,
        customer=body.customer,
        status="Unpaid",
        paid=0,
        payload={
            "branchId": branch.id,
            "items": body.items,
            **({"workspaceLines":body.items,"taxRate":round(body.gst_rate*100)} if body.workspace else {}),
            "subtotal": subtotal,
            "discount": body.discount_amount,
            "taxable": taxable,
            "cgst": cgst,
            "sgst": sgst,
            "igst": igst,
            "grandTotal": grand_total,
        },
    )
    db.add(inv)
    record_audit(db, auth, action="finance.invoice_create", entity_type="invoice", entity_id=inv.id, branch_id=branch.id, details={"grand_total": grand_total})
    db.commit()
    return {"id": inv.id, "grandTotal": grand_total, "cgst": cgst, "sgst": sgst, "igst": igst, "status": inv.status}


@router.post("/invoices/{invoice_id}/payments")
def record_split_payments(
    invoice_id: str,
    body: PaymentIn,
    auth: AuthContext = Depends(require_permission("billing:write")),
    db: Session = Depends(get_db),
):
    inv = db.scalar(select(Invoice).where(Invoice.id == invoice_id).with_for_update())
    if not inv or inv.organization_id != auth.user.organization_id:
        raise HTTPException(status_code=404, detail="Invoice not found")
    branch_id = inv.payload.get("branchId", "BR-01")
    assert_branch_access(auth, branch_id)

    grand_total = int(inv.payload.get("grandTotal", 0))
    grand_total -= sum(db.scalars(select(CreditNote.amount).where(CreditNote.invoice_id == inv.id)))
    added = sum(p.amount for p in body.payments)
    if added <= 0 or any(p.amount <= 0 or not p.mode.strip() for p in body.payments):
        raise HTTPException(status_code=400, detail="Payment total must be positive")
    if inv.paid + added > grand_total:
        raise HTTPException(status_code=409, detail="Payment exceeds invoice balance")

    if "workspaceLines" in inv.payload:
        refs=set(db.scalars(select(PaymentTransaction.reference_no).where(PaymentTransaction.invoice_id==invoice_id)))
        for p in body.payments:
            if p.mode!="Cash" and (not p.reference_no.strip() or p.reference_no.strip() in refs):
                raise HTTPException(409,"A unique transaction reference is required")
            refs.add(p.reference_no.strip())
    for p in body.payments:
        db.add(
            PaymentTransaction(
                id=f"PAY-{uuid.uuid4().hex[:8].upper()}",
                invoice_id=inv.id,
                branch_id=branch_id,
                mode=p.mode,
                amount=p.amount,
                reference_no=p.reference_no,
                recorded_by=auth.user.id,
            )
        )

    inv.paid += added
    inv.status = "Paid" if inv.paid >= grand_total else "Part Paid"
    record_audit(db, auth, action="finance.payment", entity_type="invoice", entity_id=inv.id, branch_id=branch_id, details={"added": added, "status": inv.status})
    db.commit()
    return {"invoiceId": inv.id, "paid": inv.paid, "balance": grand_total - inv.paid, "status": inv.status}


@router.post("/invoices/{invoice_id}/credit-notes", status_code=201)
def issue_credit_note(
    invoice_id: str,
    body: CreditNoteIn,
    auth: AuthContext = Depends(require_permission("billing:write")),
    db: Session = Depends(get_db),
):
    inv = db.get(Invoice, invoice_id, with_for_update=True)
    if not inv or inv.organization_id != auth.user.organization_id:
        raise HTTPException(status_code=404, detail="Invoice not found")
    branch_id = inv.payload.get("branchId", "BR-01")
    assert_branch_access(auth, branch_id)

    cn = CreditNote(
        id=f"CN-{uuid.uuid4().hex[:6].upper()}",
        invoice_id=inv.id,
        branch_id=branch_id,
        amount=body.amount,
        reason=body.reason.strip(),
        created_by=auth.user.id,
    )
    grand_total = int(inv.payload.get("grandTotal", 0))
    previous = sum(db.scalars(select(CreditNote.amount).where(CreditNote.invoice_id == inv.id)))
    if body.amount <= 0 or previous + body.amount > grand_total:
        raise HTTPException(409, "Credit exceeds available balance or is nonpositive")
    if previous + body.amount == grand_total:
        inv.status = "Refunded"
    db.add(cn)
    record_audit(db, auth, action="finance.credit_note", entity_type="credit_note", entity_id=cn.id, branch_id=branch_id, details={"invoice_id": inv.id, "amount": body.amount})
    db.commit()
    return {"id": cn.id, "invoiceId": inv.id, "amount": cn.amount, "invoiceStatus": inv.status}


@router.post("/expenses", status_code=201)
def record_expense(
    body: ExpenseIn,
    auth: AuthContext = Depends(require_permission("billing:write")),
    db: Session = Depends(get_db),
):
    assert_branch_access(auth, body.branch_id)
    if body.amount <= 0:
        raise HTTPException(422, "Expense must be positive")
    exp = ExpenseRecord(
        id=f"EXP-{uuid.uuid4().hex[:6].upper()}",
        branch_id=body.branch_id,
        category=body.category.strip(),
        description=body.description.strip(),
        amount=body.amount,
        expense_date=body.expense_date or date.today().isoformat(),
        recorded_by=auth.user.id,
    )
    db.add(exp)
    record_audit(db, auth, action="finance.expense_create", entity_type="expense", entity_id=exp.id, branch_id=body.branch_id, details={"amount": body.amount, "category": exp.category})
    db.commit()
    return {"id": exp.id, "amount": exp.amount, "category": exp.category}


@router.get("/pnl")
def get_pnl_summary(
    branch_id: str | None = Query(default=None),
    auth: AuthContext = Depends(require_permission("billing:read")),
    db: Session = Depends(get_db),
):
    if branch_id:
        assert_branch_access(auth, branch_id)

    if auth.user.role_key in {"customer", "portal_user"}:
        raise HTTPException(403, "Staff access required")
    invoices = db.scalars(select(Invoice).where(Invoice.organization_id == auth.user.organization_id)).all()
    expenses = db.scalars(select(ExpenseRecord)).all()

    def _in_scope(bid: str) -> bool:
        if branch_id:
            return bid == branch_id
        return bid in auth.branch_ids

    scoped_invs = [i for i in invoices if _in_scope(i.payload.get("branchId", "BR-01"))]
    scoped_exps = [e for e in expenses if _in_scope(e.branch_id)]

    credits = sum(db.scalars(select(CreditNote.amount).where(CreditNote.invoice_id.in_([i.id for i in scoped_invs]))))
    invoiced = sum(int(i.payload.get("grandTotal", 0)) for i in scoped_invs) - credits
    collected = sum(i.paid for i in scoped_invs)
    total_expenses = sum(e.amount for e in scoped_exps)
    return {
        "credits": credits,
        "invoiced": invoiced,
        "collected": collected,
        "outstanding": max(0, invoiced - collected),
        "expenses": total_expenses,
        "netOperating": collected - total_expenses,
    }
