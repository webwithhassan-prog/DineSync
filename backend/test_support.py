"""Shared setup for the check suites: which database they run against.

By default each run uses fresh SQLite files in a temporary folder. To run the same checks on PostgreSQL, set
DINESYNC_TEST_DATABASE_URL to a PostgreSQL address whose user may create databases, for example the local one:
    $env:DINESYNC_TEST_DATABASE_URL = (Get-Content backend\\.env | Select-String '^DATABASE_URL=').Line.Split('=',2)[1]
Each run then creates its own throwaway database (dinesync_check_<random>) and drops it at the end.
The real database is never touched.
"""
import atexit
import os
import secrets
from pathlib import Path


def configure(root: Path):
    """Point DATABASE_URL at a fresh test database. Returns a short label for the run."""
    admin_url = os.getenv("DINESYNC_TEST_DATABASE_URL", "").strip()
    if not admin_url:
        os.environ["DATABASE_URL"] = "sqlite:///" + (root / "main.db").resolve().as_posix()
        return "SQLite"
    from sqlalchemy import create_engine, text
    from sqlalchemy.engine import make_url
    name = "dinesync_check_" + secrets.token_hex(4)
    admin = create_engine(make_url(admin_url), isolation_level="AUTOCOMMIT")
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))

    def drop():
        try:
            import database
            database.engine.dispose()
            import tenancy
            tenancy.dispose_all()
        except Exception:
            pass
        with admin.connect() as conn:
            conn.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
        admin.dispose()
    atexit.register(drop)
    os.environ["DATABASE_URL"] = make_url(admin_url).set(database=name).render_as_string(hide_password=False)
    return "PostgreSQL"
