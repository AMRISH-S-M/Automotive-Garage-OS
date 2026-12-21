from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Employee(Base):
    __tablename__ = "employees"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), default="ORG-01")
    branch_id: Mapped[str] = mapped_column(ForeignKey("branches.id"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    role: Mapped[str] = mapped_column(String(64), nullable=False)
    phone: Mapped[str] = mapped_column(String(32), default="")
    shift_name: Mapped[str] = mapped_column(String(48), default="General (09:00-18:00)")
    skills: Mapped[str] = mapped_column(String(240), default="")
    experience_years: Mapped[int] = mapped_column(Integer, default=2)
    base_salary: Mapped[int] = mapped_column(Integer, default=18000)
    hra: Mapped[int] = mapped_column(Integer, default=4000)
    epf_eligible: Mapped[bool] = mapped_column(Boolean, default=True)
    esi_eligible: Mapped[bool] = mapped_column(Boolean, default=True)
    pt_applicable: Mapped[bool] = mapped_column(Boolean, default=True)
    status: Mapped[str] = mapped_column(String(24), default="Active")


class AttendanceRecord(Base):
    __tablename__ = "attendance_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    employee_id: Mapped[str] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True)
    branch_id: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    work_date: Mapped[str] = mapped_column(String(20), nullable=False)
    check_in: Mapped[str] = mapped_column(String(16), default="09:00")
    check_out: Mapped[str] = mapped_column(String(16), default="")
    status: Mapped[str] = mapped_column(String(24), default="Present")
    approved_by: Mapped[str] = mapped_column(String(36), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class LeaveRequest(Base):
    __tablename__ = "leave_requests"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    employee_id: Mapped[str] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True)
    branch_id: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    start_date: Mapped[str] = mapped_column(String(20), nullable=False)
    end_date: Mapped[str] = mapped_column(String(20), nullable=False)
    reason: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(24), default="Pending")
    approved_by: Mapped[str] = mapped_column(String(36), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class PayrollRun(Base):
    __tablename__ = "payroll_runs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    employee_id: Mapped[str] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True)
    branch_id: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    pay_month: Mapped[str] = mapped_column(String(16), nullable=False)
    gross_salary: Mapped[int] = mapped_column(Integer, nullable=False)
    overtime_pay: Mapped[int] = mapped_column(Integer, default=0)
    incentives: Mapped[int] = mapped_column(Integer, default=0)
    epf_employee: Mapped[int] = mapped_column(Integer, default=0)
    epf_employer: Mapped[int] = mapped_column(Integer, default=0)
    esi_employee: Mapped[int] = mapped_column(Integer, default=0)
    esi_employer: Mapped[int] = mapped_column(Integer, default=0)
    professional_tax: Mapped[int] = mapped_column(Integer, default=0)
    net_pay: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="Generated")
    created_by: Mapped[str] = mapped_column(String(36), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
