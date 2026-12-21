from datetime import datetime, timezone
from sqlalchemy import DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class InsuranceClaim(Base):
    __tablename__ = "insurance_claims"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    branch_id: Mapped[str] = mapped_column(ForeignKey("branches.id"), nullable=False, index=True)
    job_card_id: Mapped[str] = mapped_column(String(32), default="")
    vehicle_reg: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    insurer_name: Mapped[str] = mapped_column(String(120), nullable=False)
    policy_number: Mapped[str] = mapped_column(String(64), nullable=False)
    policy_valid_till: Mapped[str] = mapped_column(String(24), default="")
    accident_summary: Mapped[str] = mapped_column(Text, default="")
    damage_photos: Mapped[list] = mapped_column(JSON, default=list)
    surveyor_name: Mapped[str] = mapped_column(String(120), default="")
    surveyor_phone: Mapped[str] = mapped_column(String(32), default="")
    estimated_amount: Mapped[int] = mapped_column(Integer, default=0)
    deductible_amount: Mapped[int] = mapped_column(Integer, default=0)
    approved_amount: Mapped[int] = mapped_column(Integer, default=0)
    settled_amount: Mapped[int] = mapped_column(Integer, default=0)
    pending_docs: Mapped[list] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(String(32), default="Registered")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SupplierPayment(Base):
    __tablename__ = "supplier_payments"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    supplier_id: Mapped[str] = mapped_column(ForeignKey("suppliers.id"), nullable=False, index=True)
    branch_id: Mapped[str] = mapped_column(ForeignKey("branches.id"), nullable=False, index=True)
    purchase_order_id: Mapped[str] = mapped_column(String(32), default="")
    amount: Mapped[int] = mapped_column(Integer, nullable=False)
    mode: Mapped[str] = mapped_column(String(32), default="Bank Transfer")
    reference_no: Mapped[str] = mapped_column(String(80), default="")
    recorded_by: Mapped[str] = mapped_column(String(36), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
