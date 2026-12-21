from datetime import date
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import AuthContext, assert_branch_access, require_permission
from app.core.database import get_db
from app.models.core import Branch, Invoice, JobCard, Part
from app.models.engagement import CustomerFeedback
from app.models.finance import ExpenseRecord
from app.models.wash import WashBooking
from app.models.workforce import Employee, LeaveRequest
from app.models.workshop import ServiceBay

router = APIRouter(prefix="/api/intelligence", tags=["control-tower"])


class AllocationRequestIn(BaseModel):
    branch_id: str
    service_type: str
    target_date: str = ""
    required_parts: dict[str, int] = {}
    equipment: str = ""
    start_minutes: int = 540
    duration_minutes: int = 60


@router.get("/control-tower")
def control_tower(
    branch_id: str | None = Query(default=None),
    auth: AuthContext = Depends(require_permission("jobs:read")),
    db: Session = Depends(get_db),
):
    if branch_id:
        assert_branch_access(auth, branch_id)

    all_branches = db.scalars(select(Branch).where(Branch.organization_id == auth.user.organization_id).order_by(Branch.id)).all()
    scoped_branches = [
        b
        for b in all_branches
        if (branch_id and b.id == branch_id) or (not branch_id and (b.id in auth.branch_ids))
    ]
    scoped_ids = {b.id for b in scoped_branches}
    scoped_names = {b.name for b in scoped_branches}

    jobs = [j for j in db.scalars(select(JobCard)).all() if j.branch_name in scoped_names]
    bays = [b for b in db.scalars(select(ServiceBay)).all() if b.branch_id in scoped_ids]
    parts = [p for p in db.scalars(select(Part)).all() if p.branch_name in scoped_names]
    wash_q = [w for w in db.scalars(select(WashBooking)).all() if w.branch_id in scoped_ids and w.status not in {"Delivered", "Cancelled"}]
    complaints = [f for f in db.scalars(select(CustomerFeedback)).all() if f.branch_id in scoped_ids and f.kind == "Complaint" and f.status == "Open"]
    invoices = [i for i in db.scalars(select(Invoice)).all() if i.payload.get("branchId", "BR-01") in scoped_ids]
    expenses = [e for e in db.scalars(select(ExpenseRecord)).all() if e.branch_id in scoped_ids]

    occupied_bays = sum(1 for b in bays if b.status == "Occupied")
    low_stock = [p for p in parts if p.stock <= p.reorder]
    active_jobs = [j for j in jobs if j.status not in {"Delivered", "Completed", "Cancelled"}]

    invoiced = sum(int(i.payload.get("grandTotal", 0)) for i in invoices if i.status != "Refunded")
    collected = sum(i.paid for i in invoices)
    total_expenses = sum(e.amount for e in expenses)

    alerts = []
    for p in low_stock:
        alerts.append({"severity": "warning", "category": "inventory", "message": f"Low stock: {p.name} ({p.stock} left)", "entityId": p.id, "branch": p.branch_name})
    for c in complaints:
        alerts.append({"severity": "critical", "category": "complaint", "message": f"Open complaint ({c.rating}â˜…): {c.comment}", "entityId": c.id, "branch": c.branch_id})

    branch_comparison = []
    for b in scoped_branches:
        b_jobs = [j for j in jobs if j.branch_name == b.name]
        b_bays = [x for x in bays if x.branch_id == b.id]
        b_occ = sum(1 for x in b_bays if x.status == "Occupied")
        b_rev = sum(i.paid for i in invoices if i.payload.get("branchId") == b.id)
        branch_comparison.append(
            {
                "branchId": b.id,
                "branchName": b.name,
                "totalJobs": len(b_jobs),
                "occupiedBays": b_occ,
                "totalBays": len(b_bays),
                "collectedRevenue": b_rev,
            }
        )

    return {
        "summary": {
            "activeJobs": len(active_jobs),
            "washQueue": len(wash_q),
            "occupiedBays": occupied_bays,
            "totalBays": len(bays),
            "bayUtilizationPct": round((occupied_bays / len(bays)) * 100) if bays else 0,
            "lowStockCount": len(low_stock),
            "openComplaints": len(complaints),
            "invoiced": invoiced,
            "collected": collected,
            "expenses": total_expenses,
            "netOperating": collected - total_expenses,
        },
        "alerts": alerts,
        "branchComparison": branch_comparison,
    }


@router.post("/recommend-allocation")
def recommend_allocation(
    body: AllocationRequestIn,
    auth: AuthContext = Depends(require_permission("jobs:read")),
    db: Session = Depends(get_db),
):
    assert_branch_access(auth, body.branch_id)
    day = body.target_date or date.today().isoformat()
    site = db.get(Branch, body.branch_id)
    blockers = []
    if body.start_minutes < 540 or body.duration_minutes <= 0 or body.start_minutes + body.duration_minutes > 1080:
        blockers.append("Requested duration falls outside 09:00?18:00")
    for key, qty in body.required_parts.items():
        part = db.get(Part, key)
        if qty <= 0 or not part or part.organization_id != auth.user.organization_id or part.branch_name != site.name or part.stock < qty:
            blockers.append(f"Unavailable stock for {key}")
    if blockers:
        return {"branchId": body.branch_id, "targetDate": day, "requiresHumanApproval": True, "recommendations": [], "blockers": blockers}
    skill_term = body.service_type.strip().lower()

    emps = [
        e
        for e in db.scalars(select(Employee).where(Employee.branch_id == body.branch_id)).all()
        if "tech" in e.role.lower() and e.status == "Active"
    ]
    leaves = db.scalars(
        select(LeaveRequest).where(LeaveRequest.branch_id == body.branch_id, LeaveRequest.status == "Approved")
    ).all()
    on_leave_ids = {lv.employee_id for lv in leaves if lv.start_date <= day <= lv.end_date}

    bays = [
        b
        for b in db.scalars(select(ServiceBay).where(ServiceBay.branch_id == body.branch_id)).all()
        if b.status == "Available" and body.equipment.lower() in (b.category + " " + b.name).lower()
    ]
    active_jobs = [
        j
        for j in db.scalars(select(JobCard)).all()
        if j.organization_id == auth.user.organization_id and j.branch_name == site.name and j.status in {"Checked In", "Inspection", "Approved", "In Progress"}
    ]

    recommendations = []
    for emp in emps:
        if emp.id in on_leave_ids:
            continue
        skill_match = skill_term in emp.skills.lower()
        load = sum(1 for j in active_jobs if j.tech == emp.name)
        for bay in bays:
            bay_match = skill_term in bay.category.lower() or "general" in bay.category.lower()
            score = (50 if skill_match else 20) + (25 if bay_match else 10) - (load * 5) + min(emp.experience_years, 10)
            reasons = []
            if skill_match:
                reasons.append(f"Matched skill: {body.service_type}")
            if bay_match:
                reasons.append(f"Compatible bay: {bay.category}")
            reasons.append(f"Active workload: {load} jobs")
            recommendations.append(
                {
                    "techId": emp.id,
                    "techName": emp.name,
                    "bayId": bay.id,
                    "bayName": bay.name,
                    "score": score,
                    "reasons": reasons,
                }
            )

    recommendations.sort(key=lambda r: r["score"], reverse=True)
    return {"branchId": body.branch_id, "targetDate": day, "requiresHumanApproval": True, "recommendations": recommendations[:5]}
