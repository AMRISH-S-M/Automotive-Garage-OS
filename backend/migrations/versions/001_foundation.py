"""Adopt existing garage tables without replacing records."""
from alembic import op
import sqlalchemy as sa
from app.core.database import Base

revision = "001_foundation"
down_revision = None


def upgrade():
    db = op.get_bind()
    baseline = [t for t in Base.metadata.sorted_tables if t.name not in {"revoked_sessions", "vehicle_evidence"}]
    Base.metadata.create_all(db, tables=baseline, checkfirst=True)
    inspector = sa.inspect(db)
    for table in baseline:
        existing = {c["name"] for c in inspector.get_columns(table.name)}
        for column in table.columns:
            if column.name in existing:
                continue
            if table.name in {"customers", "vehicles"} and column.name in {
                "address", "comm_preferences", "variant", "vin", "engine_no",
                "insurance_provider", "insurance_policy_no", "insurance_valid_till"
            }:
                default = "{}" if column.name == "comm_preferences" else ""
                op.add_column(table.name, sa.Column(column.name, column.type, server_default=default))
            else:
                raise RuntimeError(f"Review missing column {table.name}.{column.name} before adoption")


def downgrade():
    raise RuntimeError("The adopted garage schema must be preserved.")
