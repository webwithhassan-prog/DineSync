from contextlib import closing
"""Staff administration, audit records, restaurant settings and verified backups."""
import hashlib
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from database import get_db, restaurant_context, factory_context, SessionLocal
import models
import schemas
import security
import backup

router = APIRouter()

class AccountCreate(BaseModel):
    username: str = Field(pattern=r"^[a-z0-9][a-z0-9_.-]{2,79}$")
    name: str = Field(min_length=1, max_length=120)
    role: Literal["ADMIN", "WAITER", "KITCHEN"]
    password: str = Field(min_length=12, max_length=256)

class AccountUpdate(BaseModel):
    active: bool | None = None
    password: str | None = Field(default=None, min_length=12, max_length=256)

@router.get("/auth/me")
def me(request: Request):
    return {"username": request.state.username, "role": request.state.role, "restaurant": restaurant_context.get()}

@router.post("/auth/password")
def change_own_password(payload: schemas.PasswordChange, request: Request, db: Session = Depends(get_db)):
    """Any staff member changes their own password. This device stays signed in; their others are signed out."""
    token = request.headers.get("authorization", "").removeprefix("Bearer ")
    # The platform owner's account lives in the main restaurant, whichever one is open.
    factory = SessionLocal if request.state.role == "DEVELOPER" else (factory_context.get() or SessionLocal)
    with factory() as auth_db:
        tries = security.limit_password_tries(auth_db, "change", request.state.username)
        account = auth_db.get(security.StaffAccount, request.state.username)
        if not account or not security.verify_password(payload.current_password, account.password_hash):
            raise HTTPException(403, "Your current password is not correct")
        security.clear_limit(auth_db, tries)
        account.password_hash = security.hash_password(payload.new_password)
        auth_db.query(security.AccessSession).filter(
            security.AccessSession.username == account.username,
            security.AccessSession.token_hash != hashlib.sha256(token.encode()).hexdigest()).delete()
        security.audit(auth_db, request, "PASSWORD_CHANGED", account.username)
        auth_db.commit()
    return {"success": True}

@router.get("/staff")
def staff(db: Session = Depends(get_db)):
    return [{"username": a.username, "name": a.name, "role": a.role, "active": a.active} for a in db.query(security.StaffAccount).all() if a.role != "DEVELOPER"]

@router.post("/staff")
def create_staff(payload: AccountCreate, request: Request, db: Session = Depends(get_db)):
    if db.get(security.StaffAccount, payload.username): raise HTTPException(409, "Username already exists")
    db.add(security.StaffAccount(username=payload.username, name=payload.name.strip(), role=payload.role,
                                 password_hash=security.hash_password(payload.password)))
    security.audit(db, request, "STAFF_CREATED", payload.username)
    db.commit()
    return {"success": True}

@router.patch("/staff/{username}")
def edit_staff(username: str, payload: AccountUpdate, request: Request, db: Session = Depends(get_db)):
    account = db.get(security.StaffAccount, username)
    if not account or account.role == "DEVELOPER": raise HTTPException(404, "Staff member not found")
    if payload.active is False and username == request.state.username: raise HTTPException(409, "You cannot disable your own account")
    if payload.active is not None: account.active = payload.active
    if payload.password: account.password_hash = security.hash_password(payload.password)
    db.query(security.AccessSession).filter_by(username=username).delete()
    security.audit(db, request, "STAFF_UPDATED", username)
    db.commit()
    return {"success": True}

@router.get("/audit")
def audit_history(db: Session = Depends(get_db)):
    return db.query(security.AuditEvent).order_by(security.AuditEvent.id.desc()).limit(200).all()

@router.get("/backups")
def backups(): return {"files": backup.inventory(restaurant_context.get()), "interval_seconds": backup.INTERVAL, "mirror": backup.mirror_status(restaurant_context.get())}

@router.post("/backups")
def create_backup(request: Request, db: Session = Depends(get_db)):
    result = backup.snapshot(restaurant_context.get(), factory_context.get() or SessionLocal)
    security.audit(db, request, "BACKUP_CREATED", result["file"])
    db.commit()
    return result

class ProfileUpdate(BaseModel):
    restaurant_name: str = Field(min_length=1, max_length=120)
    owner_name: str = Field(min_length=1, max_length=120)
    owner_phone: str = Field(max_length=50)

@router.patch("/config/profile")
def profile(payload: ProfileUpdate, request: Request, db: Session = Depends(get_db)):
    cfg = db.query(models.RestaurantConfig).first()
    for key, value in payload.model_dump().items(): setattr(cfg, key, value.strip())
    security.audit(db, request, "PROFILE_UPDATED")
    db.commit()
    return {"success": True}

@router.post("/backups/{filename}/verify")
def verify_backup(filename: str):
    import re, sqlite3, tempfile
    from pathlib import Path
    if not re.fullmatch(r"[0-9]{8}T[0-9]{12}Z\.db", filename): raise HTTPException(422, "Invalid backup name")
    folder = backup.ROOT / restaurant_context.get()
    source = folder / filename
    if not source.is_file(): raise HTTPException(404, "Backup not found")
    with tempfile.TemporaryDirectory(prefix="restore-check-", dir=folder) as temporary:
        with closing(sqlite3.connect(source)) as original, closing(sqlite3.connect(Path(temporary) / "restored.db")) as restored:
            original.backup(restored)
            if restored.execute("PRAGMA integrity_check").fetchone()[0] != "ok" or restored.execute("PRAGMA foreign_key_check").fetchall():
                raise HTTPException(409, "Restore verification failed")
    return {"verified": True, "file": filename}
