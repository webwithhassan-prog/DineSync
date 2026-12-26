"""Setup, measured service quality, and opt-in visit rewards."""
import hashlib
from datetime import datetime, timedelta
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Request, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from database import get_db
import models
import security

router = APIRouter()


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def config(db):
    return db.query(models.RestaurantConfig).first()


def guest_session(request, db):
    role = security.staff_role(request.headers.get("x-guest-token", ""), db)
    if not role or not role.startswith("GUEST:"):
        raise HTTPException(403, "Your table session is required")
    session = db.get(models.TableSession, int(role.split(":")[1]))
    if not session:
        raise HTTPException(403, "Your table session is required")
    return session


def setup_status(db):
    cfg = config(db)
    menu = db.query(models.MenuItem).count()
    staff = db.query(security.StaffAccount).filter(security.StaffAccount.role != "DEVELOPER", security.StaffAccount.active == True).count()
    tables = db.query(models.RestaurantTable).count()
    return {"completed": cfg.setup_completed, "profile": bool(cfg.restaurant_name.strip() and cfg.owner_name.strip()),
            "menu": menu, "tables": tables, "staff": staff}


@router.get("/setup")
def get_setup(db: Session = Depends(get_db)):
    return setup_status(db)


@router.post("/setup/complete")
def complete_setup(request: Request, db: Session = Depends(get_db)):
    status = setup_status(db)
    if not all(status[k] for k in ("profile", "menu", "tables", "staff")):
        raise HTTPException(409, "Add restaurant details, a dish, a table and a staff account first")
    config(db).setup_completed = True
    security.audit(db, request, "SETUP_COMPLETED")
    db.commit()
    return {"completed": True}


class JourneyEvent(BaseModel):
    journey_id: str = Field(pattern=r"^[A-Za-z0-9_-]{20,100}$")
    table_number: int = Field(gt=0)
    event: Literal["view", "cart"]
    consent: Literal[True]


@router.post("/public/journey")
def journey(payload: JourneyEvent, db: Session = Depends(get_db)):
    if not db.query(models.RestaurantTable).filter_by(table_number=payload.table_number).first():
        raise HTTPException(404, "Table not found")
    key = digest(payload.journey_id)
    db.query(models.GuestJourney).filter_by(key=key).update({models.GuestJourney.key: key}, synchronize_session=False)
    item = db.get(models.GuestJourney, key)
    if item and item.table_number != payload.table_number:
        raise HTTPException(409, "This visit belongs to another table")
    if not item:
        item = models.GuestJourney(key=key, table_number=payload.table_number)
        db.add(item)
    if payload.event == "cart":
        item.cart_at = datetime.utcnow()
    db.query(models.GuestJourney).filter(models.GuestJourney.viewed_at < datetime.utcnow() - timedelta(days=30)).delete()
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
    return {"accepted": True}


@router.get("/insights")
def insights(days: int = Query(7, ge=1, le=30), db: Session = Depends(get_db)):
    now = datetime.utcnow()
    since = now - timedelta(days=days)
    orders = db.query(models.Order.created_at, models.Order.approved_at, models.Order.ready_at).filter(models.Order.created_at >= since, models.Order.status != "CANCELLED").all()
    prepared = [(o.ready_at-(o.approved_at or o.created_at)).total_seconds()/60 for o in orders if o.ready_at]
    requests = db.query(models.ServiceRequest).filter(models.ServiceRequest.created_at >= since).all()
    answered = [(r.resolved_at-r.created_at).total_seconds()/60 for r in requests if r.resolved_at]
    live = db.query(models.Order.id, models.Order.table_number, models.Order.created_at, models.Order.status).join(models.TableSession).filter(models.TableSession.is_open == True, models.Order.status.in_(["NEEDS_APPROVAL", "PENDING", "COOKING"])).all()
    waiting = db.query(models.ServiceRequest).filter(models.ServiceRequest.resolved_at == None).order_by(models.ServiceRequest.created_at).all()
    journeys = db.query(models.GuestJourney).filter(models.GuestJourney.viewed_at >= since).all()
    abandoned = [j for j in journeys if j.cart_at and not j.ordered_at and j.cart_at < now-timedelta(minutes=30)]
    return {"days": days, "order_count": len(orders), "preparation_samples": len(prepared),
            "average_preparation_minutes": round(sum(prepared)/len(prepared), 1) if prepared else None,
            "service_samples": len(answered), "average_response_minutes": round(sum(answered)/len(answered), 1) if answered else None,
            "waiting_orders": [{"id": o.id, "table_number": o.table_number, "minutes": round((now-o.created_at).total_seconds()/60), "status": o.status} for o in live],
            "unanswered_requests": [{"id": r.id, "table_number": r.table_number, "kind": r.kind, "minutes": round((now-r.created_at).total_seconds()/60)} for r in waiting],
            "funnel": {"views": len(journeys), "carts": sum(bool(j.cart_at) for j in journeys), "orders": sum(bool(j.ordered_at) for j in journeys), "inactive_carts": len(abandoned)},
            "measurement_note": "Timing starts with this update. Funnel counts consenting browser visits only. Inactive carts have no recorded order after 30 minutes; this is not proof of a lost sale."}


class LoyaltyConfig(BaseModel):
    enabled: bool
    target: int = Field(ge=2, le=30)
    reward: str = Field(min_length=1, max_length=160)
    reward_ur: str = Field(default="", max_length=160)


def program(db):
    cfg = config(db)
    return {"enabled": cfg.loyalty_enabled, "target": cfg.loyalty_target,
            "reward": cfg.loyalty_reward, "reward_ur": cfg.loyalty_reward_ur}


@router.get("/loyalty/settings")
def loyalty_settings(db: Session = Depends(get_db)):
    return program(db)


@router.patch("/loyalty/settings")
def update_loyalty(payload: LoyaltyConfig, request: Request, db: Session = Depends(get_db)):
    if not payload.reward.strip():
        raise HTTPException(422, "Enter a reward")
    cfg = config(db)
    # Preserve the rules guests joined under once visits have been earned.
    # Lock so a settings change can't race the first claim.
    db.query(models.RestaurantConfig).filter_by(id=cfg.id).update({models.RestaurantConfig.id: cfg.id}, synchronize_session=False)
    db.refresh(cfg)
    if db.query(models.LoyaltyVisit).first() and (payload.target != cfg.loyalty_target or payload.reward.strip() != cfg.loyalty_reward):
        raise HTTPException(409, "Guests have earned stamps. Keep their existing target and reward; you can pause the program.")
    cfg.loyalty_enabled, cfg.loyalty_target = payload.enabled, payload.target
    cfg.loyalty_reward, cfg.loyalty_reward_ur = payload.reward.strip(), payload.reward_ur.strip()
    security.audit(db, request, "LOYALTY_SETTINGS_UPDATED")
    db.commit()
    return program(db)


class MemberCode(BaseModel):
    member_code: str = Field(pattern=r"^[A-Za-z0-9_-]{32,100}$")


class JoinLoyalty(MemberCode):
    consent: Literal[True]


def member_balance(db, member):
    earned = db.query(func.count(models.LoyaltyVisit.session_id)).join(
        models.ReceiptRecord, models.ReceiptRecord.session_id == models.LoyaltyVisit.session_id
    ).filter(models.LoyaltyVisit.member_hash == member.token_hash,
             models.ReceiptRecord.data["total_amount"].as_float() > models.ReceiptRecord.refunded_amount).scalar()
    used = db.query(func.coalesce(func.sum(models.LoyaltyRedemption.stamps), 0)).filter_by(member_hash=member.token_hash).scalar()
    cfg = program(db)
    balance = max(0, earned-used)
    return {**cfg, "stamps": balance, "earned_visits": earned, "redeemed_stamps": used,
            "rewards_ready": balance // cfg["target"], "progress": balance % cfg["target"]}


@router.post("/public/loyalty/join")
def join_loyalty(payload: JoinLoyalty, request: Request, db: Session = Depends(get_db)):
    guest_session(request, db)
    if not config(db).loyalty_enabled:
        raise HTTPException(409, "The rewards program is paused")
    key = digest(payload.member_code)
    member = db.get(models.LoyaltyMember, key)
    if not member:
        member = models.LoyaltyMember(token_hash=key)
        db.add(member)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
        member = db.get(models.LoyaltyMember, key)
    return member_balance(db, member)


@router.post("/public/loyalty/card")
@router.post("/loyalty/card")
def loyalty_card(payload: MemberCode, db: Session = Depends(get_db)):
    member = db.get(models.LoyaltyMember, digest(payload.member_code))
    if not member:
        raise HTTPException(404, "Rewards card not found. Check the saved code.")
    return member_balance(db, member)


@router.post("/public/loyalty/claim")
def claim_visit(payload: MemberCode, request: Request, db: Session = Depends(get_db)):
    session = guest_session(request, db)
    key = digest(payload.member_code)
    # A write lock serializes claims and redemptions on SQLite.
    db.query(models.LoyaltyMember).filter_by(token_hash=key).update({models.LoyaltyMember.token_hash: key}, synchronize_session=False)
    member = db.get(models.LoyaltyMember, key)
    if not member:
        raise HTTPException(404, "Rewards card not found")
    if not config(db).loyalty_enabled:
        raise HTTPException(409, "The rewards program is paused")
    receipt = db.query(models.ReceiptRecord).filter_by(session_id=session.id).first()
    if session.is_open or not receipt or receipt.data["total_amount"] <= receipt.refunded_amount:
        raise HTTPException(409, "A paid, non-refunded visit is needed to earn a stamp")
    existing = db.get(models.LoyaltyVisit, session.id)
    if existing and existing.member_hash != key:
        raise HTTPException(409, "This table visit has already earned a stamp on another card")
    if not existing:
        db.add(models.LoyaltyVisit(session_id=session.id, member_hash=key))
    db.commit()
    return member_balance(db, member)


class Redeem(MemberCode):
    request_id: str = Field(min_length=10, max_length=100)
    confirmed: Literal[True]


@router.post("/loyalty/redeem")
def redeem(payload: Redeem, request: Request, db: Session = Depends(get_db)):
    key = digest(payload.member_code)
    db.query(models.LoyaltyMember).filter_by(token_hash=key).update({models.LoyaltyMember.token_hash: key}, synchronize_session=False)
    member = db.get(models.LoyaltyMember, key)
    if not member:
        raise HTTPException(404, "Rewards card not found")
    previous = db.get(models.LoyaltyRedemption, payload.request_id)
    if previous:
        if previous.member_hash != key:
            raise HTTPException(409, "Request belongs to another card")
        return {"redeemed": True, "card": member_balance(db, member)}
    balance = member_balance(db, member)
    if not balance["enabled"] or balance["rewards_ready"] < 1:
        raise HTTPException(409, "No reward is currently available")
    db.add(models.LoyaltyRedemption(request_id=payload.request_id, member_hash=key, stamps=balance["target"], reward=balance["reward"], actor=request.state.username))
    security.audit(db, request, "LOYALTY_REWARD_FULFILLED", balance["reward"])
    db.commit()
    return {"redeemed": True, "card": member_balance(db, member)}
