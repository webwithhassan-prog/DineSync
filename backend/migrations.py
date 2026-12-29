"""Additive, repeatable upgrades applied to every restaurant database."""
import re
from sqlalchemy import inspect, text

ADDITIONS = {
    "menu_items": {
        "name_ur": "TEXT NOT NULL DEFAULT ''",
        "description": "TEXT NOT NULL DEFAULT ''",
        "description_ur": "TEXT NOT NULL DEFAULT ''",
        "portion": "TEXT NOT NULL DEFAULT ''",
        "portion_ur": "TEXT NOT NULL DEFAULT ''",
        "dietary_tags": "JSON NOT NULL DEFAULT '[]'",
        "allergens": "JSON NOT NULL DEFAULT '[]'",
    },
    "orders": {name: "DATETIME" for name in ("approved_at", "cooking_at", "ready_at", "served_at")},
    "restaurant_tables": {"guest_orders_blocked": "BOOLEAN NOT NULL DEFAULT 0"},
    "saas_tenant_clients": {"code": "TEXT"},
    "restaurant_config": {
        "setup_completed": "BOOLEAN NOT NULL DEFAULT 0",
        "require_table_code": "BOOLEAN NOT NULL DEFAULT 0",
        "simple_mode": "BOOLEAN NOT NULL DEFAULT 1",
        "guest_can_open_table": "BOOLEAN NOT NULL DEFAULT 0",
        "guest_max_per_dish": "INTEGER NOT NULL DEFAULT 10",
        "guest_max_items": "INTEGER NOT NULL DEFAULT 30",
        "guest_max_orders": "INTEGER NOT NULL DEFAULT 3",
        "approval_above": "INTEGER NOT NULL DEFAULT 10000",
        "loyalty_enabled": "BOOLEAN NOT NULL DEFAULT 0",
        "loyalty_target": "INTEGER NOT NULL DEFAULT 5",
        "loyalty_reward": "TEXT NOT NULL DEFAULT 'Complimentary drink'",
        "loyalty_reward_ur": "TEXT NOT NULL DEFAULT ''",
    },
}


def column_sql(definition, dialect):
    """Adjust the SQLite column types above for PostgreSQL."""
    if dialect != "postgresql":
        return definition
    definition = definition.replace("DATETIME", "TIMESTAMP")
    if definition.startswith("BOOLEAN"):
        definition = re.sub(r"DEFAULT 0\b", "DEFAULT false", definition)
        definition = re.sub(r"DEFAULT 1\b", "DEFAULT true", definition)
    return definition


def missing_columns(engine):
    info = inspect(engine)
    present = set(info.get_table_names())
    missing = {}
    for table, columns in ADDITIONS.items():
        if table not in present:
            continue
        existing = {c["name"] for c in info.get_columns(table)}
        absent = {name: definition for name, definition in columns.items() if name not in existing}
        if absent:
            missing[table] = absent
    return missing


def snapshot_before_upgrade(engine):
    """Keep a complete copy of the database as it was before the upgrade."""
    import os
    from datetime import datetime
    from pathlib import Path
    from database import local_folder
    stamp = datetime.utcnow().strftime("%Y%m%dT%H%M%S%f")
    if engine.dialect.name == "sqlite":
        import sqlite3
        from contextlib import closing
        source = Path(engine.url.database).resolve()
        folder = Path(os.getenv("DINESYNC_BACKUP_DIR", str(source.parent / "backups"))) / "before-upgrade"
        folder.mkdir(parents=True, exist_ok=True)
        destination = folder / (source.stem + "-" + stamp + ".db")
        raw = engine.raw_connection()
        try:
            with closing(sqlite3.connect(destination)) as copy:
                raw.driver_connection.backup(copy)
                if copy.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                    raise RuntimeError("Pre-upgrade snapshot did not pass verification")
        finally:
            raw.close()
        return destination
    from dbcopy import export_to_sqlite
    with engine.connect() as conn:
        schema = conn.execute(text("SELECT current_schema()")).scalar()
    folder = Path(os.getenv("DINESYNC_BACKUP_DIR", str(local_folder("backups")))) / "before-upgrade"
    folder.mkdir(parents=True, exist_ok=True)
    return export_to_sqlite(engine, folder / (schema + "-" + stamp + ".db"))


def move_to_one_package(engine):
    """Every restaurant now has every feature. Former Lite ones keep opening tables by QR alone."""
    info = inspect(engine)
    has = lambda table, column: info.has_table(table) and column in {c["name"] for c in info.get_columns(table)}
    with engine.begin() as conn:
        if has("restaurant_config", "subscription_tier"):
            conn.execute(text("UPDATE restaurant_config SET guest_can_open_table = true, require_table_code = false WHERE subscription_tier = 'LITE'"))
            conn.execute(text("UPDATE restaurant_config SET subscription_tier = 'ENTERPRISE' WHERE subscription_tier <> 'ENTERPRISE'"))
        if has("saas_tenant_clients", "tier"):
            conn.execute(text("UPDATE saas_tenant_clients SET tier = 'ENTERPRISE' WHERE tier <> 'ENTERPRISE'"))


def apply(engine):
    add_missing_columns(engine)
    move_to_one_package(engine)


def add_missing_columns(engine):
    missing = missing_columns(engine)
    if not missing:
        return
    snapshot_before_upgrade(engine)
    with engine.begin() as conn:
        for table, columns in missing.items():
            for name, definition in columns.items():
                conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {column_sql(definition, engine.dialect.name)}"))
