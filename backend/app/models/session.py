from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy import String, BigInteger
from app.core.database import Base


class RevokedSession(Base):
    __tablename__ = "revoked_sessions"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    expires: Mapped[int] = mapped_column(BigInteger, index=True)


class Evidence(Base):
    __tablename__ = "vehicle_evidence"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    content_type: Mapped[str] = mapped_column(String(32))
    content: Mapped[bytes]
