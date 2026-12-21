from alembic import op
import sqlalchemy as sa

revision = "002_sessions"
down_revision = "001_foundation"


def upgrade():
    op.create_table("revoked_sessions", sa.Column("id", sa.String(32), primary_key=True),
                    sa.Column("expires", sa.BigInteger, nullable=False, index=True))
    op.create_table("vehicle_evidence", sa.Column("id", sa.String(40), primary_key=True),
                    sa.Column("content_type", sa.String(32), nullable=False),
                    sa.Column("content", sa.LargeBinary, nullable=False))
    if op.get_bind().dialect.name == "postgresql":
        op.execute("""CREATE FUNCTION garage_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
                    BEGIN RAISE EXCEPTION 'Append-only garage history'; END; $$""")
        for table in ("audit_logs", "stock_movements"):
            op.execute(f"""CREATE TRIGGER preserve_history BEFORE UPDATE OR DELETE OR TRUNCATE
                            ON {table} FOR EACH STATEMENT EXECUTE FUNCTION garage_append_only()""")


def downgrade():
    raise RuntimeError("Preserve session revocations and evidence. Use a forward migration.")
