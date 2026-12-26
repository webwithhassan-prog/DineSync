"""Routes each request to its restaurant: one SQLite file or PostgreSQL schema each."""
import os
import re
from pathlib import Path
from threading import RLock
from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.orm import sessionmaker
from database import Base, SessionLocal, engine, IS_SQLITE, DATABASE_URL, make_engine, local_folder
import models

DATA_ROOT = Path(os.getenv("DINESYNC_DATA_DIR", str(local_folder("restaurants")))).resolve()
_factories = {"main": SessionLocal}
_lock = RLock()

def get_factory(slug):
    if slug == "main": return SessionLocal
    if not re.fullmatch(r"restaurant-[1-9][0-9]*", slug): raise HTTPException(404, "Restaurant not found")
    with SessionLocal() as directory:
        client = directory.get(models.SaaSTenantClient, int(slug.split("-")[1]))
        if not client: raise HTTPException(404, "Restaurant not found")
        name, owner, phone, tier = client.name, client.owner_name, client.owner_phone, client.tier
    with _lock:
        if slug in _factories: return _factories[slug]
        tenant_engine = tenant_engine_for(slug)
        Base.metadata.create_all(tenant_engine)
        from migrations import apply
        apply(tenant_engine)
        factory = sessionmaker(bind=tenant_engine, autoflush=False)
        with factory() as db:
            if not db.query(models.RestaurantConfig).first():
                db.add(models.RestaurantConfig(restaurant_name=name, owner_name=owner, owner_phone=phone,
                                               subscription_tier=tier, subscription_status=client.status, monthly_fee_pkr=client.monthly_fee_pkr,
                                               billing_cycle_end=client.billing_cycle_end, cash_tax_rate=client.cash_tax_rate, card_tax_rate=client.card_tax_rate))
                db.add(models.RestaurantTable(table_number=1, active_pin=None, status="FREE"))
                db.commit()
        _factories[slug] = factory
        return factory

CODE = re.compile(r"[a-z0-9][a-z0-9-]{2,29}")
# "main" and "restaurant-3" already name restaurants, so nobody can take them as a code.
RESERVED_CODE = re.compile(r"main|restaurant-[0-9]+")

def clean_code(value):
    """A restaurant code as typed by the platform owner, checked."""
    code = value.strip().lower()
    if not CODE.fullmatch(code) or RESERVED_CODE.fullmatch(code):
        raise HTTPException(422, "Use 3 to 30 small letters, numbers or hyphens for the restaurant code")
    return code

def new_code(db, client):
    """A free code made from the restaurant's name: "Kabab House" -> "kababhouse", then "kababhouse2"."""
    base = re.sub(r"[^a-z0-9]", "", client.name.lower())[:24]
    if len(base) < 3 or RESERVED_CODE.fullmatch(base): base = f"restaurant{client.id}"
    taken = {code for (code,) in db.query(models.SaaSTenantClient.code).filter(models.SaaSTenantClient.code != None)}
    code, number = base, 2
    while code in taken: code, number = f"{base}{number}", number + 1
    return code

def fill_codes():
    """Give a code to every restaurant added before codes existed."""
    with SessionLocal() as db:
        for client in db.query(models.SaaSTenantClient).filter(models.SaaSTenantClient.code == None).order_by(models.SaaSTenantClient.id):
            client.code = new_code(db, client)
            db.commit()

def slug_for_code(value):
    """The restaurant a sign-in code belongs to."""
    code = value.strip().lower()
    if RESERVED_CODE.fullmatch(code): return code
    with SessionLocal() as db:
        client = db.query(models.SaaSTenantClient).filter_by(code=code).first()
    if not client: raise HTTPException(404, "Restaurant code not found. Check it with your manager.")
    return f"restaurant-{client.id}"

def code_for_slug(slug):
    if slug == "main": return ""
    with SessionLocal() as db:
        return db.get(models.SaaSTenantClient, int(slug.split("-")[1])).code or slug

def schema_name(slug):
    """restaurant-3 -> restaurant_3"""
    return slug.replace("-", "_")


def tenant_engine_for(slug):
    if IS_SQLITE:
        DATA_ROOT.mkdir(parents=True, exist_ok=True)
        return make_engine(f"sqlite:///{(DATA_ROOT / f'{slug}.db').as_posix()}")
    schema = schema_name(slug)
    with engine.begin() as conn:
        conn.execute(text(f'CREATE SCHEMA IF NOT EXISTS "{schema}"'))
    return make_engine(DATABASE_URL, schema=schema)


def restaurant_slugs():
    with SessionLocal() as db:
        ids = [c.id for c in db.query(models.SaaSTenantClient).all()]
    return ["main", *[f"restaurant-{i}" for i in ids]]


def all_factories():
    return {slug: get_factory(slug) for slug in restaurant_slugs()}

def dispose_all():
    for factory in _factories.values(): factory.kw["bind"].dispose()

def sync_client(client, fields):
    with get_factory(f"restaurant-{client.id}")() as db:
        cfg = db.query(models.RestaurantConfig).first()
        for source, target in {"name": "restaurant_name", "owner_name": "owner_name", "owner_phone": "owner_phone", "tier": "subscription_tier", "status": "subscription_status", "monthly_fee_pkr": "monthly_fee_pkr", "cash_tax_rate": "cash_tax_rate", "card_tax_rate": "card_tax_rate", "billing_cycle_end": "billing_cycle_end"}.items():
            if source in fields: setattr(cfg, target, getattr(client, source))
        db.commit()
