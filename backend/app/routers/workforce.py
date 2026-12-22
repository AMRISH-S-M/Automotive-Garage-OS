import math
import uuid
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import AuthContext, assert_branch_access, get_current_auth, record_audit, require_permission
from app.core.database import get_db
from app.models.core import Branch, JobCard
from app.models.workforce import AttendanceRecord, Employee, LeaveRequest, PayrollRun
from app.models.workshop import QualityCheck

router = APIRouter(prefix="/api/workforce", tags=["workforce"])


class EmployeeIn(BaseModel):
    branch_id: str
    name: str
    role: str
    phone: str = ""
    shift_name: str = "General (09:00-18:00)"
    skills: str = ""
    experience_years: int = 2
    base_salary: int = 18000
    hra: int = 4000
    epf_eligible: bool = True
    esi_eligible: bool = True
    pt_applicable: bool = True


class AttendanceIn(BaseModel):
    employee_id: str
    work_date: str = ""
    check_in: str = "09:00"
    check_out: str = "18:00"
    status: str = "Present"


class LeaveIn(BaseModel):
    employee_id: str
    start_date: str
    end_date: str
    reason: str = ""


class LeaveDecisionIn(BaseModel):
    status: str  # Approved | Rejected


class PayrollRunIn(BaseModel):
    employee_id: str
    pay_month: str
    overtime_pay: int = 0
    incentives: int = 0


def _compute_statutory_payroll(emp: Employee, overtime_pay: int, incentives: int) -> dict:
    gross = emp.base_salary + emp.hra
    epf_base = min(emp.base_salary, 15000)
    epf_emp = round(epf_base * 0.12) if emp.epf_eligible else 0
    epf_empr = round(epf_base * 0.12) if emp.epf_eligible else 0

    # ESI applies only if eligible and fixed gross <= 21,000 (rounded up to next rupee per ESIC rules)
    esi_applicable = emp.esi_eligible and gross <= 21000
    esi_emp = math.ceil(gross * 0.0075) if esi_applicable else 0
    esi_empr = math.ceil(gross * 0.0325) if esi_applicable else 0

    pt = 200 if (emp.pt_applicable and gross > 15000) else 0
    total_earnings = gross + overtime_pay + incentives
    total_deductions = epf_emp + esi_emp + pt
    net_pay = max(0, total_earnings - total_deductions)
    return {
        "gross_salary": gross,
        "epf_employee": epf_emp,
        "epf_employer": epf_empr,
        "esi_employee": esi_emp,
        "esi_employer": esi_empr,
        "professional_tax": pt,
        "net_pay": net_pay,
    }


@router.get("/employees")
def list_employees(
    branch_id: str | None = Query(default=None),
    auth: AuthContext = Depends(require_permission("jobs:read")),
    db: Session = Depends(get_db),
):
    if branch_id:
        assert_branch_access(auth, branch_id)
    rows = db.scalars(select(Employee).order_by(Employee.id)).all()
    out = []
    for e in rows:
        if branch_id and e.branch_id != branch_id:
            continue
        if e.branch_id not in auth.branch_ids:
            continue
        out.append(
            {
                "id": e.id,
                "branchId": e.branch_id,
                "name": e.name,
                "role": e.role,
                "shift": e.shift_name,
                "skills": e.skills,
                **({"baseSalary": e.base_salary, "hra": e.hra}
                   if auth.user.role_key in {"super_admin", "business_admin", "branch_admin", "accounts_finance"} else {}),
                "epfEligible": e.epf_eligible,
                "esiEligible": e.esi_eligible,
                "status": e.status,
            }
        )
    return out


@router.post("/employees", status_code=201)
def create_employee(
    body: EmployeeIn,
    auth: AuthContext = Depends(require_permission("users:write")),
    db: Session = Depends(get_db),
):
    assert_branch_access(auth, body.branch_id)
    if not db.get(Branch, body.branch_id):
        raise HTTPException(status_code=404, detail="Branch not found")
    emp = Employee(
        id=f"EMP-{uuid.uuid4().hex[:5].upper()}",
        organization_id=auth.user.organization_id,
        branch_id=body.branch_id,
        name=body.name.strip(),
        role=body.role.strip(),
        phone=body.phone.strip(),
        shift_name=body.shift_name,
        skills=body.skills.strip(),
        experience_years=body.experience_years,
        base_salary=body.base_salary,
        hra=body.hra,
        epf_eligible=body.epf_eligible,
        esi_eligible=body.esi_eligible,
        pt_applicable=body.pt_applicable,
    )
    db.add(emp)
    record_audit(db, auth, action="workforce.employee_create", entity_type="employee", entity_id=emp.id, branch_id=emp.branch_id)
    db.commit()
    return {"id": emp.id, "name": emp.name, "branchId": emp.branch_id}


@router.post("/attendance", status_code=201)
def log_attendance(
    body: AttendanceIn,
    auth: AuthContext = Depends(require_permission("jobs:read")),
    db: Session = Depends(get_db),
):
    emp = db.get(Employee, body.employee_id)
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")
    assert_branch_access(auth, emp.branch_id)

    rec = AttendanceRecord(
        employee_id=emp.id,
        branch_id=emp.branch_id,
        work_date=body.work_date or date.today().isoformat(),
        check_in=body.check_in,
        check_out=body.check_out,
        status=body.status,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return {"id": rec.id, "employeeId": emp.id, "workDate": rec.work_date, "status": rec.status}


@router.patch("/attendance/{att_id}/approve")
def approve_attendance(
    att_id: int,
    auth: AuthContext = Depends(require_permission("users:write")),
    db: Session = Depends(get_db),
):
    rec = db.get(AttendanceRecord, att_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Attendance record not found")
    assert_branch_access(auth, rec.branch_id)
    rec.approved_by = auth.user.id
    record_audit(db, auth, action="workforce.attendance_approve", entity_type="attendance", entity_id=str(rec.id), branch_id=rec.branch_id)
    db.commit()
    return {"id": rec.id, "approvedBy": rec.approved_by}


@router.post("/leaves", status_code=201)
def apply_leave(
    body: LeaveIn,
    auth: AuthContext = Depends(require_permission("jobs:read")),
    db: Session = Depends(get_db),
):
    emp = db.get(Employee, body.employee_id)
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")
    assert_branch_access(auth, emp.branch_id)

    lv = LeaveRequest(
        id=f"LV-{uuid.uuid4().hex[:6].upper()}",
        employee_id=emp.id,
        branch_id=emp.branch_id,
        start_date=body.start_date,
        end_date=body.end_date,
        reason=body.reason.strip(),
        status="Pending",
    )
    db.add(lv)
    db.commit()
    return {"id": lv.id, "status": lv.status}


@router.patch("/leaves/{leave_id}/decide")
def decide_leave(
    leave_id: str,
    body: LeaveDecisionIn,
    auth: AuthContext = Depends(require_permission("users:write")),
    db: Session = Depends(get_db),
):
    if body.status not in {"Approved", "Rejected"}:
        raise HTTPException(status_code=400, detail="Status must be Approved or Rejected")
    lv = db.get(LeaveRequest, leave_id)
    if not lv:
        raise HTTPException(status_code=404, detail="Leave request not found")
    assert_branch_access(auth, lv.branch_id)
    lv.status = body.status
    lv.approved_by = auth.user.id
    record_audit(db, auth, action="workforce.leave_decide", entity_type="leave", entity_id=lv.id, branch_id=lv.branch_id, details={"status": body.status})
    db.commit()
    return {"id": lv.id, "status": lv.status}


@router.get("/productivity")
def technician_productivity(
    branch_id: str | None = Query(default=None),
    auth: AuthContext = Depends(require_permission("jobs:read")),
    db: Session = Depends(get_db),
):
    if branch_id:
        assert_branch_access(auth, branch_id)
    emps = [
        e
        for e in db.scalars(select(Employee)).all()
        if (branch_id and e.branch_id == branch_id) or (not branch_id and (e.branch_id in auth.branch_ids))
    ]
    jobs = db.scalars(select(JobCard).where(JobCard.organization_id == auth.user.organization_id)).all()
    sites = {b.id:b.name for b in db.scalars(select(Branch).where(Branch.id.in_(auth.branch_ids)))}
    qcs = db.scalars(select(QualityCheck)).all()
    qc_by_job = {q.job_card_id: q.passed for q in qcs}

    report = []
    for e in emps:
        if "tech" not in e.role.lower():
            continue
        assigned = [j for j in jobs if j.tech == e.name and j.branch_name == sites.get(e.branch_id)]
        completed = [j for j in assigned if j.status in {"Ready for Delivery", "Delivered", "Completed"}]
        qc_jobs = [j for j in assigned if j.id in qc_by_job]
        qc_passed = sum(1 for j in qc_jobs if qc_by_job[j.id])
        report.append(
            {
                "employeeId": e.id,
                "name": e.name,
                "branchId": e.branch_id,
                "reworkCount": sum(1 for q in qcs if not q.passed and q.job_card_id in {j.id for j in assigned}),
                "assignedJobs": len(assigned),
                "completedJobs": len(completed),
                "qcPassRate": round((qc_passed / len(qc_jobs)) * 100) if qc_jobs else 100,
            }
        )
    return report


@router.post("/payroll/run", status_code=201)
def run_payroll(
    body: PayrollRunIn,
    auth: AuthContext = Depends(require_permission("billing:write")),
    db: Session = Depends(get_db),
):
    emp = db.get(Employee, body.employee_id)
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")
    assert_branch_access(auth, emp.branch_id)

    if auth.user.role_key not in {"accounts_finance", "super_admin", "business_admin", "branch_admin"}:
        raise HTTPException(403, "Payroll access required")
    if min(body.overtime_pay, body.incentives) < 0:
        raise HTTPException(422, "Invalid payroll additions")
    calc = _compute_statutory_payroll(emp, body.overtime_pay, body.incentives)
    run = PayrollRun(
        id=f"PAYR-{uuid.uuid4().hex[:6].upper()}",
        employee_id=emp.id,
        branch_id=emp.branch_id,
        pay_month=body.pay_month,
        overtime_pay=body.overtime_pay,
        incentives=body.incentives,
        created_by=auth.user.id,
        **calc,
    )
    db.add(run)
    record_audit(db, auth, action="workforce.payroll_run", entity_type="payroll", entity_id=run.id, branch_id=emp.branch_id, details={"employee_id": emp.id, "net_pay": run.net_pay})
    db.commit()
    return {
        "id": run.id,
        "employeeId": emp.id,
        "payMonth": run.pay_month,
        "grossSalary": run.gross_salary,
        "epfEmployee": run.epf_employee,
        "esiEmployee": run.esi_employee,
        "professionalTax": run.professional_tax,
        "netPay": run.net_pay,
    }


@router.get("/payroll")
def list_payroll(
    auth: AuthContext = Depends(require_permission("billing:read")),
    db: Session = Depends(get_db),
):
    if auth.user.role_key not in {"accounts_finance", "super_admin", "business_admin", "branch_admin"}:
        raise HTTPException(403, "Payroll access required")
    rows = db.scalars(select(PayrollRun).order_by(PayrollRun.created_at.desc())).all()
    return [
        {
            "id": r.id,
            "employeeId": r.employee_id,
            "branchId": r.branch_id,
            "payMonth": r.pay_month,
            "grossSalary": r.gross_salary,
            "netPay": r.net_pay,
            "status": r.status,
        }
        for r in rows
        if r.branch_id in auth.branch_ids
    ]


@router.get("/payroll/{run_id}/payslip")
def payslip(run_id: str, auth: AuthContext = Depends(require_permission("billing:read")), db: Session = Depends(get_db)):
    from fastapi.responses import PlainTextResponse
    if auth.user.role_key not in {"accounts_finance", "super_admin", "business_admin", "branch_admin"}:
        raise HTTPException(403, "Payroll access required")
    row = db.get(PayrollRun, run_id)
    if not row:
        raise HTTPException(404)
    assert_branch_access(auth, row.branch_id)
    employee = db.get(Employee, row.employee_id)
    lines = ["Automotive Garage OS", "Payslip  " + row.pay_month, employee.name + "  " + employee.id,
             "Branch  " + row.branch_id, "Amounts in INR", ""]
    for field in ("gross_salary", "overtime_pay", "incentives", "epf_employee", "esi_employee", "professional_tax", "net_pay"):
        lines.append(f"{field.replace('_', ' ').title():24} {getattr(row, field):>12,}")
    record_audit(db, auth, "payroll.download", "payroll", row.id, row.branch_id)
    db.commit()
    return PlainTextResponse("\n".join(lines), headers={"Content-Disposition": f'attachment; filename="{run_id}.txt"', "Cache-Control": "no-store"})


class FaceEnrollIn(BaseModel):
    employee_id: str
    image_base64: str


class FaceVerifyIn(BaseModel):
    image_base64: str
    branch_id: str = ""
    kind: str = "Clock in"


@router.post("/attendance/face-enroll")
def face_enroll(body: FaceEnrollIn, auth: AuthContext = Depends(get_current_auth)):
    from app.services.face_recognition import enroll_face

    try:
        return enroll_face(body.employee_id, body.image_base64)
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(400, str(exc))


@router.post("/attendance/face-verify")
def face_verify(body: FaceVerifyIn, auth: AuthContext = Depends(get_current_auth)):
    from app.services.face_recognition import verify_face

    try:
        return verify_face(body.image_base64)
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(400, str(exc))
