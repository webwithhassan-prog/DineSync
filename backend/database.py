import os
from contextvars import ContextVar
from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DEFAULT_DB_PATH = os.path.join(BASE_DIR, "dinesync.db")
# SQLite by default; set DATABASE_URL to use PostgreSQL.
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DEFAULT_DB_PATH}")
# Hosts like Render give postgres:// URLs; switch them to the psycopg driver.
for _prefix in ("postgres://", "postgresql://"):
    if DATABASE_URL.startswith(_prefix):
        DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL[len(_prefix):]
IS_SQLITE = DATABASE_URL.startswith("sqlite")


def make_engine(url, schema=None):
    """Engine for one restaurant. On PostgreSQL each restaurant is a schema; the main one is "public"."""
    if url.startswith("sqlite"):
        new_engine = create_engine(url, connect_args={"check_same_thread": False, "timeout": 30.0}, pool_pre_ping=True)

        @event.listens_for(new_engine, "connect")
        def set_sqlite_pragma(dbapi_connection, connection_record):
            # WAL mode lets screens read while an order is being written.
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA synchronous=NORMAL")
            cursor.execute("PRAGMA busy_timeout=30000")
            cursor.execute("PRAGMA cache_size=-64000")  # 64MB in-memory page cache
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()
        return new_engine
    # Times are stored without a zone and always mean UTC, as on SQLite.
    # lock_timeout: a request waiting on a busy table gives up after 15 seconds instead of hanging.
    options = f"-c timezone=UTC -c search_path={schema or 'public'} -c lock_timeout=15000"
    return create_engine(url, connect_args={"options": options}, pool_pre_ping=True, pool_size=10, max_overflow=20)


engine = make_engine(DATABASE_URL)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

# One database (SQLite) or schema (PostgreSQL) per restaurant.
actor_context = ContextVar("actor", default="system")
restaurant_context = ContextVar("restaurant", default="main")
factory_context = ContextVar("session_factory", default=None)


def local_folder(name):
    """Folder for restaurant files and backups."""
    from pathlib import Path
    base = Path(engine.url.database).resolve().parent if IS_SQLITE else Path(BASE_DIR)
    return base / name


def get_db():
    db = (factory_context.get() or SessionLocal)()
    try:
        yield db
    finally:
        db.close()
