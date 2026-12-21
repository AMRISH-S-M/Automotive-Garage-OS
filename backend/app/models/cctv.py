from datetime import datetime, timezone
from sqlalchemy import DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Camera(Base):
    __tablename__ = "cameras"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    branch_id: Mapped[str] = mapped_column(ForeignKey("branches.id"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    zone: Mapped[str] = mapped_column(String(64), nullable=False)  # Entrance | Repair Bay | Wash Bay | Reception
    protocol: Mapped[str] = mapped_column(String(24), default="SIMULATED")  # RTSP | ONVIF | SIMULATED
    stream_url: Mapped[str] = mapped_column(String(320), default="")
    pos_x: Mapped[float] = mapped_column(Float, default=0.0)
    pos_y: Mapped[float] = mapped_column(Float, default=3.2)
    pos_z: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(24), default="Simulated")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class CameraEvent(Base):
    __tablename__ = "camera_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    camera_id: Mapped[str] = mapped_column(ForeignKey("cameras.id", ondelete="CASCADE"), nullable=False, index=True)
    branch_id: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    event_type: Mapped[str] = mapped_column(String(40), nullable=False)  # VEHICLE_ENTRY | ANPR_DETECTED | BAY_OCCUPIED | RESTRICTED_ZONE
    detected_plate: Mapped[str] = mapped_column(String(32), default="")
    confidence: Mapped[float] = mapped_column(Float, default=0.0)
    snapshot_url: Mapped[str] = mapped_column(String(320), default="")
    linked_job_id: Mapped[str] = mapped_column(String(32), default="")
    review_status: Mapped[str] = mapped_column(String(24), default="Pending Review")  # Pending Review | Confirmed | Dismissed
    reviewed_by: Mapped[str] = mapped_column(String(36), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
