"""Regression checks for setup, migrations, rewards, service insights and backup copying.
Uses temporary databases and in-process HTTP only; never opens a server socket.
"""
import asyncio
import os
from pathlib import Path
import selectors
import sys
import tempfile
import time
from datetime import datetime, timedelta, timezone

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

TEST_ROOT = tempfile.TemporaryDirectory(prefix="growth-check-", dir=Path(__file__).parent)
root = Path(TEST_ROOT.name).resolve()
import test_support
DATABASE_KIND = test_support.configure(root)
os.environ.update(DINESYNC_DATA_DIR=str(root/"restaurants"),
                  DINESYNC_BACKUP_DIR=str(root/"backups"), DINESYNC_BACKUPS="0", DINESYNC_DEMO_DATA="1")
os.environ["DINESYNC_BACKUP_MIRROR_DIR"] = ""
import httpx
import main
import models
import security
import tenancy
import backup
from database import SessionLocal
from migrations import apply
from sqlalchemy import create_engine, text

class MemorySelector(selectors.SelectSelector):
    def select(self, timeout=None):
        if not self.get_map():
            time.sleep(min(timeout or 0, 0.01))
            return []
        return super().select(timeout)

class InProcessLoop(asyncio.SelectorEventLoop):
    def __init__(self): super().__init__(MemorySelector())
    def _make_self_pipe(self): pass
    def _close_self_pipe(self): pass
    def _write_to_self(self): pass
    def _run_once(self):
        self.call_later(0.01, lambda: None)
        super()._run_once()

checks = 0
async def run():
    global checks
    main.startup_event()
    password = security.hash_password("Example-strong-test-2026")
    with SessionLocal() as db:
        for role in ["ADMIN", "WAITER", "KITCHEN", "DEVELOPER"]:
            db.add(security.StaffAccount(username=role.lower(), name=role, role=role, password_hash=password))
        db.commit()
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://test") as client:
        tokens = {}
        async def call(method,path,status=200,role=None,guest=None,tenant="main",**kwargs):
            global checks
            headers={"X-Restaurant":tenant}
            if role: headers["Authorization"]="Bearer "+tokens[role]
            if guest: headers["X-Guest-Token"]=guest
            response=await client.request(method,path,headers=headers,**kwargs)
            assert response.status_code==status, f"{method} {path}: expected {status}; {response.status_code} {response.text}"
            checks+=1
            return response.json()
        for role in ["ADMIN","WAITER","KITCHEN","DEVELOPER"]:
            tokens[role]=(await call("POST","/auth/login",json={"username":role.lower(),"password":"Example-strong-test-2026"}))["token"]
        await call("GET","/setup",401)
        await call("GET","/insights",403,role="WAITER")
        settings={"enabled":True,"target":2,"reward":"Tea","reward_ur":"چائے"}
        await call("PATCH","/loyalty/settings",403,role="KITCHEN",json=settings)
        await call("PATCH","/loyalty/settings",403,role="WAITER",json=settings)
        await call("PATCH","/loyalty/settings",role="ADMIN",json=settings)
        assert (await call("GET","/loyalty/settings",role="WAITER"))["reward"]==settings["reward"]
        created=await call("POST","/menu",role="ADMIN",json={"name":"Test meal","name_ur":"کھانا","category":"Mains","price":100,"image_url":"","description":"A test meal","description_ur":"آزمائشی کھانا","portion":"One person","dietary_tags":["Vegetarian"],"allergens":[" Milk ","Milk",""]})
        item=created["item"]
        assert item["name_ur"]=="کھانا" and item["allergens"]==["Milk"]
        await call("PUT",f"/menu/{item['id']}",422,role="ADMIN",json={"image_url":"data:image/svg+xml;base64,PHN2Zz4="})
        await call("PUT",f"/menu/{item['id']}",422,role="ADMIN",json={"image_url":"javascript:alert(1)"})
        for invalid in [{"name":" "}, {"category":"x"*51}, {"price":1e100}, {"stock_count":1.5},
                        {"allergens":["x"*81]}, {"modifiers":["x"*81]},
                        {"image_url":"data:image/png;base64,not-base64"},
                        {"image_url":"data:image/png;base64,YWJjZA=="},
                        {"image_url":"https://user:password@example.test/photo.jpg"}]:
            await call("PUT",f"/menu/{item['id']}",422,role="ADMIN",json=invalid)
        await call("POST","/tables",422,role="ADMIN",json={"table_number":-1})
        await call("PUT",f"/menu/{item['id']}",role="ADMIN",json={"portion_ur":"ایک فرد"})
        await call("POST","/setup/complete",role="ADMIN")
        assert (await call("GET","/setup",role="ADMIN"))["completed"]
        tenant=(await call("POST","/developer/clients",role="DEVELOPER",json={"name":"Empty restaurant","branch":"Test","owner_name":"Owner"}))["id"]
        slug=f"restaurant-{tenant}"
        await call("POST","/setup/complete",409,role="DEVELOPER",tenant=slug)
        await call("GET","/insights",role="DEVELOPER",tenant=slug)

        async def open_visit(table):
            await call("POST",f"/tables/{table}/open",role="WAITER")
            with SessionLocal() as db: pin=db.query(models.RestaurantTable).filter_by(table_number=table).first().active_pin
            return (await call("POST",f"/tables/{table}/verify-pin",json={"pin":pin}))["guest_token"]
        guest=await open_visit(1)
        journey={"journey_id":"journey-1234567890abcdef123456","table_number":1,"event":"view","consent":True}
        await call("POST","/public/journey",422,json={**journey,"consent":False})
        await call("POST","/public/journey",json=journey)
        await call("POST","/public/journey",json={**journey,"event":"cart"})
        await call("POST","/public/journey",422,json={**journey,"event":"order"})
        order_payload={"ordered_by":"GUEST","request_id":"growth-order-000001","items":[{"item_id":item["id"],"name":"Test meal","price":100,"qty":1,"modifiers":[]}]}
        await call("POST","/tables/1/orders",409,guest=guest,json={**order_payload,"items":[{**order_payload["items"][0],"modifiers":["Removed option"]}]})
        order=(await call("POST","/tables/1/orders",guest=guest,json={**order_payload,"journey_id":journey["journey_id"]}))["order"]
        # A lost response followed by a consent change must not duplicate an order.
        retry=await call("POST","/tables/1/orders",guest=guest,json=order_payload)
        assert retry["order"]["id"]==order["id"]
        retry=await call("POST","/tables/1/orders",guest=guest,json={**order_payload,"journey_id":"different-journey-123456789"})
        assert retry["order"]["id"]==order["id"]
        retry=await call("POST","/tables/1/orders",guest=guest,json={**order_payload,"items":[{**order_payload["items"][0],"name":"Renamed dish","price":500}]})
        assert retry["order"]["id"]==order["id"] and retry["order"]["round_total"]==100
        # Analytics throttling must not block a guest asking for water.
        import hashlib
        with SessionLocal() as db:
            counter=db.get(security.RateWindow,hashlib.sha256(b"127.0.0.1:journey").hexdigest())
            counter.count=60
            db.commit()
        await call("POST","/public/journey",429,json=journey)
        await call("POST","/tables/1/alert",guest=guest,json={"alert_type":"NEEDS_WATER"})
        await call("POST","/tables/1/alert",guest=guest,json={"alert_type":"NEEDS_WAITER"})
        info=await call("GET","/insights",role="ADMIN")
        assert info["funnel"]=={"views":1,"carts":1,"orders":1,"inactive_carts":0}
        assert len(info["unanswered_requests"])==1
        await call("POST","/tables/1/clear-alert",role="WAITER")
        with SessionLocal() as db:
            db.get(models.Order,order["id"]).created_at=datetime.now(timezone.utc).replace(tzinfo=None)-timedelta(minutes=6)
            db.commit()
        ready=await call("PATCH",f"/orders/{order['id']}/status",role="KITCHEN",json={"status":"READY"})
        again=await call("PATCH",f"/orders/{order['id']}/status",role="KITCHEN",json={"status":"READY"})
        assert again["order"]["ready_at"]==ready["order"]["ready_at"]
        with SessionLocal() as db:
            assert db.query(models.Notification).filter_by(type="ORDER_READY").count()==1
        info=await call("GET","/insights",role="ADMIN")
        assert info["preparation_samples"]==1 and info["average_preparation_minutes"]>=6
        assert info["service_samples"]==1 and not info["unanswered_requests"]
        code="a"*64
        await call("POST","/public/loyalty/join",403,json={"member_code":code,"consent":True})
        await call("POST","/public/loyalty/join",422,guest=guest,json={"member_code":code,"consent":False})
        await call("POST","/public/loyalty/join",guest=guest,json={"member_code":code,"consent":True})
        await call("POST","/public/loyalty/claim",409,guest=guest,json={"member_code":code})
        receipt=(await call("POST","/tables/1/checkout",role="ADMIN",json={"payment_method":"CASH","expected_session_id":order["session_id"]}))["receipt"]
        assert receipt["orders"][0]["items"][0]["name_ur"]==item["name_ur"]
        await call("PUT",f"/menu/{item['id']}",role="ADMIN",json={"name_ur":"Updated name"})
        settled=await call("GET","/public/state?table_number=1",guest=guest)
        assert settled["receipt"]["orders"][0]["items"][0]["name_ur"]==item["name_ur"]
        assert (await call("POST","/public/loyalty/claim",guest=guest,json={"member_code":code}))["stamps"]==1
        assert (await call("POST","/public/loyalty/claim",guest=guest,json={"member_code":code}))["stamps"]==1
        await call("POST","/public/loyalty/join",guest=guest,json={"member_code":"b"*64,"consent":True})
        await call("POST","/public/loyalty/claim",409,guest=guest,json={"member_code":"b"*64})
        await call("POST","/public/loyalty/card",404,tenant=slug,json={"member_code":code})
        await call("PATCH","/loyalty/settings",409,role="ADMIN",json={**settings,"target":3})
        guest2=await open_visit(1)
        await call("POST","/tables/1/orders",409,guest=guest2,json=order_payload)
        order2=(await call("POST","/tables/1/orders",guest=guest2,json={"ordered_by":"GUEST","request_id":"growth-order-000002","items":[{"item_id":item["id"],"name":"Test meal","price":100,"qty":1,"modifiers":[]}]}))["order"]
        changes=await asyncio.gather(*[client.patch(f"/orders/{order2['id']}/status",headers={"Authorization":"Bearer "+tokens["KITCHEN"],"X-Restaurant":"main"},json={"status":status}) for status in ["COOKING","READY"]])
        assert changes[1].status_code==200 and changes[0].status_code in (200,409)
        with SessionLocal() as db: assert db.get(models.Order,order2["id"]).status=="READY"
        checks+=1
        await call("POST","/tables/1/checkout",role="ADMIN",json={"payment_method":"CASH","expected_session_id":order2["session_id"]})
        claims=await asyncio.gather(*[call("POST","/public/loyalty/claim",guest=guest2,json={"member_code":code}) for _ in range(2)])
        assert all(card["stamps"]==2 for card in claims)
        redemption={"member_code":code,"request_id":"reward-test-request-001","confirmed":True}
        await call("POST","/loyalty/redeem",403,role="KITCHEN",json=redemption)
        redeemed=await asyncio.gather(*[call("POST","/loyalty/redeem",role="WAITER",json=redemption) for _ in range(2)])
        assert all(r["card"]["stamps"]==0 for r in redeemed)
        await call("POST","/loyalty/redeem",409,role="WAITER",json={**redemption,"request_id":"reward-test-request-002"})
        receipts=await call("GET","/receipts",role="ADMIN")
        first=next(r for r in receipts if r["session_id"]==order["session_id"])
        await call("POST",f"/receipts/{first['id']}/refund",role="ADMIN",json={"amount":receipt["total_amount"],"reason":"Test full refund","request_id":"refund-growth-000001"})
        card=await call("POST","/public/loyalty/card",json={"member_code":code})
        assert card["earned_visits"]==1 and card["stamps"]==0
        await call("PATCH","/loyalty/settings",role="ADMIN",json={**settings,"enabled":False})
        await call("POST","/public/loyalty/claim",409,guest=guest2,json={"member_code":code})
        card=await call("POST","/public/loyalty/card",json={"member_code":code})
        assert not card["enabled"]
        mirror=root/"external-drive";mirror.mkdir()
        os.environ["DINESYNC_BACKUP_MIRROR_DIR"]=str(mirror)
        snapshot=await call("POST","/backups",role="ADMIN")
        assert snapshot["mirror"]["status"]=="verified"
        assert (mirror/"DineSync-backups"/"main"/snapshot["file"]).is_file()
        next_destination=root/"second-drive";next_destination.mkdir()
        os.environ["DINESYNC_BACKUP_MIRROR_DIR"]=str(next_destination)
        assert backup.mirror_status("main")["status"]=="pending"
        backup.run_due()
        assert backup.mirror_status("main")["status"]=="verified"
        checks+=2
        os.environ["DINESYNC_BACKUP_MIRROR_DIR"]=str(root/"missing-drive")
        snapshot=await call("POST","/backups",role="ADMIN")
        assert snapshot["verified"] and snapshot["mirror"]["status"]=="failed"
        assert (await call("GET","/backups",role="ADMIN"))["mirror"]["status"]=="failed"
        os.environ.pop("DINESYNC_BACKUP_MIRROR_DIR")
        # Keep backing up other restaurants when one database/disk has failed.
        from unittest.mock import patch
        visited=[]
        original_snapshot=backup.snapshot
        def isolated_failure(slug,factory):
            visited.append(slug)
            if slug=="main": raise OSError("Simulated disk failure")
            return original_snapshot(slug,factory)
        with patch.object(backup,"INTERVAL",0), patch.object(backup,"snapshot",isolated_failure), patch.object(backup.logging,"exception") as logged:
            backup.run_due()
            assert logged.called and "main" in visited and slug in visited
        checks+=1

    # An existing old database is upgraded without losing its rows; repeated startup is safe.
    legacy=create_engine("sqlite:///"+(root/"legacy.db").as_posix())
    with legacy.begin() as conn:
        for table in ["menu_items","orders","restaurant_config"]:
            conn.execute(text(f"CREATE TABLE {table} (id INTEGER PRIMARY KEY, name TEXT)"))
            conn.execute(text(f"INSERT INTO {table} (id,name) VALUES (1,'Keep me')"))
    apply(legacy);apply(legacy)
    with legacy.connect() as conn:
        assert conn.execute(text("SELECT name,name_ur FROM menu_items")).one()==("Keep me","")
        assert conn.execute(text("SELECT loyalty_enabled FROM restaurant_config")).scalar()==0
    import sqlite3
    from contextlib import closing
    preserved=next((root/"backups"/"before-upgrade").glob("legacy-*.db"))
    with closing(sqlite3.connect(preserved)) as original:
        assert original.execute("SELECT name FROM menu_items").fetchone()[0]=="Keep me"
        assert 'name_ur' not in {row[1] for row in original.execute("PRAGMA table_info(menu_items)")}
    legacy.dispose();checks+=3
    print(f"PASS ({DATABASE_KIND}): {checks} growth checks, including concurrent rewards, refunds, tenant isolation, consent, timing, backup failure and repeatable migrations")

if __name__=="__main__":
    try:
        with asyncio.Runner(loop_factory=InProcessLoop if sys.platform=="win32" else None) as runner: runner.run(run())
    finally:
        main.shutdown_event();tenancy.dispose_all();TEST_ROOT.cleanup()
