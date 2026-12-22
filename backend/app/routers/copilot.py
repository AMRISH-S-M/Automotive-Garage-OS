from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import AuthContext, assert_branch_access, record_audit, require_permission
from app.core.database import get_db
from app.models.core import Branch, Customer, Invoice, JobCard, Part, Vehicle
from app.models.engagement import CustomerFeedback
from app.models.inventory import StockMovement
from app.models.workforce import Employee
from app.models.workshop import ServiceBay
from app.services.ml_analytics import (
    analyze_control_tower_with_gemini,
    ask_gemini_copilot,
    generate_retention_message_with_gemini,
    predict_bay_duration,
    predict_inventory_needs,
)

router = APIRouter(prefix="/api/copilot", tags=["ai-copilot"])


class CopilotAskIn(BaseModel):
    question: str
    branch_id: str | None = None


def _scoped_branches(db: Session, auth: AuthContext, branch_id: str | None) -> list[Branch]:
    if branch_id and branch_id != "all":
        assert_branch_access(auth, branch_id)
    rows = db.scalars(select(Branch).where(Branch.organization_id == auth.user.organization_id).order_by(Branch.id)).all()
    return [
        b
        for b in rows
        if (branch_id and branch_id != "all" and b.id == branch_id)
        or ((not branch_id or branch_id == "all") and (b.id in auth.branch_ids))
    ]


@router.get("/predictive-inventory")
def predictive_inventory(
    branch_id: str | None = Query(default=None),
    auth: AuthContext = Depends(require_permission("inventory:read")),
    db: Session = Depends(get_db),
):
    branches = _scoped_branches(db, auth, branch_id)
    names = {b.name for b in branches}
    parts = [p for p in db.scalars(select(Part)).all() if p.category!="Archived" and p.branch_name in names]
    allocs = [
        m
        for m in db.scalars(select(StockMovement)).all()
        if m.branch_name in names and m.movement_type == "ALLOCATE"
    ]

    usage_by_part: dict[str, int] = {}
    for m in allocs:
        usage_by_part[m.part_id] = usage_by_part.get(m.part_id, 0) + abs(m.qty_delta)

    recommendations = []
    for p in parts:
        demand = usage_by_part.get(p.id, 0)
        projected_need = max(p.reorder * 2, demand * 2)
        if p.stock <= p.reorder or demand > p.stock:
            suggested_qty = max(1, projected_need - p.stock)
            recommendations.append(
                {
                    "partId": p.id,
                    "oem": p.oem,
                    "name": p.name,
                    "branch": p.branch_name,
                    "currentStock": p.stock,
                    "reorderLevel": p.reorder,
                    "recentAllocations": demand,
                    "suggestedOrderQty": suggested_qty,
                    "estimatedCost": suggested_qty * p.cost,
                    "requiresHumanApproval": True,
                }
            )
    return {"recommendations": recommendations, "requiresHumanApproval": True}


@router.post("/ask")
def ask_copilot(
    body: CopilotAskIn,
    auth: AuthContext = Depends(require_permission("jobs:read")),
    db: Session = Depends(get_db),
):
    q = body.question.strip().lower()
    branches = _scoped_branches(db, auth, body.branch_id)
    branch_ids = {b.id for b in branches}
    branch_names = {b.name for b in branches}

    if any(k in q for k in ("branch", "revenue", "highest", "wash")):
        invoices = [i for i in db.scalars(select(Invoice)).all() if i.organization_id==auth.user.organization_id and i.status!="Refunded" and i.payload.get("branchId") in branch_ids]
        jobs = [j for j in db.scalars(select(JobCard)).all() if j.organization_id==auth.user.organization_id and j.branch_name in branch_names]

        if "wash" in q:
            wash_jobs = [j for j in jobs if j.division == "wash"]
            wash_total = sum(i.paid for i in invoices if i.job_id in {j.id for j in wash_jobs})
            repair_total = sum(i.paid for i in invoices if i.job_id in {j.id for j in jobs if j.division != "wash"})
            ans = f"Car wash & detailing collected INR {wash_total:,} across {len(wash_jobs)} jobs in your authorized branches (vs INR {repair_total:,} in workshop repair)."
            sources = [{"type": "job_card", "id": j.id, "branch": j.branch_name} for j in wash_jobs[:10]]
            result = {"supported": True, "intent": "wash_revenue", "answer": ans, "metrics": {"washRevenue": wash_total, "washJobs": len(wash_jobs), "repairRevenue": repair_total}, "sources": sources, "requiresHumanApproval": True}
        else:
            by_branch = []
            for b in branches:
                collected = sum(i.paid for i in invoices if i.payload.get("branchId") == b.id)
                by_branch.append({"branchId": b.id, "branchName": b.name, "collected": collected})
            by_branch.sort(key=lambda x: x["collected"], reverse=True)
            top = by_branch[0] if by_branch else None
            ans = f"Top authorized branch by collected revenue: {top['branchName']} (INR {top['collected']:,})." if top else "No branch data in scope."
            result = {"supported": True, "intent": "branch_revenue", "answer": ans, "metrics": {"branches": by_branch}, "sources": [{"type": "branch", "id": b["branchId"]} for b in by_branch], "requiresHumanApproval": True}

    elif any(k in q for k in ("reorder", "part", "stock", "inventory", "unavailable")):
        parts = [p for p in db.scalars(select(Part)).all() if p.category!="Archived" and p.branch_name in branch_names]
        low = [p for p in parts if p.stock <= p.reorder]
        ans = f"Found {len(low)} spare part(s) at or below reorder threshold in your authorized branches."
        result = {
            "supported": True,
            "intent": "inventory_reorder",
            "answer": ans,
            "metrics": {"lowStockParts": [{"id": p.id, "name": p.name, "branch": p.branch_name, "stock": p.stock, "reorder": p.reorder} for p in low]},
            "sources": [{"type": "part", "id": p.id, "branch": p.branch_name} for p in low],
            "recommendedAction": "Create Purchase Orders for low-stock items (requires manager approval).",
            "requiresHumanApproval": True,
        }

    elif any(k in q for k in ("delay", "bay", "underutilized", "vehicle", "active")):
        jobs = [j for j in db.scalars(select(JobCard)).all() if j.organization_id==auth.user.organization_id and j.branch_name in branch_names and j.status not in {"Delivered", "Completed", "Cancelled"}]
        bays = [b for b in db.scalars(select(ServiceBay)).all() if b.branch_id in branch_ids]
        free_bays = [b for b in bays if b.status == "Available"]
        ans = f"{len(jobs)} active vehicle(s) in workshop/wash; {len(free_bays)} of {len(bays)} service bays are currently available."
        result = {
            "supported": True,
            "intent": "workshop_utilization",
            "answer": ans,
            "metrics": {"activeJobs": len(jobs), "availableBays": len(free_bays), "totalBays": len(bays)},
            "sources": [{"type": "job_card", "id": j.id, "branch": j.branch_name} for j in jobs[:10]],
            "requiresHumanApproval": True,
        }

    elif any(k in q for k in ("technician", "workload", "employee")):
        emps = [e for e in db.scalars(select(Employee)).all() if e.branch_id in branch_ids and "tech" in e.role.lower()]
        jobs = [j for j in db.scalars(select(JobCard)).all() if j.organization_id==auth.user.organization_id and j.branch_name in branch_names]
        workload = [{"employeeId": e.id, "name": e.name, "branchId": e.branch_id, "jobs": sum(1 for j in jobs if j.tech == e.name)} for e in emps]
        workload.sort(key=lambda x: x["jobs"], reverse=True)
        ans = f"Tracked {len(workload)} technician(s) in your authorized branches."
        result = {"supported": True, "intent": "technician_workload", "answer": ans, "metrics": {"workload": workload}, "sources": [{"type": "employee", "id": w["employeeId"]} for w in workload], "requiresHumanApproval": True}

    elif any(k in q for k in ("customer", "retention", "return", "complaint")):
        customers = [c for c in db.scalars(select(Customer)).all() if c.branch_id in branch_ids]
        vehicles = db.scalars(select(Vehicle)).all()
        v_counts: dict[str, int] = {}
        for v in vehicles:
            v_counts[v.customer_id] = v_counts.get(v.customer_id, 0) + 1
        multi = [c for c in customers if v_counts.get(c.id, 0) >= 2]
        open_fb = [f for f in db.scalars(select(CustomerFeedback)).all() if f.branch_id in branch_ids and f.status == "Open"]
        ans = f"{len(multi)} multi-vehicle customer(s) and {len(open_fb)} open complaint(s) identified in your authorized scope."
        result = {"supported": True, "intent": "customer_retention", "answer": ans, "metrics": {"multiVehicleCount": len(multi), "openComplaints": len(open_fb)}, "sources": [{"type": "customer", "id": c.id} for c in multi], "requiresHumanApproval": True}

    else:
        result = {
            "supported": False,
            "intent": "unsupported",
            "answer": "Please ask about branch revenue, wash division revenue, spare parts reorder, service bay utilization, technician workload, or customer retention.",
            "sources": [],
            "requiresHumanApproval": True,
        }

    record_audit(db, auth, action="copilot.ask", entity_type="copilot", entity_id=result["intent"], branch_id=body.branch_id or "SCOPED", details={"supported": result["supported"]})
    db.commit()
    return result


@router.get("/ml-inventory")
def ml_inventory(
    branch_id: str | None = Query(default=None),
    auth: AuthContext = Depends(require_permission("inventory:read")),
    db: Session = Depends(get_db),
):
    branches = _scoped_branches(db, auth, branch_id)
    names = {b.name for b in branches}
    parts = [
        {
            "id": p.id,
            "name": p.name,
            "branch_id": p.branch_name,
            "stock": p.stock_qty,
            "reserved": 0,
            "min_stock": p.min_stock,
        }
        for p in db.scalars(select(Part)).all()
        if p.category != "Archived" and p.branch_name in names
    ]
    return {"items": predict_inventory_needs(parts), "model": "RandomForestRegressor"}


@router.post("/gemini-ask")
def gemini_ask(
    body: CopilotAskIn,
    auth: AuthContext = Depends(require_permission("reports:read")),
    db: Session = Depends(get_db),
):
    branches = _scoped_branches(db, auth, body.branch_id)
    branch_ids = {b.id for b in branches}
    names = {b.name for b in branches}
    active_jobs = len([j for j in db.scalars(select(JobCard)).all() if j.branch_id in branch_ids and j.status != "Completed"])
    low_stock_count = len([p for p in db.scalars(select(Part)).all() if p.branch_name in names and p.stock_qty <= p.min_stock])
    return ask_gemini_copilot(body.question, {"active_jobs": active_jobs, "low_stock_count": low_stock_count, "branches": list(names)})


class RetentionDraftIn(BaseModel):
    customer_name: str
    segment: str
    offer: str


@router.get("/ml-bay-duration")
def ml_bay_duration(
    branch_id: str | None = Query(default=None),
    auth: AuthContext = Depends(require_permission("reports:read")),
    db: Session = Depends(get_db),
):
    branches = _scoped_branches(db, auth, branch_id)
    branch_ids = {b.id for b in branches}
    jobs = [
        {"id": j.id, "duration": j.estimated_minutes or 60, "priority": j.priority or "Normal", "parts_missing": 0}
        for j in db.scalars(select(JobCard)).all()
        if j.branch_id in branch_ids and j.status != "Completed"
    ]
    return {"predictions": predict_bay_duration(jobs), "model": "RandomForestRegressor"}


@router.get("/gemini-control-tower")
def gemini_control_tower(
    branch_id: str | None = Query(default=None),
    auth: AuthContext = Depends(require_permission("reports:read")),
    db: Session = Depends(get_db),
):
    branches = _scoped_branches(db, auth, branch_id)
    branch_ids = {b.id for b in branches}
    active_jobs = len([j for j in db.scalars(select(JobCard)).all() if j.branch_id in branch_ids and j.status != "Completed"])
    return analyze_control_tower_with_gemini({"active_jobs": active_jobs, "branches": [b.name for b in branches]})


@router.post("/gemini-retention")
def gemini_retention(
    body: RetentionDraftIn,
    auth: AuthContext = Depends(require_permission("reports:read")),
):
    return generate_retention_message_with_gemini(body.customer_name, body.segment, body.offer)
    return result
