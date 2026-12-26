"""Per-person staff accounts, hashed passwords and revocable opaque sessions."""
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta
from fastapi import HTTPException
from sqlalchemy import Column, String, DateTime, Boolean, Integer
from database import Base

ROLES = {"ADMIN", "WAITER", "KITCHEN", "DEVELOPER"}

class StaffAccount(Base):
    __tablename__ = "staff_accounts"
    username = Column(String(80), primary_key=True)
    name = Column(String(120), nullable=False)
    role = Column(String(20), nullable=False)
    password_hash = Column(String(256), nullable=False)
    active = Column(Boolean, default=True, nullable=False)

class AccessSession(Base):
    __tablename__ = "access_sessions"
    token_hash = Column(String(64), primary_key=True)
    username = Column(String(80), nullable=True)
    role = Column(String(40), nullable=False)
    expires_at = Column(DateTime, nullable=False, index=True)

class RateWindow(Base):
    __tablename__ = "rate_windows"
    key = Column(String(64), primary_key=True)
    count = Column(Integer, default=0, nullable=False)
    expires_at = Column(DateTime, nullable=False)

class AuditEvent(Base):
    __tablename__ = "audit_events"
    id = Column(Integer, primary_key=True)
    actor = Column(String(100), nullable=False)
    action = Column(String(160), nullable=False)
    detail = Column(String(300), default="", nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)

def hash_password(password):
    if not 12 <= len(password) <= 256:
        raise HTTPException(422, "Use a password between 12 and 256 characters")
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 600000).hex()
    return f"pbkdf2_sha256$600000${salt}${digest}"

def verify_password(password, encoded):
    try:
        _, rounds, salt, digest = encoded.split("$")
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), int(rounds)).hex()
        return hmac.compare_digest(actual, digest)
    except (ValueError, TypeError):
        return False

# Equal-cost verification even for an unknown user.
DUMMY_HASH = "pbkdf2_sha256$600000$" + "00" * 16 + "$" + "00" * 32

def issue_session(db, role, username=None, hours=8):
    token = secrets.token_urlsafe(32)
    db.add(AccessSession(token_hash=hashlib.sha256(token.encode()).hexdigest(), username=username,
                         role=role, expires_at=datetime.utcnow() + timedelta(hours=hours)))
    return token

REMEMBER_HOURS = 24 * 30

SIGN_IN_TRIES, SIGN_IN_WAIT = 5, 300

def limit_password_tries(db, connection, username):
    """Five tries on one account from one connection, then a five-minute wait. Returns the counter's key."""
    key = f"password:{connection}:{username}"
    rate_limit(db, key, SIGN_IN_TRIES, SIGN_IN_WAIT, "Too many wrong passwords. Please wait 5 minutes and try again.")
    return key

def clear_limit(db, key):
    db.query(RateWindow).filter_by(key=hashlib.sha256(key.encode()).hexdigest()).delete()

def authenticate(username, password, db, remember=False, connection="unknown"):
    username = username.strip().lower()
    tries = limit_password_tries(db, connection, username)
    account = db.get(StaffAccount, username)
    valid = verify_password(password, account.password_hash if account else DUMMY_HASH)
    if not account or not valid or not account.active:
        raise HTTPException(401, "Incorrect username or password")
    clear_limit(db, tries)
    # The platform owner's account always uses the short session.
    remember = remember and account.role != "DEVELOPER"
    token = issue_session(db, account.role, account.username, REMEMBER_HOURS if remember else 8)
    db.add(AuditEvent(actor=account.username, action="SIGN_IN"))
    db.query(AccessSession).filter(AccessSession.expires_at < datetime.utcnow()).delete()
    db.commit()
    return {"token": token, "role": account.role, "username": account.username, "name": account.name, "remembered": remember}

def principal(token, db):
    if not token: return None
    session = db.get(AccessSession, hashlib.sha256(token.encode()).hexdigest())
    if not session or session.expires_at <= datetime.utcnow(): return None
    if session.username:
        account = db.get(StaffAccount, session.username)
        if not account or not account.active or account.role != session.role: return None
    return {"role": session.role, "username": session.username or "guest"}

def staff_role(token, db):
    user = principal(token, db)
    return user["role"] if user else None

def guest_access(session_id, db):
    token = issue_session(db, f"GUEST:{session_id}")
    db.flush()
    return token

def audit(db, request, action, detail=""):
    db.add(AuditEvent(actor=getattr(request.state, "username", "system"), action=action, detail=detail[:300]))

def rate_limit(db, key, limit, seconds=60, message="Too many attempts. Please wait a minute."):
    """Atomic persistent counter, shared by workers using this restaurant database."""
    from sqlalchemy.exc import IntegrityError
    now = datetime.utcnow()
    digest = hashlib.sha256(key.encode()).hexdigest()
    db.query(RateWindow).filter(RateWindow.expires_at <= now).delete()
    existing = db.get(RateWindow, digest)
    if existing is None:
        try:
            db.add(RateWindow(key=digest, count=0, expires_at=now + timedelta(seconds=seconds)))
            db.commit()
        except IntegrityError: db.rollback()
    changed = db.query(RateWindow).filter(RateWindow.key == digest, RateWindow.count < limit).update(
        {RateWindow.count: RateWindow.count + 1}, synchronize_session=False)
    db.commit()
    if not changed: raise HTTPException(429, message, headers={"Retry-After": str(seconds)})

# Audit records commit together with the change they describe.
from sqlalchemy import event
from sqlalchemy.orm import Session
from database import actor_context

@event.listens_for(Session, "before_flush")
def record_business_changes(session, flush_context, instances):
    tracked = {"menu_items", "restaurant_tables", "table_sessions", "orders", "restaurant_config", "saas_tenant_clients", "receipt_records", "refund_records"}
    for action, objects in (("CREATE", list(session.new)), ("UPDATE", list(session.dirty)), ("DELETE", list(session.deleted))):
        for obj in objects:
            table = getattr(obj, "__tablename__", "")
            if table not in tracked or action == "UPDATE" and not session.is_modified(obj, include_collections=False): continue
            session.add(AuditEvent(actor=actor_context.get(), action=f"{action} {table}", detail=f"Record {getattr(obj, 'id', None) or 'new'}"))
