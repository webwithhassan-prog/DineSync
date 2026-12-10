"""Copy every DineSync table from one database to another (SQLite <-> PostgreSQL).

Used for PostgreSQL backups (each snapshot is a self-contained SQLite file, so the existing
backup list, checks and copies to an external drive keep working), for the demo reset, and for
moving an existing SQLite installation to PostgreSQL (move_to_postgres.py).
"""
from contextlib import closing
import sqlite3
from pathlib import Path

from sqlalchemy import Integer, func, inspect, insert, select, text

from database import Base, make_engine
import models  # noqa: F401  (registers the restaurant tables)
import security  # noqa: F401  (registers staff accounts, sessions and the audit log)

CHUNK = 500


def tables():
    """Every table, parents before children."""
    return Base.metadata.sorted_tables


def row_counts(engine):
    present = set(inspect(engine).get_table_names())
    with engine.connect() as conn:
        return {t.name: conn.execute(select(func.count()).select_from(t)).scalar()
                for t in tables() if t.name in present}


def copy_all(source, target):
    """Replace everything in target with the rows in source. One transaction on the target: all or nothing.
    Columns the source does not have yet (an older database) get the model's default."""
    source_info = inspect(source)
    present = set(source_info.get_table_names())
    Base.metadata.create_all(target)
    copied = {}
    with source.connect() as src, target.begin() as dst:
        for table in reversed(tables()):
            dst.execute(table.delete())
        for table in tables():
            if table.name not in present:
                continue
            available = {c["name"] for c in source_info.get_columns(table.name)}
            columns = [c for c in table.columns if c.name in available]
            result = src.execute(select(*columns))
            copied[table.name] = 0
            while rows := result.fetchmany(CHUNK):
                dst.execute(insert(table), [dict(row._mapping) for row in rows])
                copied[table.name] += len(rows)
        if target.dialect.name == "postgresql":
            reset_sequences(dst)
    return copied


def reset_sequences(conn):
    """After rows are copied with their IDs, new rows must continue after the highest ID."""
    for table in tables():
        keys = list(table.primary_key.columns)
        if len(keys) != 1 or not isinstance(keys[0].type, Integer):
            continue
        column = keys[0].name
        sequence = conn.execute(text("SELECT pg_get_serial_sequence(:t, :c)"), {"t": table.name, "c": column}).scalar()
        if sequence:
            conn.execute(text(f'SELECT setval(:s, COALESCE((SELECT MAX("{column}") FROM "{table.name}"), 0) + 1, false)'), {"s": sequence})


def export_to_sqlite(source, destination):
    """Write a complete, checked SQLite copy of a restaurant's database to destination."""
    destination = Path(destination)
    target = make_engine(f"sqlite:///{destination.resolve().as_posix()}")
    try:
        copy_all(source, target)
    finally:
        target.dispose()
    with closing(sqlite3.connect(destination)) as check:
        check.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        check.execute("PRAGMA journal_mode=DELETE")
        if check.execute("PRAGMA integrity_check").fetchone()[0] != "ok" or check.execute("PRAGMA foreign_key_check").fetchall():
            raise RuntimeError("The exported copy did not pass its integrity check")
    for leftover in (destination.with_name(destination.name + "-wal"), destination.with_name(destination.name + "-shm")):
        leftover.unlink(missing_ok=True)
    return destination
