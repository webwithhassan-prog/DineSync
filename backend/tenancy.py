"""Restaurant routing: one SQLite file or one PostgreSQL schema per restaurant. IDs come only from the platform directory."""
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

def schema_name(slug):
    """PostgreSQL schema of a restaurant: restaurant-3 -> restaurant_3. The slug is validated before this is called."""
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
