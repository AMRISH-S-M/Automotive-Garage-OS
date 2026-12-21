"""Keep fixture writes out of the configured application database."""
import os
from uuid import uuid4
from pathlib import Path
import tempfile

if os.environ.get("GARAGE_TEST_NEON") == "1":
    import atexit
    from sqlalchemy import create_engine
    from alembic import command
    from alembic.config import Config
    from app.core.config import settings

    settings.seed_demo = True
    target = create_engine(settings.database_url)
    assert target.url.get_backend_name() == "postgresql"
    schema = "garage_test_" + uuid4().hex
    with target.begin() as conn:
        conn.exec_driver_sql(f"CREATE SCHEMA {schema}")

    @atexit.register
    def cleanup():
        with target.begin() as conn:
            conn.exec_driver_sql(f"DROP SCHEMA {schema} CASCADE")

    settings.database_url = target.url.update_query_dict({"options": "-csearch_path=" + schema}).render_as_string(hide_password=False)
    from app.core.database import engine
    with engine.connect() as conn:
        if conn.exec_driver_sql("SHOW search_path").scalar() != schema:
            raise RuntimeError("Test schema isolation failed")
    command.upgrade(Config(str(Path(__file__).resolve().parents[1] / "alembic.ini")), "head")
else:
    path = Path(tempfile.gettempdir()) / f"garage-test-{uuid4().hex}.db"
    os.environ["DATABASE_URL"] = f"sqlite+pysqlite:///{path.as_posix()}"
os.environ.setdefault("SECRET_KEY", uuid4().hex)
