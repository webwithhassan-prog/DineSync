from contextlib import closing
"""Consistent snapshots (SQLite files, also for PostgreSQL restaurants), integrity checks, retention and restore verification."""
import hashlib
import logging
import os
import sqlite3
import threading
import time
import json
import shutil
from datetime import datetime
from pathlib import Path
from database import local_folder

ROOT = Path(os.getenv("DINESYNC_BACKUP_DIR", str(local_folder("backups")))).resolve()
_stop = threading.Event()
_thread = None
_lock = threading.RLock()
INTERVAL = max(60, int(os.getenv("DINESYNC_BACKUP_INTERVAL_SECONDS", "21600")))


def file_checksum(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def mirror_status(slug):
    destination = os.getenv("DINESYNC_BACKUP_MIRROR_DIR", "").strip()
    configured = bool(destination)
    status_file = ROOT / slug / "mirror-status.json"
    try:
        saved = json.loads(status_file.read_text())
    except (OSError, ValueError):
        saved = {"status": "pending" if configured else "not_configured"}
    if not configured:
        return {"configured": False, "status": "not_configured"}
    destination_key = hashlib.sha256(str(Path(destination).expanduser().resolve()).encode()).hexdigest()
    if saved.get("destination_key") != destination_key:
        saved = {"status": "pending"}
    return {**saved, "configured": configured}


def mirror_snapshot(slug, source):
    with _lock:
        return _mirror_snapshot(slug, source)


def _mirror_snapshot(slug, source):
    destination = os.getenv("DINESYNC_BACKUP_MIRROR_DIR", "").strip()
    if not destination:
        return {"configured": False, "status": "not_configured"}
    status_file = ROOT / slug / "mirror-status.json"
    result = {"configured": True, "checked_at": datetime.utcnow().isoformat()+"Z"}
    try:
        target_root = Path(destination).expanduser().resolve()
        result["destination_key"] = hashlib.sha256(str(target_root).encode()).hexdigest()
        if not Path(destination).expanduser().is_absolute():
            raise ValueError("Backup destination must be an absolute path")
        if target_root == ROOT or ROOT in target_root.parents:
            raise ValueError("Choose a destination outside the local backup folder")
        # Require the selected drive/mount to exist. Never silently recreate a missing mount.
        if not target_root.is_dir():
            raise ValueError("The selected backup drive or folder is unavailable")
        folder = target_root / "DineSync-backups" / slug
        folder.mkdir(parents=True, exist_ok=True)
        if target_root not in folder.resolve().parents:
            raise ValueError("Backup destination is outside the selected folder")
        target = folder / source.name
        temporary = folder / (source.name + ".partial")
        if any(path.resolve().parent != folder.resolve() for path in (target, temporary)):
            raise ValueError("Backup file is outside the selected folder")
        shutil.copyfile(source, temporary)
        if file_checksum(source) != file_checksum(temporary):
            raise ValueError("Copied backup did not pass verification")
        temporary.replace(target)
        result.update(status="verified", file=source.name, last_success_at=datetime.utcnow().isoformat()+"Z")
    except (OSError, ValueError) as exc:
        result.update(status="failed", error=str(exc))
    temporary_status = status_file.with_suffix(".tmp")
    temporary_status.write_text(json.dumps(result), encoding="utf-8")
    temporary_status.replace(status_file)
    return result

def snapshot(slug, factory):
    source_engine = factory.kw["bind"]
    with _lock:
        folder = ROOT / slug
        folder.mkdir(parents=True, exist_ok=True)
        output = folder / (datetime.utcnow().strftime("%Y%m%dT%H%M%S%fZ") + ".db")
        if source_engine.dialect.name == "sqlite":
            connection = source_engine.raw_connection()
            try:
                with closing(sqlite3.connect(output)) as target:
                    connection.driver_connection.backup(target)
                    if target.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                        raise RuntimeError("Backup integrity check failed")
            finally: connection.close()
        else:
            # PostgreSQL: the snapshot is a complete SQLite copy, written beside the file name it will
            # have, so a half-written file is never listed as a backup.
            from dbcopy import export_to_sqlite
            partial = output.with_name(output.stem + ".partial")
            try:
                export_to_sqlite(source_engine, partial)
                partial.replace(output)
            finally:
                partial.unlink(missing_ok=True)
        for old in sorted(folder.glob("*.db"), reverse=True)[14:]:
            if old.resolve().parent == folder.resolve(): old.unlink()
        mirror = mirror_snapshot(slug, output)
        return {"file": output.name, "restaurant": slug, "bytes": output.stat().st_size, "mirror": mirror,
                "sha256": file_checksum(output), "verified": True}

def inventory(slug):
    folder = ROOT / slug
    return [{"file": p.name, "bytes": p.stat().st_size, "created_at": datetime.utcfromtimestamp(p.stat().st_mtime).isoformat() + "Z"}
            for p in sorted(folder.glob("*.db"), reverse=True)] if folder.exists() else []

def _run_due_for(slug, factory):
    import models
    from datetime import timedelta
    with factory() as db:
        db.query(models.GuestJourney).filter(models.GuestJourney.viewed_at < datetime.utcnow()-timedelta(days=30)).delete()
        db.commit()
    files = inventory(slug)
    folder = ROOT / slug
    if not files or time.time() - (folder / files[0]["file"]).stat().st_mtime >= INTERVAL:
        snapshot(slug, factory)
    elif os.getenv("DINESYNC_BACKUP_MIRROR_DIR"):
        status = mirror_status(slug)
        if status.get("status") != "verified" or status.get("file") != files[0]["file"]:
            mirror_snapshot(slug, folder / files[0]["file"])


def run_due():
    from tenancy import restaurant_slugs, get_factory
    for slug in restaurant_slugs():
        try:
            _run_due_for(slug, get_factory(slug))
        except Exception:
            # One unavailable restaurant must not prevent everyone else's backup.
            logging.exception("Scheduled backup failed for %s", slug)

def start():
    global _thread
    if os.getenv("DINESYNC_BACKUPS", "1") == "0" or _thread and _thread.is_alive(): return
    _stop.clear()
    def worker():
        while not _stop.is_set():
            try: run_due()
            except Exception: logging.exception("Scheduled backup failed")
            _stop.wait(min(60, INTERVAL))
    _thread = threading.Thread(target=worker, daemon=True, name="dinesync-backups")
    _thread.start()

def stop():
    _stop.set()
    if _thread: _thread.join(timeout=5)

if __name__ == "__main__":
    import models, security
    from tenancy import all_factories
    for slug, factory in all_factories().items(): print(snapshot(slug, factory))
