from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class WashService(Base):
    __tablename__ = "wash_services"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id"), default="ORG-01")
    category: Mapped[str] = mapped_column(String(48), nullable=False)  # Exterior Wash | Foam Wash | Detailing | Ceramic
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    price: Mapped[int] = mapped_column(Integer, nullable=False)
    duration_mins: Mapped[int] = mapped_column(Integer, default=45)
    vehicle_category: Mapped[str] = mapped_column(String(48), default="All")
    gst_rate: Mapped[float] = mapped_column(Float, default=0.18)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class WashBooking(Base):
    __tablename__ = "wash_bookings"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    branch_id: Mapped[str] = mapped_column(ForeignKey("branches.id"), nullable=False, index=True)
    service_id: Mapped[str] = mapped_column(ForeignKey("wash_services.id"), nullable=False)
    customer_name: Mapped[str] = mapped_column(String(120), nullable=False)
    vehicle_name: Mapped[str] = mapped_column(String(80), default="")
    vehicle_reg: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    slot_date: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    slot_time: Mapped[str] = mapped_column(String(16), nullable=False)
    booking_type: Mapped[str] = mapped_column(String(24), default="Scheduled")  # Scheduled | Walk-in
    assigned_staff: Mapped[str] = mapped_column(String(120), default="")
    status: Mapped[str] = mapped_column(String(32), default="Booked")
    job_card_id: Mapped[str] = mapped_column(String(32), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
