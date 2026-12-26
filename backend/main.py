import os
import random
import secrets
from money import totals, money
import time
import asyncio
from datetime import datetime, date, timedelta, timezone
from typing import List, Optional, Dict, Any, Set

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Depends, HTTPException, status, Body, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import text

from database import engine, Base, get_db
import models
import schemas
import security
from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
import anyio.from_thread
from database import SessionLocal, restaurant_context, factory_context, actor_context
import tenancy
import backup
from operations import router as operations_router
from growth import router as growth_router
from migrations import apply as apply_migrations
from seed import seed_database

# Create all database tables on start
Base.metadata.create_all(bind=engine)

def ensure_sqlite_columns():
    if engine.dialect.name != "sqlite":
        return
    try:
        with engine.connect() as conn:
            existing_cols = [row[1] for row in conn.execute(text("PRAGMA table_info(restaurant_config)"))]
            col_defs = {
                "owner_name": "TEXT DEFAULT ''",
                "owner_phone": "TEXT DEFAULT ''",
                "subscription_status": "TEXT DEFAULT 'ACTIVE'",
                "monthly_fee_pkr": "INTEGER DEFAULT 9500",
                "billing_cycle_end": "TEXT DEFAULT '2026-12-08'",
                "cash_tax_rate": "REAL DEFAULT 5.0",
                "card_tax_rate": "REAL DEFAULT 16.0",
                "service_charge_rate": "REAL DEFAULT 0.0",
            }
            for col, col_type in col_defs.items():
                if col not in existing_cols:
                    conn.execute(text(f"ALTER TABLE restaurant_config ADD COLUMN {col} {col_type}"))

            # Also check saas_tenant_clients columns
            existing_client_cols = [row[1] for row in conn.execute(text("PRAGMA table_info(saas_tenant_clients)"))]
            client_col_defs = {
                "cash_tax_rate": "REAL DEFAULT 5.0",
                "card_tax_rate": "REAL DEFAULT 16.0",
                "billing_cycle_end": "TEXT DEFAULT '2026-12-08'",
            }
            for col, col_type in client_col_defs.items():
                if col not in existing_client_cols:
                    conn.execute(text(f"ALTER TABLE saas_tenant_clients ADD COLUMN {col} {col_type}"))

            # Same for restaurant_tables
            existing_table_cols = [row[1] for row in conn.execute(text("PRAGMA table_info(restaurant_tables)"))]
            table_col_defs = {
                "capacity": "INTEGER DEFAULT 4",
                "section": "TEXT DEFAULT 'Main Dining'",
                "pos_x": "INTEGER DEFAULT 50",
                "pos_y": "INTEGER DEFAULT 50",
            }
            for col, col_type in table_col_defs.items():
                if col not in existing_table_cols:
                    conn.execute(text(f"ALTER TABLE restaurant_tables ADD COLUMN {col} {col_type}"))

            # Populate default sections for seeded tables
            conn.execute(text("UPDATE restaurant_tables SET section = 'Main Dining' WHERE section IS NULL"))
            conn.execute(text("UPDATE restaurant_tables SET capacity = 4 WHERE capacity IS NULL"))
            conn.commit()
    except Exception as e:
        print("Notice: SQLite migration check:", e)

INDEX_STATEMENTS = [
    "CREATE INDEX IF NOT EXISTS idx_sessions_table_id ON table_sessions(table_id)",
    "CREATE INDEX IF NOT EXISTS idx_sessions_is_open ON table_sessions(is_open)",
    "CREATE INDEX IF NOT EXISTS idx_sessions_tbl_open ON table_sessions(table_number, is_open)",
    "CREATE INDEX IF NOT EXISTS idx_sessions_created ON table_sessions(created_at)",
    "CREATE INDEX IF NOT EXISTS idx_orders_session_id ON orders(session_id)",
    "CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status)",
    "CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at)",
    "CREATE INDEX IF NOT EXISTS idx_orders_table_num ON orders(table_number)",
    "CREATE INDEX IF NOT EXISTS idx_notifs_created ON notifications(created_at)",
    "CREATE INDEX IF NOT EXISTS idx_notifs_is_read ON notifications(is_read)",
    "CREATE INDEX IF NOT EXISTS idx_notifs_type ON notifications(type)",
    "CREATE INDEX IF NOT EXISTS idx_menu_category ON menu_items(category)",
    "CREATE INDEX IF NOT EXISTS idx_menu_station ON menu_items(station)",
    "CREATE INDEX IF NOT EXISTS idx_tables_status ON restaurant_tables(status)",
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_clients_code ON saas_tenant_clients(code)",
]


def ensure_indexes():
    # Indexes for the busiest queries.
    with engine.begin() as conn:
        for stmt in INDEX_STATEMENTS:
            conn.execute(text(stmt))


ensure_sqlite_columns()
apply_migrations(engine)
tenancy.fill_codes()
ensure_indexes()

app = FastAPI(title="DineSync API", version="3.0.0")
app.include_router(operations_router)
app.include_router(growth_router)

# Requests that may use the database at the same time. Kept below the connection pool
# (10 + 20 on PostgreSQL) so a busy evening queues requests instead of running the pool dry.
MAX_ACTIVE_REQUESTS = max(1, int(os.getenv("DINESYNC_MAX_ACTIVE_REQUESTS", "20")))
_request_gate = None


def identify_request(factory, slug, path, method, headers, client_host):
    """Who is calling, plus rate limits. Runs in a worker thread: it waits on the database."""
    token = headers.get("authorization", "").removeprefix("Bearer ")
    with factory() as auth_db:
        user = security.principal(token, auth_db)
        if method == "POST" and (path == "/auth/login" or path.endswith(("/verify-pin", "/orders", "/alert")) or path.startswith(("/public/loyalty", "/public/journey", "/loyalty/card", "/loyalty/redeem"))):
            bucket = "login" if path == "/auth/login" else "guest-access" if path.endswith("/verify-pin") else "orders" if path.endswith("/orders") else "journey" if path == "/public/journey" else "loyalty" if "loyalty" in path else "alerts"
            limit = 10 if bucket in {"login", "guest-access"} else 60
            identity = client_host or "unknown"
            if bucket == "guest-access": identity += ":" + path
            elif bucket not in {"login", "journey"}:
                guest = security.principal(headers.get("x-guest-token", ""), auth_db)
                if user and user["role"] in security.ROLES: identity = "staff:" + user["username"]
                elif guest and guest["role"].startswith("GUEST:"): identity = guest["role"]
            security.rate_limit(auth_db, f"{identity}:{bucket}", limit)
    if not user and token and slug != "main":
        with SessionLocal() as root_db:
            root_user = security.principal(token, root_db)
            if root_user and root_user["role"] == "DEVELOPER": user = root_user
    return user


@app.middleware("http")
async def enforce_permissions(request: Request, call_next):
    global _request_gate
    if _request_gate is None: _request_gate = asyncio.Semaphore(MAX_ACTIVE_REQUESTS)
    async with _request_gate:
        return await guarded_request(request, call_next)


async def guarded_request(request: Request, call_next):
    path = request.url.path
    slug = request.headers.get("x-restaurant", "main")
    if path.startswith("/developer"): slug = "main"
    context_tokens = None
    actor_token = None
    try:
        factory = tenancy.get_factory(slug)
        context_tokens = (restaurant_context.set(slug), factory_context.set(factory))
        user = await run_in_threadpool(identify_request, factory, slug, path, request.method, request.headers,
                                       request.client.host if request.client else None)
        request.state.role = user["role"] if user else None
        request.state.username = user["username"] if user else "guest"
        actor_token = actor_context.set(request.state.username)
        public = path.startswith(("/public/loyalty/", "/public/journey")) or path in {"/auth/login", "/public/state", "/public/restaurant", "/health", "/public/feedback"} or path.endswith(("/verify-pin", "/alert", "/orders"))
        if request.method != "OPTIONS" and not public:
            if not user: raise HTTPException(401, "Please sign in")
            allowed = {"ADMIN", "DEVELOPER"}
            if path in {"/auth/me", "/auth/logout", "/auth/password", "/state", "/config"} or path.endswith(("/session", "/qr-token")):
                allowed |= {"WAITER", "KITCHEN"}
            if path.startswith("/developer") or path == "/config/tier": allowed = {"DEVELOPER"}
            elif path.endswith(("/open", "/clear-alert", "/block")): allowed |= {"WAITER"}
            elif path.startswith("/orders/") and path.endswith("/status"): allowed |= {"WAITER", "KITCHEN"}
            elif path.startswith("/orders/") and path.endswith(("/approve", "/cancel")): allowed |= {"WAITER"}
            elif path.endswith(("/toggle", "/restock")): allowed |= {"KITCHEN"}
            elif path in {"/loyalty/card", "/loyalty/redeem"}: allowed |= {"WAITER"}
            elif path == "/loyalty/settings" and request.method == "GET": allowed |= {"WAITER"}
            elif path.startswith("/notifications"): allowed |= {"WAITER", "KITCHEN"}
            if request.state.role not in allowed: raise HTTPException(403, "Your role cannot perform this action")
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Cache-Control"] = "no-store"
        return response
    except HTTPException as exc:
        return JSONResponse({"detail": exc.detail}, status_code=exc.status_code, headers=exc.headers)
    finally:
        if actor_token is not None: actor_context.reset(actor_token)
        if context_tokens:
            restaurant_context.reset(context_tokens[0])
            factory_context.reset(context_tokens[1])

@app.post("/auth/login")
def login(payload: schemas.LoginRequest, request: Request):
    """Sign in to the restaurant whose code was typed. Usernames only have to be unique inside one restaurant."""
    typed = payload.restaurant.strip()
    slug = tenancy.slug_for_code(typed) if typed else restaurant_context.get()
    with tenancy.get_factory(slug)() as db:
        try: account = security.authenticate(payload.username, payload.password, db, payload.remember,
                                             request.client.host if request.client else "unknown")
        except HTTPException as exc:
            if exc.status_code == 401 and slug == "main":
                raise HTTPException(401, "Incorrect username or password. If your restaurant has a code, enter it too.")
            raise
    return {**account, "restaurant": slug, "restaurant_code": tenancy.code_for_slug(slug)}

@app.post("/auth/logout")
def logout(request: Request, db: Session = Depends(get_db)):
    import hashlib
    token = request.headers.get("authorization", "").removeprefix("Bearer ")
    factory = SessionLocal if request.state.role == "DEVELOPER" else (factory_context.get() or SessionLocal)
    with factory() as auth_db:
        session = auth_db.get(security.AccessSession, hashlib.sha256(token.encode()).hexdigest())
        if session: auth_db.delete(session)
        auth_db.commit()
    return {"success": True}

@app.get("/health")
def health():
    return {"status": "ok"}

@app.get("/public/restaurant")
def public_restaurant(db: Session = Depends(get_db)):
    """Name and sign-in code of the restaurant a link points at, for the sign-in page."""
    return {"name": get_restaurant_config(db).restaurant_name, "code": tenancy.code_for_slug(restaurant_context.get())}

@app.get("/public/state")
def public_state(table_number: int, request: Request, db: Session = Depends(get_db)):
    table = get_table_or_404(table_number, db)
    cfg = get_restaurant_config(db)
    active = get_active_session(table.id, db)
    guest_role = security.staff_role(request.headers.get("x-guest-token", ""), db)
    guest_id = int(guest_role.split(":")[1]) if guest_role and guest_role.startswith("GUEST:") else None
    authorized_session = db.get(models.TableSession, guest_id) if guest_id else None
    if authorized_session and authorized_session.table_id != table.id: authorized_session = None
    session = authorized_session if authorized_session and authorized_session.is_open else None
    receipt = db.query(models.ReceiptRecord).filter_by(session_id=authorized_session.id).first() if authorized_session and not authorized_session.is_open else None
    orders = db.query(models.Order).filter(models.Order.session_id == session.id).all() if session else []
    return {"tables": [{"id": table.id, "table_number": table_number, "status": table.status,
                        "guest_orders_blocked": bool(table.guest_orders_blocked)}],
            "menu_items": db.query(models.MenuItem).all(), "active_sessions": [session] if session else [],
            "active_orders": orders, "notifications": [], "daily_stats": {},
            "receipt": receipt.data if receipt else None,
            "loyalty": {"enabled": cfg.loyalty_enabled, "target": cfg.loyalty_target, "reward": cfg.loyalty_reward, "reward_ur": cfg.loyalty_reward_ur}, "guest_verified": bool(session),
            "feedback_submitted": bool(authorized_session and db.query(models.GuestFeedback).filter_by(session_id=authorized_session.id).first()),
            "config": {"restaurant_name": cfg.restaurant_name, "subscription_tier": cfg.subscription_tier,
                       "cash_tax_rate": cfg.cash_tax_rate, "card_tax_rate": cfg.card_tax_rate,
                       "service_charge_rate": cfg.service_charge_rate, "subscription_status": cfg.subscription_status,
                       "require_table_code": bool(cfg.require_table_code), "simple_mode": bool(cfg.simple_mode),
                       "guest_can_open_table": bool(cfg.guest_can_open_table),
                       "guest_max_per_dish": cfg.guest_max_per_dish, "guest_max_items": cfg.guest_max_items,
                       "menu_design": menu_design(db)}}

# Live updates (WebSockets)
class ConnectionManager:
    def __init__(self):
        # Set provides O(1) registration and prevents duplicate sockets
        self.active_connections: Set[WebSocket] = set()

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.add(websocket)

    def disconnect(self, websocket: WebSocket):
        self.active_connections.discard(websocket)

    async def broadcast(self, message: dict):
        if not self.active_connections:
            return

        async def _send(conn: WebSocket):
            try:
                if getattr(conn.state, "restaurant", "main") != restaurant_context.get(): return None
                await asyncio.wait_for(conn.send_json({"event": "STATE_UPDATED"}), timeout=5)
                return None
            except Exception:
                return conn

        # Send to all screens at once so one slow phone doesn't hold up the rest.
        results = await asyncio.gather(
            *[_send(conn) for conn in list(self.active_connections)],
            return_exceptions=True
        )
        for dead in results:
            if isinstance(dead, WebSocket):
                self.active_connections.discard(dead)


manager = ConnectionManager()


# Startup
@app.on_event("startup")
def startup_event():
    with SessionLocal() as db:
        seed_database(db)
    backup.start()


@app.on_event("shutdown")
def shutdown_event():
    backup.stop()

# Helpers
def get_table_or_404(table_number: int, db: Session) -> models.RestaurantTable:
    table = db.query(models.RestaurantTable).filter(models.RestaurantTable.table_number == table_number).first()
    if not table:
        raise HTTPException(status_code=404, detail=f"Table {table_number} not found.")
    return table


def run_async(fn, *args, **kwargs):
    """From an endpoint running in a worker thread, run a coroutine (live updates) on the event loop.
    Endpoints that lock a table run in threads so a lock wait never stalls the whole server."""
    slug, factory, actor = restaurant_context.get(), factory_context.get(), actor_context.get()
    async def runner():
        tokens = (restaurant_context.set(slug), factory_context.set(factory), actor_context.set(actor))
        try: return await fn(*args, **kwargs)
        finally:
            actor_context.reset(tokens[2]); factory_context.reset(tokens[1]); restaurant_context.reset(tokens[0])
    return anyio.from_thread.run(runner)

def lock_table(table_number, db):
    found = db.query(models.RestaurantTable).filter_by(table_number=table_number).update(
        {models.RestaurantTable.pos_x: models.RestaurantTable.pos_x}, synchronize_session=False)
    if not found: raise HTTPException(404, "Table not found")
    db.expire_all()
    return get_table_or_404(table_number, db)

def refresh_bill(session, db):
    """A visit's running total: every order except cancelled ones."""
    db.flush()
    orders = db.query(models.Order).filter(models.Order.session_id == session.id, models.Order.status != "CANCELLED").all()
    session.subtotal = session.total_amount = round(sum(o.round_total for o in orders), 2)

def get_active_session(table_id: int, db: Session) -> Optional[models.TableSession]:
    return (
        db.query(models.TableSession)
        .filter(models.TableSession.table_id == table_id, models.TableSession.is_open == True)
        .first()
    )


async def record_notification(
    db: Session,
    type: str,
    title: str,
    message: str,
    table_number: Optional[int] = None
) -> Optional[models.Notification]:
    try:
        notif = models.Notification(
            type=type,
            title=title,
            message=message,
            table_number=table_number,
            is_read=False,
            created_at=datetime.utcnow()
        )
        db.add(notif)
        db.commit()
        db.refresh(notif)

        await manager.broadcast({
            "event": "NEW_NOTIFICATION",
            "notification": {
                "id": notif.id,
                "type": notif.type,
                "title": notif.title,
                "message": notif.message,
                "table_number": notif.table_number,
                "is_read": notif.is_read,
                "created_at": notif.created_at.isoformat(),
            }
        })

        # Keep only the latest 1,000 notifications.
        if random.random() < 0.05:
            count = db.query(models.Notification).count()
            if count > 1000:
                old_records = (
                    db.query(models.Notification.id)
                    .order_by(models.Notification.created_at.desc())
                    .offset(1000)
                    .all()
                )
                if old_records:
                    old_ids = [r[0] for r in old_records]
                    db.query(models.Notification).filter(models.Notification.id.in_(old_ids)).delete(synchronize_session=False)
                    db.commit()

        return notif
    except Exception as e:
        print("Notice: Notification record error:", e)
        return None


def get_restaurant_config(db: Session) -> models.RestaurantConfig:
    cfg = db.query(models.RestaurantConfig).first()
    if not cfg:
        cfg = models.RestaurantConfig(
            restaurant_name="My Restaurant",
            owner_name="",
            owner_phone="",
            subscription_tier="ENTERPRISE",
            subscription_status="ACTIVE",
            monthly_fee_pkr=9500,
            billing_cycle_end="2026-12-08",
            cash_tax_rate=5.0,
            card_tax_rate=16.0,
            service_charge_rate=0.0,
        )
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return cfg


def compute_daily_stats(db: Session) -> schemas.DailyStatsOut:
    # Reporting day is Pakistan time; timestamps are persisted in UTC.
    local = datetime.now(timezone(timedelta(hours=5)))
    today_start = local.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc).replace(tzinfo=None)
    orders_today = db.query(models.Order).filter(models.Order.created_at >= today_start, models.Order.status != "CANCELLED").all()
    settled = db.query(models.TableSession).filter(models.TableSession.closed_at >= today_start, models.TableSession.is_open == False).all()
    refunds = db.query(models.RefundRecord).filter(models.RefundRecord.created_at >= today_start).all()
    dish_counts = {}
    for order in orders_today:
        for item in order.items:
            dish = dish_counts.setdefault(item["name"], {"name": item["name"], "qty": 0, "revenue": 0})
            dish["qty"] += item["qty"]
            dish["revenue"] = money(dish["revenue"] + item["price"] * item["qty"])
    return schemas.DailyStatsOut(today_revenue=money(sum(x.total_amount for x in settled) - sum(x.amount for x in refunds)),
        total_orders=len(orders_today), active_tables=db.query(models.TableSession).filter_by(is_open=True).count(),
        top_selling_dishes=sorted(dish_counts.values(), key=lambda x: x["qty"], reverse=True)[:3])


# WebSocket endpoint
@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    slug = websocket.query_params.get("restaurant", "main")
    try: tenancy.get_factory(slug)
    except HTTPException:
        await websocket.close(code=1008)
        return
    websocket.state.restaurant = slug
    await manager.connect(websocket)
    try:
        while True:
            # Keep connection alive & handle incoming pings
            data = await websocket.receive_text()
            # If client sends a ping or message, respond
            await websocket.send_json({"event": "PONG", "payload": data})
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)


# REST endpoints

@app.get("/state")
def get_full_state(db: Session = Depends(get_db)):
    """Everything the screens need, in one request."""
    tables_db = db.query(models.RestaurantTable).order_by(models.RestaurantTable.table_number).all()
    menu_items_db = db.query(models.MenuItem).order_by(models.MenuItem.category, models.MenuItem.name).all()
    active_sessions_db = db.query(models.TableSession).filter(models.TableSession.is_open == True).all()
    
    # Active orders (all orders belonging to open sessions)
    open_session_ids = [s.id for s in active_sessions_db]
    active_orders_db = (
        db.query(models.Order)
        .filter(models.Order.session_id.in_(open_session_ids))
        .order_by(models.Order.created_at.desc())
        .all()
        if open_session_ids
        else []
    )

    # Attach active sessions to tables
    tables_out = []
    for t in tables_db:
        t_dict = {
            "id": t.id,
            "table_number": t.table_number,
            "status": t.status,
            "active_pin": t.active_pin,
            "active_alert": t.active_alert,
            "capacity": getattr(t, "capacity", 4) or 4,
            "section": getattr(t, "section", "Main Dining") or "Main Dining",
            "pos_x": getattr(t, "pos_x", 50) or 50,
            "pos_y": getattr(t, "pos_y", 50) or 50,
            "guest_orders_blocked": bool(t.guest_orders_blocked),
            "active_session": None,
        }
        active_sess = next((s for s in active_sessions_db if s.table_id == t.id), None)
        if active_sess:
            sess_orders = [o for o in active_orders_db if o.session_id == active_sess.id]
            t_dict["active_session"] = {
                "id": active_sess.id,
                "table_id": active_sess.table_id,
                "table_number": active_sess.table_number,
                "is_open": active_sess.is_open,
                "payment_method": active_sess.payment_method,
                "subtotal": active_sess.subtotal,
                "tax_amount": active_sess.tax_amount,
                "total_amount": active_sess.total_amount,
                "created_at": active_sess.created_at,
                "closed_at": active_sess.closed_at,
                "orders": sess_orders,
            }
        tables_out.append(t_dict)

    daily_stats = compute_daily_stats(db)
    restaurant_config = get_restaurant_config(db)
    recent_notifications = (
        db.query(models.Notification)
        .order_by(models.Notification.created_at.desc())
        .limit(40)
        .all()
    )

    return {
        "tables": tables_out,
        "active_sessions": active_sessions_db,
        "active_orders": active_orders_db,
        "menu_items": menu_items_db,
        "daily_stats": daily_stats,
        "config": restaurant_config,
        "notifications": recent_notifications,
    }


@app.get("/config", response_model=schemas.RestaurantConfigOut)
def get_config(db: Session = Depends(get_db)):
    """Restaurant settings and plan."""
    return get_restaurant_config(db)


@app.patch("/config/tier", response_model=schemas.RestaurantConfigOut)
async def update_subscription_tier(req: schemas.UpdateTierRequest, db: Session = Depends(get_db)):
    """Change the plan (LITE, PRO, ENTERPRISE)."""
    valid_tiers = ["LITE", "PRO", "ENTERPRISE"]
    target_tier = req.tier.upper().strip()
    if target_tier not in valid_tiers:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid tier: '{req.tier}'. Must be one of {valid_tiers}.",
        )

    cfg = get_restaurant_config(db)
    cfg.subscription_tier = target_tier
    db.commit()
    db.refresh(cfg)

    await manager.broadcast({
        "event": "STATE_UPDATED",
        "type": "TIER_UPDATED",
        "tier": target_tier,
        "config": {
            "id": cfg.id,
            "restaurant_name": cfg.restaurant_name,
            "owner_name": cfg.owner_name,
            "owner_phone": cfg.owner_phone,
            "subscription_tier": cfg.subscription_tier,
            "subscription_status": cfg.subscription_status,
            "monthly_fee_pkr": cfg.monthly_fee_pkr,
            "billing_cycle_end": cfg.billing_cycle_end,
        },
    })

    return cfg


# Developer portal (all restaurants)
@app.get("/developer/overview", response_model=schemas.DeveloperOverviewOut)
def get_developer_overview(db: Session = Depends(get_db)):
    """Overview for the developer portal."""
    cfg = get_restaurant_config(db)
    # Restaurants are onboarded explicitly.
    clients = db.query(models.SaaSTenantClient).order_by(models.SaaSTenantClient.id.asc()).all()

    # Calculate MRR
    tier_fee_map = {"LITE": 2500, "PRO": 5500, "ENTERPRISE": 9500}
    mrr = 0
    if cfg.subscription_status in ["ACTIVE", "TRIAL"]:
        mrr += cfg.monthly_fee_pkr or tier_fee_map.get(cfg.subscription_tier, 9500)

    for c in clients:
        if c.status in ["ACTIVE", "TRIAL"]:
            mrr += c.monthly_fee_pkr

    active_count = 0
    if cfg.subscription_status in ["ACTIVE", "TRIAL"]:
        active_count += 1
    for c in clients:
        if c.status in ["ACTIVE", "TRIAL"]:
            active_count += 1

    pending_renewals = 0
    if cfg.subscription_status in ["TRIAL", "PAST_DUE"]:
        pending_renewals += 1
    for c in clients:
        if c.status in ["TRIAL", "PAST_DUE"]:
            pending_renewals += 1

    return {
        "mrr_pkr": mrr,
        "active_licenses_count": active_count,
        "platform_health_pct": None,
        "pending_renewals_count": pending_renewals,
        "live_tenant": cfg,
        "clients": clients,
    }


@app.patch("/config/tax", response_model=schemas.RestaurantConfigOut)
async def update_tax_config(req: schemas.TaxConfigUpdate, db: Session = Depends(get_db)):
    """Update tax rates and the service charge."""
    cfg = get_restaurant_config(db)
    cfg.cash_tax_rate = max(0.0, float(req.cash_tax_rate))
    cfg.card_tax_rate = max(0.0, float(req.card_tax_rate))
    if req.service_charge_rate is not None:
        cfg.service_charge_rate = max(0.0, float(req.service_charge_rate))
    if req.require_table_code is not None:
        cfg.require_table_code = bool(req.require_table_code)
    db.commit()
    db.refresh(cfg)

    await manager.broadcast({
        "event": "STATE_UPDATED",
        "type": "TAX_CONFIG_UPDATED",
        "config": {
            "id": cfg.id,
            "restaurant_name": cfg.restaurant_name,
            "owner_name": cfg.owner_name,
            "owner_phone": cfg.owner_phone,
            "subscription_tier": cfg.subscription_tier,
            "subscription_status": cfg.subscription_status,
            "monthly_fee_pkr": cfg.monthly_fee_pkr,
            "billing_cycle_end": cfg.billing_cycle_end,
            "cash_tax_rate": cfg.cash_tax_rate,
            "card_tax_rate": cfg.card_tax_rate,
            "service_charge_rate": cfg.service_charge_rate,
            "require_table_code": cfg.require_table_code,
        },
    })
    return cfg


@app.patch("/config/preferences", response_model=schemas.RestaurantConfigOut)
async def update_preferences(req: schemas.PreferencesUpdate, db: Session = Depends(get_db)):
    """Restaurant switches and guest order limits. Admin only."""
    cfg = get_restaurant_config(db)
    for field, value in req.model_dump(exclude_none=True).items():
        setattr(cfg, field, value)
    db.commit()
    db.refresh(cfg)
    await manager.broadcast({"event": "STATE_UPDATED", "type": "PREFERENCES_UPDATED"})
    return cfg


@app.patch("/developer/subscription", response_model=schemas.RestaurantConfigOut)
async def update_developer_subscription(req: schemas.UpdateSubscriptionRequest, db: Session = Depends(get_db)):
    """Update a restaurant's plan, status or details."""
    cfg = get_restaurant_config(db)
    tier_fee_map = {"LITE": 2500, "PRO": 5500, "ENTERPRISE": 9500}

    if req.tier:
        target_tier = req.tier.upper().strip()
        if target_tier in tier_fee_map:
            cfg.subscription_tier = target_tier
            if req.monthly_fee_pkr is None:
                cfg.monthly_fee_pkr = tier_fee_map[target_tier]

    if req.status:
        target_status = req.status.upper().strip()
        if target_status in ["ACTIVE", "TRIAL", "PAST_DUE", "SUSPENDED"]:
            cfg.subscription_status = target_status
            if target_status == "ACTIVE":
                cfg.billing_cycle_end = (date.today() + timedelta(days=30)).isoformat()

    if req.restaurant_name is not None:
        cfg.restaurant_name = req.restaurant_name.strip()
    if req.owner_name is not None:
        cfg.owner_name = req.owner_name.strip()
    if req.owner_phone is not None:
        cfg.owner_phone = req.owner_phone.strip()
    if req.monthly_fee_pkr is not None:
        cfg.monthly_fee_pkr = int(req.monthly_fee_pkr)
    if req.billing_cycle_end is not None:
        cfg.billing_cycle_end = req.billing_cycle_end.strip()
    if req.cash_tax_rate is not None:
        cfg.cash_tax_rate = max(0.0, float(req.cash_tax_rate))
    if req.card_tax_rate is not None:
        cfg.card_tax_rate = max(0.0, float(req.card_tax_rate))
    if req.service_charge_rate is not None:
        cfg.service_charge_rate = max(0.0, float(req.service_charge_rate))

    db.commit()
    db.refresh(cfg)

    await manager.broadcast({
        "event": "STATE_UPDATED",
        "type": "SUBSCRIPTION_CHANGED",
        "tier": cfg.subscription_tier,
        "status": cfg.subscription_status,
        "monthly_fee_pkr": cfg.monthly_fee_pkr,
        "config": {
            "id": cfg.id,
            "restaurant_name": cfg.restaurant_name,
            "owner_name": cfg.owner_name,
            "owner_phone": cfg.owner_phone,
            "subscription_tier": cfg.subscription_tier,
            "subscription_status": cfg.subscription_status,
            "monthly_fee_pkr": cfg.monthly_fee_pkr,
            "billing_cycle_end": cfg.billing_cycle_end,
            "cash_tax_rate": cfg.cash_tax_rate,
            "card_tax_rate": cfg.card_tax_rate,
            "service_charge_rate": cfg.service_charge_rate,
        },
    })
    return cfg


@app.post("/developer/clients", response_model=schemas.SaaSTenantClientOut)
async def onboard_developer_client(req: schemas.OnboardClientRequest, db: Session = Depends(get_db)):
    """Add a new restaurant."""
    tier_fee_map = {"LITE": 2500, "PRO": 5500, "ENTERPRISE": 9500}
    target_tier = req.tier
    if not req.name.strip(): raise HTTPException(422, "Restaurant name is required")
    fee = req.monthly_fee_pkr if req.monthly_fee_pkr is not None else tier_fee_map.get(target_tier, 5500)

    client = models.SaaSTenantClient(
        name=req.name.strip(),
        branch=req.branch.strip(),
        owner_name=req.owner_name.strip(),
        owner_phone=req.owner_phone.strip(),
        tier=target_tier,
        status="ACTIVE",
        monthly_fee_pkr=fee,
        payment_method=req.payment_method.strip(),
        onboarded_date=date.today().isoformat(),
        cash_tax_rate=0, card_tax_rate=0, billing_cycle_end="",
    )
    db.add(client)
    db.flush()
    client.code = tenancy.new_code(db, client)
    db.commit()
    db.refresh(client)

    tenancy.get_factory(f"restaurant-{client.id}")

    await manager.broadcast({
        "event": "STATE_UPDATED",
        "type": "DEVELOPER_CLIENT_ONBOARDED",
        "client_name": client.name,
    })
    return client


@app.put("/developer/clients/{client_id}", response_model=schemas.SaaSTenantClientOut)
async def edit_developer_client(client_id: int, req: schemas.UpdateClientRequest, db: Session = Depends(get_db)):
    """Update all of a restaurant's details."""
    client = db.query(models.SaaSTenantClient).filter(models.SaaSTenantClient.id == client_id).first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")

    tier_fee_map = {"LITE": 2500, "PRO": 5500, "ENTERPRISE": 9500}
    if req.name is not None:
        if not req.name.strip(): raise HTTPException(422, "Restaurant name is required")
        client.name = req.name.strip()
    if req.branch is not None:
        client.branch = req.branch.strip()
    if req.owner_name is not None:
        client.owner_name = req.owner_name.strip()
    if req.owner_phone is not None:
        client.owner_phone = req.owner_phone.strip()
    if req.tier is not None:
        client.tier = req.tier
        if req.monthly_fee_pkr is None:
            client.monthly_fee_pkr = tier_fee_map[req.tier]
    if req.status is not None:
        client.status = req.status
    if req.monthly_fee_pkr is not None:
        client.monthly_fee_pkr = int(req.monthly_fee_pkr)
    if req.payment_method is not None:
        client.payment_method = req.payment_method.strip()
    if req.cash_tax_rate is not None:
        client.cash_tax_rate = max(0.0, float(req.cash_tax_rate))
    if req.card_tax_rate is not None:
        client.card_tax_rate = max(0.0, float(req.card_tax_rate))
    if req.billing_cycle_end is not None:
        client.billing_cycle_end = req.billing_cycle_end.strip()
    if req.code is not None:
        client.code = tenancy.clean_code(req.code)

    from sqlalchemy.exc import IntegrityError
    try: db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Another restaurant already uses this code")
    db.refresh(client)

    tenancy.sync_client(client, req.model_fields_set | ({"monthly_fee_pkr"} if req.tier else set()) | ({"billing_cycle_end"} if req.status == "ACTIVE" else set()))

    await manager.broadcast({
        "event": "STATE_UPDATED",
        "type": "DEVELOPER_CLIENT_UPDATED",
        "client_id": client.id,
    })
    return client


@app.post("/developer/switch-active-tenant/{client_id}")
async def switch_active_tenant(client_id: int, db: Session = Depends(get_db)):
    client = db.get(models.SaaSTenantClient, client_id)
    if not client: raise HTTPException(404, "Restaurant not found")
    slug = f"restaurant-{client.id}"
    tenancy.get_factory(slug)
    return {"restaurant": slug, "name": client.name, "path": f"/admin?restaurant={slug}"}

@app.delete("/developer/clients/{client_id}")
async def delete_developer_client(client_id: int, db: Session = Depends(get_db)):
    """Remove a restaurant."""
    client = db.query(models.SaaSTenantClient).filter(models.SaaSTenantClient.id == client_id).first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")

    client_name = client.name
    client.status = "SUSPENDED"
    db.commit()

    tenancy.sync_client(client, {"status"})

    await manager.broadcast({
        "event": "STATE_UPDATED",
        "type": "DEVELOPER_CLIENT_DELETED",
        "client_name": client_name,
    })
    return {"message": f"Client '{client_name}' archived (data retained)", "id": client_id}


@app.patch("/developer/clients/{client_id}")
async def update_developer_client(client_id: int, payload: Dict[str, Any] = Body(...), db: Session = Depends(get_db)):
    """Change a restaurant's status or plan."""
    client = db.query(models.SaaSTenantClient).filter(models.SaaSTenantClient.id == client_id).first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found")

    tier_fee_map = {"LITE": 2500, "PRO": 5500, "ENTERPRISE": 9500}
    # Only these two fields can change here.
    if set(payload) - {"status", "tier"} or not payload: raise HTTPException(422, "Send a restaurant status or plan")
    if "status" in payload and payload["status"] not in {"ACTIVE", "TRIAL", "PAST_DUE", "SUSPENDED"}: raise HTTPException(422, "Invalid restaurant status")
    if "tier" in payload and payload["tier"] not in tier_fee_map: raise HTTPException(422, "Invalid restaurant plan")
    if "status" in payload:
        client.status = payload["status"].upper().strip()
    if "tier" in payload:
        target_tier = payload["tier"].upper().strip()
        if target_tier in tier_fee_map:
            client.tier = target_tier
            client.monthly_fee_pkr = tier_fee_map[target_tier]

    db.commit()
    db.refresh(client)

    tenancy.sync_client(client, set(payload) | ({"monthly_fee_pkr"} if "tier" in payload else set()))

    await manager.broadcast({
        "event": "STATE_UPDATED",
        "type": "DEVELOPER_CLIENT_UPDATED",
    })
    return client


# Tables (admin)

@app.post("/tables", response_model=schemas.RestaurantTableOut)
async def add_restaurant_table(req: schemas.TableCreate, db: Session = Depends(get_db)):
    """Add a table (its code is generated)."""
    if req.table_number is not None:
        table_num = int(req.table_number)
        existing = db.query(models.RestaurantTable).filter(models.RestaurantTable.table_number == table_num).first()
        if existing:
            raise HTTPException(status_code=400, detail=f"Table {table_num} already exists.")
    else:
        max_table = db.query(models.RestaurantTable).order_by(models.RestaurantTable.table_number.desc()).first()
        table_num = (max_table.table_number + 1) if max_table else 1

    new_pin = f"{secrets.randbelow(9000) + 1000}"
    new_table = models.RestaurantTable(
        table_number=table_num,
        status="FREE",
        active_pin=new_pin,
        capacity=req.capacity or 4,
        section=req.section or "Main Dining",
        pos_x=req.pos_x or 50,
        pos_y=req.pos_y or 50,
        active_alert=None,
    )
    db.add(new_table)
    db.commit()
    db.refresh(new_table)

    await record_notification(
        db,
        type="SYSTEM",
        title=f"Table {table_num} Created",
        message=f"Added Table {table_num} ({new_table.capacity} seats, {new_table.section}) to the floor plan.",
        table_number=table_num,
    )

    await manager.broadcast({
        "event": "STATE_UPDATED",
        "type": "TABLE_ADDED",
        "table_number": table_num,
    })

    return new_table


@app.put("/tables/{table_number}", response_model=schemas.RestaurantTableOut)
async def update_restaurant_table(table_number: int, req: schemas.TableUpdate, db: Session = Depends(get_db)):
    """Update a table's seats, section, code or position."""
    table = get_table_or_404(table_number, db)

    if req.capacity is not None:
        table.capacity = int(req.capacity)
    if req.section is not None:
        table.section = req.section.strip()
    if req.active_pin is not None:
        table.active_pin = req.active_pin.strip()
    if req.status is not None:
        table.status = req.status
    if req.pos_x is not None:
        table.pos_x = int(req.pos_x)
    if req.pos_y is not None:
        table.pos_y = int(req.pos_y)

    db.commit()
    db.refresh(table)

    await manager.broadcast({
        "event": "STATE_UPDATED",
        "type": "TABLE_UPDATED",
        "table_number": table_number,
    })

    return table


@app.delete("/tables/{table_number}")
async def delete_restaurant_table(table_number: int, db: Session = Depends(get_db)):
    """Delete a table (not while it has a visit)."""
    table = get_table_or_404(table_number, db)

    if db.query(models.TableSession).filter_by(table_id=table.id).first():
        raise HTTPException(409, "This table has dining history and must be retained")
    db.query(models.GuestTableKey).filter_by(table_id=table.id).delete()
    # Prevent deleting if active session is running
    active_sess = get_active_session(table.id, db)
    if active_sess:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot delete Table {table_number} because it has an active dining session. Please checkout the table first.",
        )

    db.delete(table)
    db.commit()

    await record_notification(
        db,
        type="SYSTEM",
        title=f"Table {table_number} Removed",
        message=f"Table {table_number} was deleted from the restaurant floor.",
        table_number=table_number,
    )

    await manager.broadcast({
        "event": "STATE_UPDATED",
        "type": "TABLE_DELETED",
        "table_number": table_number,
    })

    return {"message": f"Table {table_number} successfully deleted.", "table_number": table_number}


# Notifications

@app.get("/notifications", response_model=List[schemas.NotificationOut])
def get_notifications(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db)
):
    """Recent notifications, newest first."""
    return (
        db.query(models.Notification)
        .order_by(models.Notification.created_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )


@app.patch("/notifications/{notification_id}/read")
async def mark_notification_read(notification_id: int, db: Session = Depends(get_db)):
    """Mark a notification as read."""
    notif = db.query(models.Notification).filter(models.Notification.id == notification_id).first()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    notif.is_read = True
    db.commit()
    db.refresh(notif)
    return notif


@app.post("/notifications/read-all")
async def mark_all_notifications_read(db: Session = Depends(get_db)):
    """Mark all unread notifications as read."""
    db.query(models.Notification).filter(models.Notification.is_read == False).update({"is_read": True})
    db.commit()
    await manager.broadcast({"event": "NOTIFICATIONS_CLEARED"})
    return {"message": "All notifications marked as read."}


@app.delete("/notifications")
async def clear_notification_history(db: Session = Depends(get_db)):
    """Delete all notifications."""
    db.query(models.Notification).delete()
    db.commit()
    await manager.broadcast({"event": "NOTIFICATIONS_CLEARED"})
    return {"message": "Notification history cleared."}


@app.get("/tables/{table_number}/session")
def get_table_session(table_number: int, db: Session = Depends(get_db)):
    """A table with its open visit and orders."""
    table = get_table_or_404(table_number, db)
    session = get_active_session(table.id, db)
    orders = []
    if session:
        orders = (
            db.query(models.Order)
            .filter(models.Order.session_id == session.id)
            .order_by(models.Order.created_at.asc())
            .all()
        )
    return {
        "table": {
            "id": table.id,
            "table_number": table.table_number,
            "status": table.status,
            "active_pin": table.active_pin,
            "active_alert": table.active_alert,
        },
        "session": session,
        "orders": orders,
    }


@app.post("/tables/{table_number}/open")
def open_table_session(table_number: int, db: Session = Depends(get_db)):
    """Start a visit and give the table a new 4-digit code."""
    table = lock_table(table_number, db)

    # Check if table already has an active session
    existing_session = get_active_session(table.id, db)
    if existing_session:
        return {
            "message": f"Table {table_number} already has an active session.",
            "session": existing_session,
            "active_pin": table.active_pin,
        }

    # Random 4-digit table code (1000-9999); guesses are rate limited
    new_pin = f"{secrets.randbelow(9000) + 1000}"
    table.active_pin = new_pin
    table.status = "OCCUPIED"
    table.active_alert = None

    new_session = models.TableSession(
        table_id=table.id,
        table_number=table.table_number,
        is_open=True,
        subtotal=0.0,
        tax_amount=0.0,
        total_amount=0.0,
        created_at=datetime.utcnow(),
    )
    db.add(new_session)
    db.commit()
    db.refresh(new_session)
    db.refresh(table)

    run_async(manager.broadcast, {
        "event": "STATE_UPDATED",
        "type": "TABLE_OPENED",
        "table_number": table_number,
        "pin": new_pin,
    })

    return {
        "message": f"Table {table_number} opened successfully.",
        "session": new_session,
        "active_pin": new_pin,
    }


@app.get("/tables/{table_number}/qr-token")
def table_qr_token(table_number: int, db: Session = Depends(get_db)):
    table = get_table_or_404(table_number, db)
    key = db.get(models.GuestTableKey, table.id)
    if key is None:
        key = models.GuestTableKey(table_id=table.id, token=secrets.token_urlsafe(32))
        db.add(key)
        db.commit()
        db.refresh(key)
    return {"qr_token": key.token}

@app.post("/tables/{table_number}/qr-token/replace")
def replace_table_qr_token(table_number: int, request: Request, db: Session = Depends(get_db)):
    """Give a table a new QR link. Cards printed before this stop working, for example after a card was lost or copied."""
    table = get_table_or_404(table_number, db)
    key = db.get(models.GuestTableKey, table.id)
    token = secrets.token_urlsafe(32)
    if key is None: db.add(models.GuestTableKey(table_id=table.id, token=token))
    else: key.token = token
    security.audit(db, request, "QR_REPLACED", f"Table {table_number}")
    db.commit()
    return {"qr_token": token}

def get_print_settings(db: Session) -> models.PrintSettings:
    row = db.query(models.PrintSettings).first()
    if row is None:
        row = models.PrintSettings()
        db.add(row); db.commit(); db.refresh(row)
    return row

@app.get("/print-settings", response_model=schemas.PrintSettingsOut)
def read_print_settings(db: Session = Depends(get_db)):
    return get_print_settings(db)

@app.put("/print-settings", response_model=schemas.PrintSettingsOut)
def save_print_settings(payload: schemas.PrintSettingsIn, request: Request, db: Session = Depends(get_db)):
    row = get_print_settings(db)
    for field, value in payload.model_dump().items(): setattr(row, field, value)
    security.audit(db, request, "PRINT_SETTINGS_SAVED", "Table QR card settings")
    db.commit(); db.refresh(row)
    return row

def menu_design(db: Session) -> dict:
    row = db.query(models.MenuDesign).first()
    # Settings saved by an older version keep working: unknown or broken values fall back to defaults.
    try: return schemas.MenuDesignIn(**(row.options if row else {})).model_dump()
    except ValueError: return schemas.MenuDesignIn().model_dump()

@app.get("/menu-design", response_model=schemas.MenuDesignIn)
def read_menu_design(db: Session = Depends(get_db)):
    return menu_design(db)

@app.put("/menu-design", response_model=schemas.MenuDesignIn)
async def save_menu_design(payload: schemas.MenuDesignIn, request: Request, db: Session = Depends(get_db)):
    row = db.query(models.MenuDesign).first()
    if row is None:
        row = models.MenuDesign(); db.add(row)
    row.options = payload.model_dump(mode="json")
    security.audit(db, request, "MENU_DESIGN_SAVED", f"Guest menu: {payload.theme} theme, {payload.layout} layout")
    db.commit()
    await manager.broadcast({"event": "STATE_UPDATED"})
    return payload

@app.get("/menu-print-settings", response_model=schemas.MenuPrintSettingsIn)
def read_menu_print_settings(db: Session = Depends(get_db)):
    row = db.query(models.MenuPrintSettings).first()
    # Settings saved by an older version keep working: unknown or broken values fall back to defaults.
    try: return schemas.MenuPrintSettingsIn(**(row.options if row else {}))
    except ValueError: return schemas.MenuPrintSettingsIn()

@app.put("/menu-print-settings", response_model=schemas.MenuPrintSettingsIn)
def save_menu_print_settings(payload: schemas.MenuPrintSettingsIn, request: Request, db: Session = Depends(get_db)):
    row = db.query(models.MenuPrintSettings).first()
    if row is None:
        row = models.MenuPrintSettings(); db.add(row)
    row.options = payload.model_dump()
    security.audit(db, request, "MENU_PRINT_SAVED", "Printed menu settings")
    db.commit()
    return payload

@app.post("/tables/{table_number}/verify-pin")
def verify_table_pin(table_number: int, req: schemas.VerifyPinRequest, db: Session = Depends(get_db)):
    table = lock_table(table_number, db)
    cfg = get_restaurant_config(db)
    if cfg.subscription_status == "SUSPENDED": raise HTTPException(403, "Ordering is temporarily unavailable")
    active = get_active_session(table.id, db)
    key = db.get(models.GuestTableKey, table.id)
    qr_ok = bool(key and req.qr_token and secrets.compare_digest(key.token, req.qr_token))
    # Lite: the table QR alone admits a guest and starts the visit.
    lite_qr = cfg.subscription_tier == "LITE" and qr_ok
    # Owner setting: a guest scanning a free table's QR opens it (no code needed while it is on).
    self_open = qr_ok and not active and cfg.guest_can_open_table and not cfg.require_table_code
    # Other plans: the table must be open (plus the code, if required).
    open_qr = qr_ok and bool(active) and not cfg.require_table_code
    code_ok = bool(active) and bool(req.pin) and req.pin.strip() == table.active_pin
    if not (lite_qr or self_open or open_qr or code_ok):
        if qr_ok and not active and not req.pin and not cfg.require_table_code:
            raise HTTPException(403, "This table is not open yet. Please ask your waiter.")
        raise HTTPException(403, "Incorrect table code. Please ask your waiter.")
    opened = not active
    if opened and table.guest_orders_blocked:
        raise HTTPException(403, "Ordering from this table is paused. Please ask your waiter.")
    if opened:
        active = models.TableSession(table_id=table.id, table_number=table_number)
        db.add(active)
        table.status = "OCCUPIED"
        table.active_pin = str(secrets.randbelow(9000) + 1000)
        db.flush()
    token = security.guest_access(active.id, db)
    db.commit()
    if opened:
        # Floor and Cashier see the table turn busy without a refresh.
        run_async(manager.broadcast, {"event": "STATE_UPDATED", "type": "TABLE_OPENED", "table_number": table_number})
    return {"valid": True, "guest_token": token}

@app.post("/tables/{table_number}/alert")
def trigger_table_alert(table_number: int, req: schemas.AlertRequest, request: Request, db: Session = Depends(get_db)):
    """A guest asks for water, napkins, the waiter or the bill."""
    table = lock_table(table_number, db)
    active = get_active_session(table.id, db)
    guest_role = security.staff_role(request.headers.get("x-guest-token", ""), db)
    if request.state.role not in {"ADMIN", "WAITER", "DEVELOPER"} and (not active or guest_role != f"GUEST:{active.id}"):
        raise HTTPException(403, "Join your table before requesting service")
    valid_alerts = ["NEEDS_WATER", "NEEDS_NAPKINS", "NEEDS_WAITER", "BILL_REQUESTED"]
    if req.alert_type not in valid_alerts:
        raise HTTPException(status_code=400, detail=f"Invalid alert type: {req.alert_type}")

    pending_request = db.query(models.ServiceRequest).filter_by(table_number=table_number, resolved_at=None).first()
    if pending_request:
        pending_request.kind = req.alert_type
    else:
        db.add(models.ServiceRequest(table_number=table_number, kind=req.alert_type))
    table.active_alert = req.alert_type
    table.status = req.alert_type
    db.commit()
    db.refresh(table)

    alert_labels = {
        "NEEDS_WATER": "Water Requested",
        "NEEDS_NAPKINS": "Napkins Requested",
        "NEEDS_WAITER": "Waiter Called",
        "BILL_REQUESTED": "Bill Requested",
    }
    label = alert_labels.get(req.alert_type, req.alert_type)
    run_async(record_notification,
        db,
        type="GUEST_ALERT",
        title=f"{label} — Table {table_number}",
        message=f"Guest on Table {table_number} requested {label}.",
        table_number=table_number,
    )

    run_async(manager.broadcast, {
        "event": "STATE_UPDATED",
        "type": "ALERT_TRIGGERED",
        "table_number": table_number,
        "alert": req.alert_type,
    })

    return {"message": f"Alert {req.alert_type} sent to Waiter POS.", "table_number": table_number}


@app.post("/tables/{table_number}/clear-alert")
async def clear_table_alert(table_number: int, db: Session = Depends(get_db)):
    """Clear a guest request."""
    table = get_table_or_404(table_number, db)
    db.query(models.ServiceRequest).filter_by(table_number=table_number, resolved_at=None).update({models.ServiceRequest.resolved_at: datetime.utcnow()})
    table.active_alert = None
    # Only a table with a running visit counts as occupied.
    table.status = "OCCUPIED" if get_active_session(table.id, db) else "FREE"
    db.commit()
    db.refresh(table)

    await record_notification(
        db,
        type="ALERT_HANDLED",
        title=f"Alert Cleared — Table {table_number}",
        message=f"Staff attended to Table {table_number} and cleared the active alert.",
        table_number=table_number,
    )

    await manager.broadcast({
        "event": "STATE_UPDATED",
        "type": "ALERT_CLEARED",
        "table_number": table_number,
    })

    return {"message": f"Alert cleared for Table {table_number}.", "table_number": table_number}


GUEST_ORDER_WINDOW = timedelta(minutes=5)

def check_guest_limits(items, table, session, cfg, db):
    """Stops spam from a guest's phone. The table is locked, so orders sent together are still counted one by one."""
    if table.guest_orders_blocked:
        raise HTTPException(409, "Ordering from this table is paused. Please ask your waiter.")
    per_dish = {}
    for item in items: per_dish[item.item_id] = per_dish.get(item.item_id, 0) + item.qty
    if max(per_dish.values()) > cfg.guest_max_per_dish:
        raise HTTPException(409, f"You can order up to {cfg.guest_max_per_dish} of one dish at a time. Please ask your waiter for more.")
    if sum(per_dish.values()) > cfg.guest_max_items:
        raise HTTPException(409, f"You can order up to {cfg.guest_max_items} items at a time. Please ask your waiter for more.")
    # Counted per table, because a phone can reconnect as a new guest at any time.
    recent = db.query(models.Order).filter(models.Order.session_id == session.id, models.Order.ordered_by == "GUEST",
                                           models.Order.created_at > datetime.utcnow() - GUEST_ORDER_WINDOW).count()
    if recent >= cfg.guest_max_orders:
        raise HTTPException(429, "Your table has just sent several orders. Please wait a few minutes or ask your waiter.")


@app.post("/tables/{table_number}/orders")
def create_table_order(table_number: int, req: schemas.OrderCreate, request: Request, db: Session = Depends(get_db)):
    """Add an order round to the table's open visit (from a guest or a waiter)."""
    if req.ordered_by == "WAITER" and request.state.role not in {"WAITER", "ADMIN", "DEVELOPER"}:
        raise HTTPException(403, "Staff sign-in required for waiter orders")
    table = lock_table(table_number, db)
    cfg = get_restaurant_config(db)

    if cfg.subscription_status == "SUSPENDED": raise HTTPException(403, "Ordering is temporarily unavailable. Please speak to staff.")
    if req.ordered_by == "GUEST":
        active = get_active_session(table.id, db)
        guest_role = security.staff_role(request.headers.get("x-guest-token", ""), db)
        authorized = active and guest_role == f"GUEST:{active.id}"
        if not authorized:
            raise HTTPException(403, "Enter the table code from your waiter before ordering")

    import hashlib, json
    # The kitchen note is part of the order fingerprint (left out when empty).
    intent = {"ordered_by": req.ordered_by, "items": [{"item_id": item.item_id, "qty": item.qty, "modifiers": sorted(set(item.modifiers)), **({"note": item.note} if item.note else {})} for item in req.items]}
    fingerprint = hashlib.sha256(json.dumps({"table": table_number, "payload": intent}, sort_keys=True).encode()).hexdigest()
    legacy_payload = req.model_dump(exclude={"request_id", "journey_id"})
    for legacy_item in legacy_payload["items"]:
        if not legacy_item.get("note"): legacy_item.pop("note", None)
    legacy_fingerprint = hashlib.sha256(json.dumps({"table": table_number, "payload": legacy_payload}, sort_keys=True).encode()).hexdigest()
    if req.request_id:
        saved = db.get(models.OrderRequestKey, req.request_id)
        if saved:
            if saved.fingerprint not in {fingerprint, legacy_fingerprint}: raise HTTPException(409, "Request key already used for a different order")
            previous = db.get(models.Order, saved.order_id)
            active = get_active_session(table.id, db)
            if not active or active.id != previous.session_id:
                raise HTTPException(409, "This order belongs to a previous table visit. Refresh before ordering.")
            guest_token = security.guest_access(previous.session_id, db)
            db.commit()
            db.refresh(previous)
            return {"order": previous, "message": "Previously accepted order", "session_subtotal": previous.session.subtotal, "guest_token": guest_token}

    if req.ordered_by == "GUEST":
        try: check_guest_limits(req.items, table, active, cfg, db)
        except HTTPException:
            db.rollback()  # release the table now, so other phones at it aren't held up
            raise

    # Reserve stock; any rejected line rolls back the whole order.
    # Lock the dishes in one fixed order (by id) so two orders with the same dishes can't deadlock.
    db.query(models.MenuItem).filter(models.MenuItem.id.in_(sorted({i.item_id for i in req.items}))).order_by(models.MenuItem.id).with_for_update().all()
    items_dicts = []
    depleted_items = []
    for requested in req.items:
        menu_item = db.query(models.MenuItem).filter(models.MenuItem.id == requested.item_id).first()
        if menu_item is None:
            db.rollback()
            raise HTTPException(status_code=404, detail="Menu item not found.")
        if any(choice not in (menu_item.modifiers or []) for choice in requested.modifiers):
            raise HTTPException(409, "Dish options changed. Refresh the menu before ordering.")
        changed = db.query(models.MenuItem).filter(
            models.MenuItem.id == requested.item_id,
            models.MenuItem.is_available == True,
            models.MenuItem.stock_count >= requested.qty,
        ).update({models.MenuItem.stock_count: models.MenuItem.stock_count - requested.qty}, synchronize_session=False)
        if changed != 1:
            db.rollback()
            raise HTTPException(status_code=409, detail=f"{menu_item.name} is unavailable or has insufficient stock.")
        db.refresh(menu_item)
        if menu_item.stock_count == 0:
            menu_item.is_available = False
            depleted_items.append(menu_item.name)
        item = requested.model_dump()
        item.update(name=menu_item.name, name_ur=menu_item.name_ur, price=menu_item.price)
        items_dicts.append(item)
        db.flush()

    round_total = totals(items_dicts, 0)["subtotal"]
    session = get_active_session(table.id, db)
    if not session:
        session = models.TableSession(table_id=table.id, table_number=table.table_number,
                                      is_open=True, subtotal=0.0, tax_amount=0.0, total_amount=0.0)
        table.status = "OCCUPIED"
        db.add(session)
        db.flush()

    # A very large guest order waits for staff before the kitchen sees it.
    needs_approval = req.ordered_by == "GUEST" and 0 < cfg.approval_above < round_total
    new_order = models.Order(
        session_id=session.id,
        table_number=table_number,
        ordered_by=req.ordered_by,
        status="NEEDS_APPROVAL" if needs_approval else "PENDING",
        items=items_dicts,
        round_total=round_total,
        created_at=datetime.utcnow(),
    )
    db.add(new_order)
    db.flush()
    if req.request_id:
        from sqlalchemy.exc import IntegrityError
        db.add(models.OrderRequestKey(key=req.request_id, fingerprint=fingerprint, order_id=new_order.id))
        try: db.flush()
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, "This request is already being processed; refresh order status before retrying")

    refresh_bill(session, db)
    db.commit()
    db.refresh(session)

    run_async(record_notification,
        db,
        type="ORDER_NEEDS_APPROVAL" if needs_approval else "ORDER_CREATED",
        title=f"{'Large order needs approval' if needs_approval else 'New Order'} — Table {table_number}",
        message=f"{req.ordered_by.title()} submitted round of {len(items_dicts)} item(s) (PKR {round_total:,.0f}).",
        table_number=table_number,
    )

    run_async(manager.broadcast, {
        "event": "STATE_UPDATED",
        "type": "ORDER_CREATED",
        "table_number": table_number,
        "order_id": new_order.id,
        "ordered_by": req.ordered_by,
        "round_total": round_total,
        "depleted_items": depleted_items,
    })

    if req.journey_id:
        from growth import digest
        journey = db.get(models.GuestJourney, digest(req.journey_id))
        if journey and journey.table_number == table_number:
            journey.ordered_at = journey.ordered_at or datetime.utcnow()
            journey.session_id = new_order.session_id
    guest_token = security.guest_access(new_order.session_id, db)
    db.commit()
    db.refresh(new_order)
    db.refresh(session)
    return {
        "guest_token": guest_token,
        "message": f"Order #{new_order.id} placed successfully.",
        "order": new_order,
        "session_subtotal": session.subtotal,
    }


def lock_order(order_id, db):
    """An order of an open visit, held together with its table so the kitchen and cashier can't change it meanwhile."""
    order = db.get(models.Order, order_id)
    if not order: raise HTTPException(404, f"Order #{order_id} not found.")
    lock_table(order.table_number, db)
    db.refresh(order)
    if not order.session.is_open:
        db.rollback(); raise HTTPException(409, "This session is settled")
    return order


@app.post("/orders/{order_id}/approve")
def approve_order(order_id: int, request: Request, db: Session = Depends(get_db)):
    """Send a large guest order on to the kitchen."""
    order = lock_order(order_id, db)
    if order.status == "CANCELLED":
        db.rollback(); raise HTTPException(409, "This order was cancelled")
    if order.status == "NEEDS_APPROVAL":
        order.status = "PENDING"
        order.approved_at = datetime.utcnow()
        security.audit(db, request, "ORDER_APPROVED", f"Order {order_id}, table {order.table_number}: PKR {order.round_total:,.0f}")
    db.commit()
    db.refresh(order)
    run_async(manager.broadcast, {"event": "STATE_UPDATED", "type": "ORDER_APPROVED", "order_id": order_id})
    return {"message": f"Order #{order_id} sent to the kitchen.", "order": order}


@app.post("/orders/{order_id}/cancel")
def cancel_order(order_id: int, request: Request, db: Session = Depends(get_db)):
    """Cancel an order the kitchen has not started: the stock returns and the bill is corrected."""
    order = lock_order(order_id, db)
    if order.status not in {"NEEDS_APPROVAL", "PENDING", "CANCELLED"}:
        db.rollback(); raise HTTPException(409, "The kitchen has already started this order, so it cannot be cancelled")
    if order.status != "CANCELLED":
        returned = {}
        for item in order.items: returned[item["item_id"]] = returned.get(item["item_id"], 0) + item["qty"]
        # Same dish order as a new order uses, so the two can't deadlock.
        for dish in db.query(models.MenuItem).filter(models.MenuItem.id.in_(returned)).order_by(models.MenuItem.id).with_for_update().populate_existing():
            # Back on the menu only if running out took it off; a dish staff switched off stays off.
            if not dish.stock_count: dish.is_available = True
            dish.stock_count = (dish.stock_count or 0) + returned[dish.id]
        order.status = "CANCELLED"
        refresh_bill(order.session, db)
        security.audit(db, request, "ORDER_CANCELLED", f"Order {order_id}, table {order.table_number}: PKR {order.round_total:,.0f}")
    db.commit()
    db.refresh(order)
    run_async(manager.broadcast, {"event": "STATE_UPDATED", "type": "ORDER_CANCELLED", "order_id": order_id})
    return {"message": f"Order #{order_id} cancelled.", "order": order}


@app.post("/tables/{table_number}/block")
def block_table(table_number: int, req: schemas.TableBlockUpdate, request: Request, db: Session = Depends(get_db)):
    """Stop or allow guest orders from one table. It stays stopped, even after the bill, until staff allow it."""
    table = lock_table(table_number, db)
    table.guest_orders_blocked = req.blocked
    security.audit(db, request, "GUEST_ORDERS_STOPPED" if req.blocked else "GUEST_ORDERS_ALLOWED", f"Table {table_number}")
    db.commit()
    run_async(manager.broadcast, {"event": "STATE_UPDATED", "type": "TABLE_BLOCKED", "table_number": table_number})
    return {"table_number": table_number, "guest_orders_blocked": req.blocked}


@app.patch("/orders/{order_id}/status")
def update_order_status(order_id: int, req: schemas.OrderStatusUpdate, db: Session = Depends(get_db)):
    """Move an order along: PENDING, COOKING, READY, SERVED."""
    valid_statuses = ["PENDING", "COOKING", "READY", "SERVED"]
    if req.status not in valid_statuses:
        raise HTTPException(status_code=400, detail=f"Invalid status: {req.status}")

    order = db.query(models.Order).filter(models.Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail=f"Order #{order_id} not found.")

    # Serialize status changes with other staff updates and table checkout.
    lock_table(order.table_number, db)
    db.refresh(order)
    steps = {"PENDING": 0, "COOKING": 1, "READY": 2, "SERVED": 3}
    # Early exits release the table lock at once instead of holding it until cleanup.
    if not order.session.is_open:
        db.rollback(); raise HTTPException(409, "This session is settled")
    if order.status not in steps:
        waiting = order.status == "NEEDS_APPROVAL"
        db.rollback(); raise HTTPException(409, "This order is waiting for approval" if waiting else "This order was cancelled")
    if steps[req.status] < steps[order.status]:
        db.rollback(); raise HTTPException(409, "Order status cannot move backwards")
    if req.status == order.status:
        db.rollback(); db.refresh(order)
        return {"message": f"Order #{order_id} is already {req.status}.", "order": order}
    timestamp_field = {"COOKING": "cooking_at", "READY": "ready_at", "SERVED": "served_at"}.get(req.status)
    if timestamp_field and getattr(order, timestamp_field) is None:
        setattr(order, timestamp_field, datetime.utcnow())
    order.status = req.status
    db.commit()
    db.refresh(order)

    if req.status == "READY":
        run_async(record_notification,
            db,
            type="ORDER_READY",
            title=f"Food Ready — Table {order.table_number}",
            message=f"Order #{order_id} is cooked and ready for delivery to Table {order.table_number}.",
            table_number=order.table_number,
        )

    run_async(manager.broadcast, {
        "event": "STATE_UPDATED",
        "type": "ORDER_STATUS_UPDATED",
        "order_id": order_id,
        "table_number": order.table_number,
        "status": req.status,
    })

    return {"message": f"Order #{order_id} status updated to {req.status}.", "order": order}


@app.patch("/menu/{item_id}/toggle")
async def toggle_menu_item(item_id: int, db: Session = Depends(get_db)):
    """Mark a dish sold out or available."""
    item = db.query(models.MenuItem).filter(models.MenuItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail=f"Menu item #{item_id} not found.")

    item.is_available = not item.is_available
    if item.is_available and (item.stock_count is None or item.stock_count <= 0):
        raise HTTPException(409, "Restock this dish before marking it available")

    db.commit()
    db.refresh(item)

    await manager.broadcast({
        "event": "STATE_UPDATED",
        "type": "MENU_ITEM_TOGGLED",
        "item_id": item_id,
        "is_available": item.is_available,
        "name": item.name,
        "stock_count": item.stock_count,
    })

    return {"message": f"{item.name} availability is now {item.is_available}.", "item": item}


@app.post("/menu/{item_id}/restock")
async def restock_menu_item(item_id: int, req: Optional[schemas.RestockRequest] = None, db: Session = Depends(get_db)):
    """Restock a dish (default 15) and make it available."""
    item = db.query(models.MenuItem).filter(models.MenuItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail=f"Menu item #{item_id} not found.")

    add_qty = req.qty if req else 15
    from sqlalchemy import func
    db.query(models.MenuItem).filter_by(id=item_id).update({
        models.MenuItem.stock_count: func.coalesce(models.MenuItem.stock_count, 0) + add_qty,
        models.MenuItem.is_available: True,
    }, synchronize_session=False)
    db.add(security.AuditEvent(actor=actor_context.get(), action="MENU_RESTOCKED", detail=f"Item {item_id}: +{add_qty}"))

    db.commit()
    db.refresh(item)

    await manager.broadcast({
        "event": "STATE_UPDATED",
        "type": "MENU_ITEM_RESTOCKED",
        "item_id": item_id,
        "name": item.name,
        "stock_count": item.stock_count,
    })

    return {"message": f"{item.name} restocked to {item.stock_count}.", "item": item}


@app.post("/menu")
async def create_menu_item(item_in: schemas.MenuItemCreate, db: Session = Depends(get_db)):
    """Add a dish."""
    new_item = models.MenuItem(
        name=item_in.name,
        category=item_in.category,
        price=item_in.price,
        image_url=item_in.image_url,
        is_available=item_in.is_available,
        modifiers=item_in.modifiers,
        stock_count=item_in.stock_count,
        station=item_in.station,
    )
    for field in ("name_ur", "description", "description_ur", "portion", "portion_ur", "dietary_tags", "allergens"):
        setattr(new_item, field, getattr(item_in, field))
    db.add(new_item)
    db.commit()
    db.refresh(new_item)

    await manager.broadcast({
        "event": "STATE_UPDATED",
        "type": "MENU_ITEM_CREATED",
        "item_id": new_item.id,
        "name": new_item.name,
    })

    return {"message": f"Item '{new_item.name}' added to menu.", "item": new_item}


@app.put("/menu/{item_id}")
async def update_menu_item(item_id: int, item_in: schemas.MenuItemUpdate, db: Session = Depends(get_db)):
    """Update a dish."""
    item = db.query(models.MenuItem).filter(models.MenuItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail=f"Menu item #{item_id} not found.")

    if item_in.name is not None:
        item.name = item_in.name
    if item_in.category is not None:
        item.category = item_in.category
    if item_in.price is not None:
        item.price = item_in.price
    if item_in.image_url is not None:
        item.image_url = item_in.image_url
    if item_in.is_available is not None:
        item.is_available = item_in.is_available
    if item_in.modifiers is not None:
        item.modifiers = item_in.modifiers
    if item_in.stock_count is not None:
        item.stock_count = item_in.stock_count
    if item_in.station is not None:
        item.station = item_in.station
    for field in ("name_ur", "description", "description_ur", "portion", "portion_ur", "dietary_tags", "allergens"):
        value = getattr(item_in, field)
        if value is not None:
            setattr(item, field, value)

    db.commit()
    db.refresh(item)

    await manager.broadcast({
        "event": "STATE_UPDATED",
        "type": "MENU_UPDATED",
        "item_id": item.id,
        "name": item.name,
        "item": {
            "id": item.id,
            "name": item.name,
            "category": item.category,
            "price": item.price,
            "image_url": item.image_url,
            "is_available": item.is_available,
            "modifiers": item.modifiers,
            "stock_count": item.stock_count,
            "station": item.station,
        }
    })

    return {"message": f"Menu item '{item.name}' updated successfully.", "item": item}


@app.delete("/menu/{item_id}")
async def delete_menu_item(item_id: int, db: Session = Depends(get_db)):
    """Delete a dish."""
    item = db.query(models.MenuItem).filter(models.MenuItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail=f"Menu item #{item_id} not found.")

    deleted_id = item.id
    deleted_name = item.name
    db.delete(item)
    db.commit()

    await manager.broadcast({
        "event": "STATE_UPDATED",
        "type": "MENU_DELETED",
        "item_id": deleted_id,
        "name": deleted_name,
    })

    return {"success": True, "message": f"Item '{deleted_name}' deleted.", "deleted_id": deleted_id}


@app.post("/tables/{table_number}/checkout")
def checkout_table(table_number: int, req: schemas.CheckoutRequest, db: Session = Depends(get_db)):
    """Settle the bill, close the visit, free the table and return the receipt."""
    table = lock_table(table_number, db)
    previous = db.query(models.ReceiptRecord).filter_by(session_id=req.expected_session_id).first()
    if previous:
        if previous.data["table_number"] != table_number: raise HTTPException(409, "Receipt belongs to another table")
        return {"receipt": previous.data, "message": "Already settled"}
    session = get_active_session(table.id, db)
    if not session:
        raise HTTPException(status_code=400, detail=f"Table {table_number} has no active session to checkout.")

    if req.expected_session_id is not None and req.expected_session_id != session.id:
        raise HTTPException(409, "The table session changed. Refresh before checkout.")

    method = req.payment_method.upper()
    if method not in ["CASH", "CARD"]:
        raise HTTPException(status_code=400, detail="Payment method must be CASH or CARD.")

    # Dynamic Tax rates from config (or Cashier override)
    cfg = get_restaurant_config(db)
    if req.override_tax_rate is not None:
        tax_rate_percent = max(0.0, float(req.override_tax_rate))
    else:
        tax_rate_percent = float(cfg.cash_tax_rate if method == "CASH" else cfg.card_tax_rate)
    tax_multiplier = tax_rate_percent / 100.0

    # Fetch all orders for this session
    orders = db.query(models.Order).filter(models.Order.session_id == session.id, models.Order.status != "CANCELLED").all()
    if any(o.status == "NEEDS_APPROVAL" for o in orders):
        raise HTTPException(409, "Approve or cancel the waiting order before checkout")
    if any(o.status in {"PENDING", "COOKING"} for o in orders):
        raise HTTPException(409, "Finish pending kitchen tickets before checkout")
    calculated = totals([i for o in orders for i in o.items], tax_rate_percent, cfg.service_charge_rate)
    subtotal, tax_amount, total_amount = calculated["subtotal"], calculated["tax_amount"], calculated["total_amount"]

    # Claim the session once so two cashiers can't settle it twice.
    claimed = db.query(models.TableSession).filter(
        models.TableSession.id == session.id, models.TableSession.is_open == True
    ).update({models.TableSession.is_open: False}, synchronize_session=False)
    if claimed != 1:
        db.rollback()
        raise HTTPException(409, "This session has already been settled")

    # Close session
    session.is_open = False
    session.payment_method = method
    session.subtotal = subtotal
    session.tax_amount = tax_amount
    session.total_amount = total_amount
    session.closed_at = datetime.utcnow()

    # Mark all orders as SERVED
    for o in orders:
        o.status = "SERVED"

    db.query(models.ServiceRequest).filter_by(table_number=table_number, resolved_at=None).update({models.ServiceRequest.resolved_at: datetime.utcnow()})

    # Reset table to FREE with a new PIN
    new_pin = f"{secrets.randbelow(9000) + 1000}"
    table.status = "FREE"
    table.active_pin = new_pin
    table.active_alert = None

    db.flush()

    receipt_id = f"DS-{table_number}-{session.id}-{int(datetime.utcnow().timestamp())}"

    # Serialize orders for receipt payload
    orders_data = [
        {
            "id": o.id,
            "ordered_by": o.ordered_by,
            "round_total": o.round_total,
            "items": o.items,
            "created_at": o.created_at.isoformat(),
        }
        for o in orders
    ]

    receipt_data = {
        "restaurant_name": cfg.restaurant_name,
        "owner_phone": cfg.owner_phone,
        "service_charge_rate": cfg.service_charge_rate,
        "service_charge_amount": calculated["service_charge_amount"],
        "receipt_id": receipt_id,
        "table_number": table_number,
        "session_id": session.id,
        "payment_method": method,
        "subtotal": subtotal,
        "tax_rate": tax_rate_percent,
        "tax_amount": tax_amount,
        "total_amount": total_amount,
        "created_at": session.created_at.isoformat(),
        "closed_at": session.closed_at.isoformat(),
        "orders": orders_data,
    }

    db.add(models.ReceiptRecord(session_id=session.id, data=receipt_data))
    db.commit()

    run_async(record_notification,
        db,
        type="TABLE_CHECKOUT",
        title=f"Table {table_number} Bill Settled",
        message=f"Bill of PKR {total_amount:,.0f} paid via {method} (Receipt #{receipt_id}).",
        table_number=table_number,
    )

    run_async(manager.broadcast, {
        "event": "STATE_UPDATED",
        "type": "TABLE_CHECKED_OUT",
        "table_number": table_number,
        "session_id": session.id,
        "total_amount": total_amount,
    })

    return {
        "message": f"Table {table_number} successfully checked out via {method}.",
        "receipt": receipt_data,
    }



@app.get("/receipts")
def receipt_history(limit: int = Query(50, ge=1, le=200), db: Session = Depends(get_db)):
    return db.query(models.ReceiptRecord).order_by(models.ReceiptRecord.id.desc()).limit(limit).all()

@app.post("/receipts/{receipt_id}/refund")
def refund_receipt(receipt_id: int, payload: schemas.RefundRequest, request: Request, db: Session = Depends(get_db)):
    import hashlib, json
    fingerprint = hashlib.sha256(json.dumps({"receipt": receipt_id, **payload.model_dump(exclude={"request_id"})}, sort_keys=True).encode()).hexdigest()
    db.query(models.ReceiptRecord).filter_by(id=receipt_id).update({models.ReceiptRecord.refunded_amount: models.ReceiptRecord.refunded_amount}, synchronize_session=False)
    saved = db.get(models.RefundRequestKey, payload.request_id)
    if saved:
        if saved.fingerprint != fingerprint: raise HTTPException(409, "Request key was used for another refund")
        return {"refund": db.get(models.RefundRecord, saved.refund_id), "message": "Refund already recorded"}
    amount = money(payload.amount)
    if amount <= 0 or not payload.reason.strip(): raise HTTPException(422, "Positive amount and a reason are required")
    receipt = db.get(models.ReceiptRecord, receipt_id)
    if not receipt: raise HTTPException(404, "Receipt not found")
    if amount > money(receipt.data["total_amount"] - receipt.refunded_amount): raise HTTPException(409, "Refund exceeds remaining balance")
    receipt.refunded_amount = money(receipt.refunded_amount + amount)
    refund = models.RefundRecord(receipt_id=receipt_id, amount=amount, reason=payload.reason.strip())
    db.add(refund)
    db.flush()
    db.add(models.RefundRequestKey(key=payload.request_id, fingerprint=fingerprint, refund_id=refund.id))
    security.audit(db, request, "REFUND_RECORDED", f"Receipt {receipt_id}: PKR {amount}")
    db.commit()
    db.refresh(refund)
    return {"refund": refund, "message": "Refund recorded; return funds through the original payment method"}

@app.get("/refunds")
def refund_history(db: Session = Depends(get_db)):
    return db.query(models.RefundRecord).order_by(models.RefundRecord.id.desc()).limit(200).all()

@app.post("/public/feedback")
def guest_feedback(payload: schemas.FeedbackRequest, request: Request, db: Session = Depends(get_db)):
    role = security.staff_role(request.headers.get("x-guest-token", ""), db)
    if not role or not role.startswith("GUEST:"): raise HTTPException(403, "Your table session is required")
    session = db.get(models.TableSession, int(role.split(":")[1]))
    if not session or session.is_open: raise HTTPException(409, "Feedback opens after checkout")
    if db.query(models.GuestFeedback).filter_by(session_id=session.id).first(): return {"success": True}
    from sqlalchemy.exc import IntegrityError
    db.add(models.GuestFeedback(session_id=session.id, rating=payload.rating, comment=payload.comment.strip()))
    try: db.commit()
    except IntegrityError: db.rollback()
    return {"success": True}

@app.get("/feedback")
def feedback_history(db: Session = Depends(get_db)):
    return db.query(models.GuestFeedback).order_by(models.GuestFeedback.id.desc()).limit(200).all()


# CORS goes outside auth so rejected requests still get CORS headers.
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("DINESYNC_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
        + ([f"https://{os.environ['DINESYNC_WEB_HOST'].strip()}"] if os.getenv("DINESYNC_WEB_HOST", "").strip() else []),
    allow_origin_regex=(r"https?://(?:localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(?::\d+)?" if os.getenv("DINESYNC_ALLOW_LAN_ORIGINS", "1") == "1" else None),
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


