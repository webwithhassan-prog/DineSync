from contextlib import closing
"""Run all integration checks against fresh temporary restaurant databases.

The in-process ASGI transport exercises routing, middleware, validation and JSON
responses without opening network sockets. Windows uses a polling selector solely
for this test runner because the restricted host cannot create asyncio's socketpair.
"""
import asyncio
import hashlib
from datetime import datetime
import faulthandler
faulthandler.dump_traceback_later(30, repeat=False)
import os
from pathlib import Path
import selectors
import sqlite3
import sys
import tempfile
import time

if hasattr(sys.stdout, "reconfigure"): sys.stdout.reconfigure(encoding="utf-8")
TEST_ROOT = tempfile.TemporaryDirectory(prefix="integration-", dir=Path(__file__).parent)
import test_support
DATABASE_KIND = test_support.configure(Path(TEST_ROOT.name))
os.environ["DINESYNC_DATA_DIR"] = str(Path(TEST_ROOT.name, "restaurants"))
os.environ["DINESYNC_BACKUP_DIR"] = str(Path(TEST_ROOT.name, "backups"))
os.environ["DINESYNC_BACKUPS"] = "0"
os.environ["DINESYNC_BACKUP_MIRROR_DIR"] = ""
os.environ["DINESYNC_DEMO_DATA"] = "1"
import httpx
import main
import migrations
import models
import security
import tenancy
from database import SessionLocal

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
async def run_tests():
    global checks
    main.startup_event()
    encoded = security.hash_password("Strong-test-password-123")
    with SessionLocal() as db:
        for role in security.ROLES:
            db.add(security.StaffAccount(username=role.lower(), name=role, role=role, password_hash=encoded))
        db.commit()
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://test") as client:
        async def call(method, path, status=200, role=None, tenant="main", guest=None, **kwargs):
            global checks
            headers = {"X-Restaurant": tenant}
            if role: headers["Authorization"] = "Bearer " + tokens[role]
            if guest: headers["X-Guest-Token"] = guest
            response = await client.request(method, path, headers=headers, **kwargs)
            assert response.status_code == status, f"{method} {path}: expected {status}, got {response.status_code}: {response.text}"
            checks += 1
            return response.json()
        tokens = {}
        for role in security.ROLES:
            result = await call("POST", "/auth/login", json={"username": role.lower(), "password": "Strong-test-password-123"})
            tokens[role] = result["token"]
        await call("POST", "/auth/login", 401, json={"username": "admin", "password": "wrong"})
        await call("GET", "/state", 401)
        denied = await client.get('/state', headers={'Origin':'http://localhost:5173'})
        assert denied.status_code == 401 and denied.headers['access-control-allow-origin'] == 'http://localhost:5173'
        preflight = await client.options('/state', headers={'Origin':'http://localhost:5173','Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'authorization,x-restaurant'})
        assert preflight.status_code == 200
        checks += 2
        await call("GET", "/developer/overview", 403, role="WAITER")
        await call("GET", "/receipts", 403, role="KITCHEN")
        await call("POST", "/menu", 403, role="WAITER", json={})
        await call("GET", "/auth/me", role="ADMIN")
        public = await call("GET", "/public/state?table_number=2")
        assert not public["active_orders"] and "active_pin" not in public["tables"][0]
        await call("POST", "/tables/2/alert", 403, json={"alert_type":"NEEDS_WAITER"})
        await call("POST", "/tables/2/orders", 403, json={"ordered_by":"WAITER", "items":[{"item_id":1,"name":"fake","price":0,"qty":1}]})
        await call("POST", "/tables", role="ADMIN", json={"table_number":91, "capacity":4})
        opened = await call("POST", "/tables/91/open", role="WAITER")
        session_id, pin = opened["session"]["id"], opened["active_pin"]
        assert len(pin)==4
        joined = await call("POST", "/tables/91/verify-pin", json={"pin":pin})
        guest = joined["guest_token"]
        await call("POST", "/tables/91/verify-pin", 403, json={"pin":"wrong"})
        # QR alone works while the table is open; the owner can also require the code.
        qr91 = (await call("GET", "/tables/91/qr-token", role="ADMIN"))["qr_token"]
        assert (await call("GET", "/public/state?table_number=91"))["config"]["require_table_code"] is False
        assert (await call("POST", "/tables/91/verify-pin", json={"qr_token": qr91}))["guest_token"]
        await call("POST", "/tables/91/verify-pin", 403, json={"qr_token": "not-this-table"})
        qr1 = (await call("GET", "/tables/1/qr-token", role="ADMIN"))["qr_token"]
        unopened = await client.post("/tables/1/verify-pin", headers={"X-Restaurant": "main"}, json={"qr_token": qr1})
        assert unopened.status_code == 403 and "not open yet" in unopened.text
        checks += 1
        # Keep me signed in: 30 days when ticked, 8 hours otherwise.
        for remember, hours in ((True, 720), (False, 8)):
            signed = await client.post("/auth/login", headers={"X-Restaurant": "main"}, json={"username": "waiter", "password": "Strong-test-password-123", "remember": remember})
            assert signed.status_code == 200 and signed.json()["remembered"] is remember, signed.text
            with SessionLocal() as check_db:
                row = check_db.get(security.AccessSession, hashlib.sha256(signed.json()["token"].encode()).hexdigest())
                left = (row.expires_at - datetime.utcnow()).total_seconds() / 3600
            assert hours - 1 < left <= hours
            checks += 1
        # Owner setting: guests may open a free table by scanning its QR. Off by default; owner only.
        assert (await call("GET", "/config", role="ADMIN"))["guest_can_open_table"] is False
        await call("PATCH", "/config/preferences", 403, role="WAITER", json={"guest_can_open_table": True})
        qr5 = (await call("GET", "/tables/5/qr-token", role="ADMIN"))["qr_token"]
        await call("PATCH", "/config/preferences", role="ADMIN", json={"guest_can_open_table": True, "require_table_code": True})
        await call("POST", "/tables/5/verify-pin", 403, json={"qr_token": qr5})  # a required code still wins
        prefs = await call("PATCH", "/config/preferences", role="ADMIN", json={"require_table_code": False})
        assert prefs["guest_can_open_table"] is True and prefs["require_table_code"] is False and prefs["simple_mode"] is True, "One switch must not change the others"
        await call("POST", "/tables/5/verify-pin", 403, json={"qr_token": "not-this-table"})
        assert (await call("POST", "/tables/5/verify-pin", json={"qr_token": qr5}))["guest_token"]
        assert (await call("GET", "/public/state?table_number=5"))["config"]["guest_can_open_table"] is True
        assert any(t["table_number"] == 5 and t["status"] == "OCCUPIED" for t in (await call("GET", "/state", role="WAITER"))["tables"])
        await call("PATCH", "/config/preferences", role="ADMIN", json={"guest_can_open_table": False})
        # Replacing a table's QR makes old printed cards stop working; only the owner may do it.
        await call("POST", "/tables/91/qr-token/replace", 403, role="WAITER")
        replaced = (await call("POST", "/tables/91/qr-token/replace", role="ADMIN"))["qr_token"]
        assert replaced != qr91
        await call("POST", "/tables/91/verify-pin", 403, json={"qr_token": qr91})
        assert (await call("POST", "/tables/91/verify-pin", json={"qr_token": replaced}))["guest_token"]
        qr91 = replaced
        # Card details for printed QR cards.
        await call("GET", "/print-settings", 403, role="WAITER")
        await call("PUT", "/print-settings", 403, role="WAITER", json={"style": "mono"})
        assert (await call("GET", "/print-settings", role="ADMIN"))["style"] == "forest"
        tiny_png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
        cards = await call("PUT", "/print-settings", role="ADMIN", json={"style": "classic", "wifi_name": "  Guest   WiFi ", "note": "Free refills", "logo": tiny_png})
        assert cards["wifi_name"] == "Guest WiFi" and cards["logo"] == tiny_png and cards["style"] == "classic"
        await call("PUT", "/print-settings", 422, role="ADMIN", json={"logo": "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="})
        await call("PUT", "/print-settings", 422, role="ADMIN", json={"logo": "data:image/png;base64,bm90IGEgcG5n"})
        await call("PUT", "/print-settings", 422, role="ADMIN", json={"style": "neon"})
        assert (await call("GET", "/print-settings", role="ADMIN"))["note"] == "Free refills"
        checks += 1
        # Guest menu design: only the owner changes it, and guests receive it with the menu.
        await call("GET", "/menu-design", 403, role="WAITER")
        await call("PUT", "/menu-design", 403, role="WAITER", json={"theme": "ocean"})
        assert (await call("GET", "/menu-design", role="ADMIN"))["theme"] == "garden"
        look = await call("PUT", "/menu-design", role="ADMIN", json={"theme": "charcoal", "layout": "list", "headline": "  Fresh   from the grill ", "featured": [5, 5, 3], "badges": {"5": "chef"}, "category_order": ["Drinks"]})
        assert look["headline"] == "Fresh from the grill" and look["featured"] == [5, 3] and look["badges"] == {"5": "chef"}
        await call("PUT", "/menu-design", 422, role="ADMIN", json={"theme": "neon"})
        await call("PUT", "/menu-design", 422, role="ADMIN", json={"badges": {"5": "spicy"}})
        await call("PUT", "/menu-design", 422, role="ADMIN", json={"featured": [1, 2, 3, 4, 5, 6, 7]})
        shown = (await call("GET", "/public/state?table_number=2"))["config"]["menu_design"]
        assert shown["theme"] == "charcoal" and shown["layout"] == "list" and shown["category_order"] == ["Drinks"]
        # Printed menu settings.
        await call("GET", "/menu-print-settings", 403, role="WAITER")
        assert (await call("GET", "/menu-print-settings", role="ADMIN"))["format"] == "full"
        printed = await call("PUT", "/menu-print-settings", role="ADMIN", json={"format": "board", "specials": [1, 2], "price_prefix": "Rs", "footer_ur": "شکریہ"})
        assert printed["format"] == "board" and printed["price_prefix"] == "Rs" and printed["footer_ur"] == "شکریہ"
        await call("PUT", "/menu-print-settings", 422, role="ADMIN", json={"columns": 3})
        await call("PUT", "/menu-print-settings", 422, role="ADMIN", json={"specials": [1, 2, 3, 4, 5]})
        checks += 2
        saved = await call("GET", "/config", role="ADMIN")
        rates = {key: saved[key] for key in ("cash_tax_rate", "card_tax_rate", "service_charge_rate")}
        await call("PATCH", "/config/tax", role="ADMIN", json={**rates, "require_table_code": True})
        await call("POST", "/tables/91/verify-pin", 403, json={"qr_token": qr91})
        await call("POST", "/tables/91/verify-pin", json={"qr_token": qr91, "pin": pin})
        await call("PATCH", "/config/tax", role="ADMIN", json=rates)
        assert (await call("GET", "/config", role="ADMIN"))["require_table_code"] is True, "Saving tax rates alone must not switch the table code off"
        await call("PATCH", "/config/tax", 403, role="WAITER", json={**rates, "require_table_code": False})
        await call("PATCH", "/config/tax", role="ADMIN", json={**rates, "require_table_code": False})
        menu = await call("POST", "/menu", role="ADMIN", json={"name":"Test dish", "category":"Tests", "price":100.25, "image_url":"", "stock_count":5, "modifiers":[]})
        dish = menu["item"]
        line = {"item_id":dish["id"], "name":"Fake price", "price":0, "qty":1}
        for qty in (0, -1, 1.5):
            await call("POST", "/tables/91/orders", 422, guest=guest, json={"items":[{**line,"qty":qty}]})
        await call("POST", "/tables/91/orders", 422, guest=guest, json={"items":[]})
        await call("POST", "/tables/91/orders", 409, guest=guest, json={"items":[line,{**line,"qty":5}]})
        state = await call("GET", "/state", role="ADMIN")
        assert next(x for x in state["menu_items"] if x["id"]==dish["id"])["stock_count"]==5
        await call("POST", "/tables/91/orders", 403, json={"pin":pin,"items":[line]})
        payload = {"request_id":"order-repeat-check-123", "items":[line]}
        first = await call("POST", "/tables/91/orders", guest=guest, json=payload)
        again = await call("POST", "/tables/91/orders", guest=guest, json=payload)
        assert first["order"]["id"]==again["order"]["id"] and first["order"]["round_total"]==100.25
        assert first["order"]["items"][0]["name"]=="Test dish"
        assert first["order"]["items"][0]["note"]==""
        await call("POST", "/tables/91/orders", 409, guest=guest, json={**payload,"items":[{**line,"qty":2}]})
        other = await call("GET", "/public/state?table_number=2", guest=guest)
        assert not other["active_orders"]
        mine = await call("GET", "/public/state?table_number=91", guest=guest)
        assert len(mine["active_orders"])==1
        await call("POST", "/tables/91/alert", guest=guest, json={"alert_type":"NEEDS_WATER"})
        checkout={"expected_session_id":session_id,"payment_method":"CASH"}
        await call("POST", "/tables/91/checkout", 409, role="ADMIN", json=checkout)
        order_id=first["order"]["id"]
        await call("PATCH", f"/orders/{order_id}/status", role="KITCHEN", json={"status":"COOKING"})
        await call("PATCH", f"/orders/{order_id}/status", 409, role="KITCHEN", json={"status":"PENDING"})
        await call("PATCH", f"/orders/{order_id}/status", role="KITCHEN", json={"status":"READY"})
        await call("PATCH", "/config/tax", role="ADMIN", json={"cash_tax_rate":5,"card_tax_rate":10,"service_charge_rate":2})
        await call("PATCH", "/config/tax", 422, role="ADMIN", json={"cash_tax_rate":-1,"card_tax_rate":10})
        settled=await call("POST", "/tables/91/checkout", role="ADMIN", json=checkout)
        assert settled["receipt"]["subtotal"]==100.25 and settled["receipt"]["tax_amount"]==5.01 and settled["receipt"]["service_charge_amount"]==2.01 and settled["receipt"]["total_amount"]==107.27
        repeat=await call("POST", "/tables/91/checkout", role="ADMIN", json=checkout)
        assert repeat["receipt"]["receipt_id"]==settled["receipt"]["receipt_id"]
        public=await call("GET", "/public/state?table_number=91", guest=guest)
        assert public["receipt"]["total_amount"]==107.27
        await call("POST", "/public/feedback", guest=guest, json={"rating":5,"comment":"Lovely meal"})
        await call("POST", "/public/feedback", guest=guest, json={"rating":5,"comment":"Lovely meal"})
        assert len(await call("GET", "/feedback", role="ADMIN"))==1
        receipts=await call("GET", "/receipts", role="ADMIN")
        rid=receipts[0]["id"]
        refund={"request_id":"refund-repeat-check-123", "amount":7.27,"reason":"Test refund"}
        await call("POST", f"/receipts/{rid}/refund", role="ADMIN", json=refund)
        await call("POST", f"/receipts/{rid}/refund", role="ADMIN", json=refund)
        assert len(await call("GET", "/refunds", role="ADMIN"))==1
        await call("POST", f"/receipts/{rid}/refund",409,role="ADMIN",json={**refund,"request_id":"refund-overflow-check","amount":101})
        # Replaying an old settlement must not close a new session.
        reopened = await call("POST", "/tables/91/open", role="WAITER")
        await call("POST", "/tables/91/checkout", role="ADMIN", json=checkout)
        with SessionLocal() as db:
            assert db.get(models.TableSession, reopened['session']['id']).is_open
        # Kitchen notes are cleaned up, don't change the price, and count as part of the order.
        noted = {"ordered_by":"WAITER", "request_id":"order-note-check-12345", "items":[{**line, "note":"  no onions,\n less\tspicy  "}]}
        with_note = await call("POST", "/tables/91/orders", role="WAITER", json=noted)
        assert with_note["order"]["items"][0]["note"]=="no onions, less spicy" and with_note["order"]["round_total"]==100.25
        assert (await call("POST", "/tables/91/orders", role="WAITER", json=noted))["order"]["id"]==with_note["order"]["id"]
        await call("POST", "/tables/91/orders", 409, role="WAITER", json={**noted, "items":[{**line, "note":"extra onions"}]})
        await call("POST", "/tables/91/orders", 422, role="WAITER", json={"ordered_by":"WAITER", "items":[{**line, "note":"x"*141}]})
        await call("POST", "/tables/91/alert",403,guest=guest,json={"alert_type":"NEEDS_WATER"})
        await call("DELETE", "/tables/91",409,role="ADMIN")
        await call("POST", "/staff",role="ADMIN",json={"username":"newwaiter","name":"New Waiter","role":"WAITER","password":"Strong-test-password-123"})
        created=await call("POST", "/auth/login",json={"username":"newwaiter","password":"Strong-test-password-123"})
        tokens["NEW"]=created["token"]
        await call("PATCH", "/staff/newwaiter",role="ADMIN",json={"active":False})
        await call("GET", "/state",401,role="NEW")
        tenant=await call("POST", "/developer/clients",role="DEVELOPER",json={"name":"Second restaurant","branch":"Test","owner_name":"Owner","owner_phone":""})
        assert tenant["monthly_fee_pkr"]==15000
        slug=f"restaurant-{tenant['id']}"
        await call("POST", f"/developer/switch-active-tenant/{tenant['id']}",role="DEVELOPER")
        second=await call("GET", "/state",role="DEVELOPER",tenant=slug)
        assert not second["menu_items"] and not second["active_orders"] and second["config"]["restaurant_name"]=="Second restaurant"
        await call("GET", "/state",401,role="ADMIN",tenant=slug)
        await call("GET", "/public/state?table_number=1",guest=guest,tenant=slug)
        await call("GET", "/state",404,role="DEVELOPER",tenant="../escape")
        await call("POST", "/staff",role="DEVELOPER",tenant=slug,json={"username":"owner2","name":"Owner 2","role":"ADMIN","password":"Strong-test-password-123"})
        second_login=await call("POST", "/auth/login",tenant=slug,json={"username":"owner2","password":"Strong-test-password-123"})
        tokens["SECOND"]=second_login["token"]
        await call("GET", "/state",role="SECOND",tenant=slug)
        await call("GET", "/state",401,role="SECOND")
        await call("GET", "/receipts",role="SECOND",tenant=slug)
        assert len(await call("GET", "/receipts",role="SECOND",tenant=slug))==0
        # Changing plan/status keeps the profile and tax settings.
        await call("PATCH", "/config/tax",role="SECOND",tenant=slug,json={"cash_tax_rate":7,"card_tax_rate":8,"service_charge_rate":2})
        await call("PATCH", f"/developer/clients/{tenant['id']}",role="DEVELOPER",json={"status":"SUSPENDED"})
        cfg=await call("GET", "/config",role="SECOND",tenant=slug)
        assert cfg['subscription_status']=='SUSPENDED' and cfg['cash_tax_rate']==7
        await call("PATCH", f"/developer/clients/{tenant['id']}",role="DEVELOPER",json={"status":"ACTIVE"})
        # A restaurant from the old Lite plan moves to the one package and still opens tables by QR alone.
        lite_db=tenancy.get_factory(slug)
        with lite_db() as db:
            db.query(models.RestaurantConfig).first().subscription_tier="LITE"; db.commit()
        migrations.apply(lite_db.kw["bind"])
        with lite_db() as db: assert db.query(models.RestaurantConfig).first().subscription_tier=="ENTERPRISE"
        assert (await call("GET", "/config",role="SECOND",tenant=slug))["guest_can_open_table"] is True
        qr=await call("GET", "/tables/1/qr-token",role="SECOND",tenant=slug)
        await call("POST", "/tables/1/verify-pin",403,tenant=slug,json={"qr_token":"not-the-table-key"})
        lite=await call("POST", "/tables/1/verify-pin",tenant=slug,json={"qr_token":qr['qr_token']})
        visible=await call("GET", "/public/state?table_number=1",tenant=slug,guest=lite['guest_token'])
        assert visible['guest_verified'] and len(visible['active_sessions'])==1
        await call("GET", "/public/state?table_number=91",guest=lite['guest_token'])
        # Two independent orders compete for the last portion; exactly one wins.
        limited=await call("POST", "/menu",role="SECOND",tenant=slug,json={"name":"Last portion","category":"Tests","price":50,"image_url":"","stock_count":1})
        async def competing_order(key):
            return await client.post('/tables/1/orders',headers={'X-Restaurant':slug,'X-Guest-Token':lite['guest_token']},json={'request_id':key,'items':[{'item_id':limited['item']['id'],'name':'Last portion','price':50,'qty':1}]})
        concurrent=await asyncio.gather(competing_order('last-portion-order-01'),competing_order('last-portion-order-02'))
        assert sorted(r.status_code for r in concurrent)==[200,409]
        checks+=1
        restocked=await call("POST", f"/menu/{limited['item']['id']}/restock",role="SECOND",tenant=slug,json={'qty':3})
        assert restocked['item']['stock_count']==3
        snap=await call("POST", "/backups",role="ADMIN")
        await call("POST", f"/backups/{snap['file']}/verify",role="ADMIN")
        assert snap["verified"]
        with closing(sqlite3.connect(Path(os.environ["DINESYNC_BACKUP_DIR"],"main",snap["file"]))) as restored:
            assert restored.execute("SELECT COUNT(*) FROM receipt_records").fetchone()[0]==1
        import backup
        backup.run_due()
        assert backup.inventory(slug)
        before=len(backup.inventory(slug)); backup.run_due(); assert len(backup.inventory(slug))==before
        checks+=1
        await call("GET", "/audit",role="ADMIN")
        # Bad plan, status, fee and name values are rejected.
        tid = tenant['id']
        for bad in ({"status":"DELETED"}, {"monthly_fee_pkr":-1}, {"name":"   "}, {"owner_phone":"9"*41}):
            await call("PUT", f"/developer/clients/{tid}", 422, role="DEVELOPER", json=bad)
        assert (await call("PUT", f"/developer/clients/{tid}", role="DEVELOPER", json={"status":"active"}))["status"]=="ACTIVE"
        await call("PATCH", f"/developer/clients/{tid}", 422, role="DEVELOPER", json={"name":"Renamed"})
        await call("PATCH", f"/developer/clients/{tid}", 422, role="DEVELOPER", json={})
        await call("POST", "/developer/clients", 422, role="DEVELOPER", json={"name":"Bad fee","monthly_fee_pkr":-100})
        # Table codes are four digits; table status must be a known value.
        for bad in ({"active_pin":"12"}, {"active_pin":"abcd"}, {"active_pin":""}, {"status":"WEIRD"}, {"section":""}, {"pos_x":-1}):
            await call("PUT", "/tables/3", 422, role="ADMIN", json=bad)
        assert (await call("PUT", "/tables/3", role="ADMIN", json={"active_pin":"4821","capacity":6}))["active_pin"]=="4821"
        # Clearing a request on a free table leaves it free.
        await call("POST", "/tables/3/clear-alert", role="WAITER")
        assert next(t for t in (await call("GET", "/state", role="ADMIN"))["tables"] if t["table_number"]==3)["status"]=="FREE"
        # Saving tax rates without a service charge keeps the old one.
        await call("PATCH", "/config/tax", role="ADMIN", json={"cash_tax_rate":5,"card_tax_rate":16,"service_charge_rate":7})
        await call("PATCH", "/config/tax", role="ADMIN", json={"cash_tax_rate":5,"card_tax_rate":16})
        assert (await call("GET", "/config", role="ADMIN"))["service_charge_rate"]==7
        # Spam orders: guest limits, approval of large orders, cancelling and blocking a table.
        PASSWORD = "Strong-test-password-123"
        await call("POST", "/tables", role="ADMIN", json={"table_number":92, "capacity":4, "section":"Tests"})
        opened92 = await call("POST", "/tables/92/open", role="WAITER")
        visit92 = opened92["session"]["id"]
        with SessionLocal() as db:
            guest92 = security.guest_access(visit92, db); db.commit()
        dishes = [(await call("POST", "/menu", role="ADMIN", json={"name":f"Limit dish {n}", "category":"Tests", "price":price, "image_url":"", "stock_count":stock, "modifiers":[]}))["item"]["id"]
                  for n, (price, stock) in enumerate([(100, 500), (100, 500), (100, 500), (100, 500), (6000, 2)])]
        def lines(*wanted): return {"items":[{"item_id":dishes[i], "name":"x", "price":0, "qty":qty} for i, qty in wanted]}
        async def dish(i): return next(x for x in (await call("GET", "/state", role="ADMIN"))["menu_items"] if x["id"]==dishes[i])
        async def visit(): return next(t for t in (await call("GET", "/state", role="ADMIN"))["tables"] if t["table_number"]==92)
        async def guest_order(status, *wanted, **extra): return await call("POST", "/tables/92/orders", status, guest=guest92, json={**lines(*wanted), **extra})
        await guest_order(409, (0, 11))
        await guest_order(409, (0, 6), (0, 5))  # the same dish on two lines still counts together
        await guest_order(409, (0, 10), (1, 10), (2, 10), (3, 1))
        assert (await dish(0))["stock_count"]==500
        shown = (await call("GET", "/public/state?table_number=92", guest=guest92))
        assert shown["config"]["guest_max_per_dish"]==10 and shown["config"]["guest_max_items"]==30 and shown["tables"][0]["guest_orders_blocked"] is False
        small = (await guest_order(200, (0, 10), (1, 10), (2, 10), request_id="limit-replay-check-1"))["order"]
        assert small["status"]=="PENDING"
        big = (await guest_order(200, (4, 2)))["order"]
        assert big["status"]=="NEEDS_APPROVAL" and (await dish(4))["is_available"] is False
        settle92 = {"expected_session_id":visit92, "payment_method":"CASH"}
        assert "waiting order" in (await call("POST", "/tables/92/checkout", 409, role="ADMIN", json=settle92))["detail"]
        await call("PATCH", f"/orders/{big['id']}/status", 409, role="KITCHEN", json={"status":"COOKING"})
        for action in ("approve", "cancel"):
            await call("POST", f"/orders/{big['id']}/{action}", 403, role="KITCHEN")
            await call("POST", f"/orders/{big['id']}/{action}", 401, guest=guest92)
        await call("POST", "/orders/999999/cancel", 404, role="WAITER")
        for _ in range(2):  # pressing twice returns the stock once
            assert (await call("POST", f"/orders/{big['id']}/cancel", role="WAITER"))["order"]["status"]=="CANCELLED"
        assert (await dish(4))["stock_count"]==2 and (await dish(4))["is_available"] is True
        assert (await visit())["active_session"]["subtotal"]==3000
        await call("POST", f"/orders/{big['id']}/approve", 409, role="WAITER")
        await call("PATCH", f"/orders/{big['id']}/status", 409, role="KITCHEN", json={"status":"COOKING"})
        approved = (await guest_order(200, (4, 2)))["order"]
        assert (await call("POST", f"/orders/{approved['id']}/approve", role="WAITER"))["order"]["status"]=="PENDING"
        # Three orders sent: the fourth waits, but a repeat of an accepted one still answers, and waiters are never limited.
        await guest_order(429, (0, 1))
        assert (await guest_order(200, (0, 10), (1, 10), (2, 10), request_id="limit-replay-check-1"))["order"]["id"]==small["id"]
        by_waiter = (await call("POST", "/tables/92/orders", role="WAITER", json={**lines((0, 150)), "ordered_by":"WAITER"}))["order"]
        assert by_waiter["status"]=="PENDING"
        await call("PATCH", "/config/preferences", 422, role="ADMIN", json={"guest_max_per_dish":0})
        await call("PATCH", "/config/preferences", 403, role="WAITER", json={"guest_max_orders":20})
        await call("PATCH", "/config/preferences", role="ADMIN", json={"guest_max_orders":20, "guest_max_per_dish":12, "approval_above":0})
        cfg = await call("GET", "/config", role="ADMIN")
        assert cfg["guest_max_orders"]==20 and cfg["guest_max_items"]==30 and cfg["simple_mode"] is not None
        assert (await guest_order(200, (0, 12), (1, 5)))["order"]["status"]=="PENDING"
        # Orders sent at the same moment are still counted one by one.
        await call("PATCH", "/config/preferences", role="ADMIN", json={"guest_max_orders":5})
        burst = await asyncio.gather(*(client.post("/tables/92/orders", headers={"X-Restaurant":"main", "X-Guest-Token":guest92}, json=lines((0, 1))) for _ in range(4)))
        assert sorted(r.status_code for r in burst)==[200, 429, 429, 429], [r.status_code for r in burst]
        checks += 1
        await call("PATCH", "/config/preferences", role="ADMIN", json={"guest_max_orders":60})
        await call("POST", "/tables/92/block", 403, role="KITCHEN", json={"blocked":True})
        await call("POST", "/tables/92/block", 401, guest=guest92, json={"blocked":False})
        await call("POST", "/tables/92/block", role="WAITER", json={"blocked":True})
        assert (await visit())["guest_orders_blocked"] is True
        await guest_order(409, (0, 1))
        await call("POST", "/tables/92/orders", role="WAITER", json={**lines((0, 1)), "ordered_by":"WAITER"})
        await call("POST", "/tables/92/block", role="WAITER", json={"blocked":False})
        await guest_order(200, (0, 1))
        # Cooking has started: too late to cancel. Cancelled orders stay off the bill, the receipt and the day's totals.
        open_orders = [o for o in (await visit())["active_session"]["orders"] if o["status"]=="PENDING"]
        await call("POST", f"/orders/{open_orders[0]['id']}/cancel", role="ADMIN")
        for order in open_orders[1:]:
            for step in ("COOKING", "READY"): await call("PATCH", f"/orders/{order['id']}/status", role="KITCHEN", json={"status":step})
        await call("POST", f"/orders/{open_orders[1]['id']}/cancel", 409, role="ADMIN")
        expected = sum(o["round_total"] for o in open_orders[1:])
        bill = (await call("POST", "/tables/92/checkout", role="ADMIN", json=settle92))["receipt"]
        assert bill["subtotal"]==expected
        await call("POST", f"/orders/{open_orders[1]['id']}/cancel", 409, role="ADMIN")
        log = [(e["actor"], e["action"]) for e in await call("GET", "/audit", role="ADMIN")]
        for entry in (("waiter", "ORDER_CANCELLED"), ("waiter", "ORDER_APPROVED"), ("waiter", "GUEST_ORDERS_STOPPED"), ("admin", "ORDER_CANCELLED")): assert entry in log, entry

        # Sign-in codes: one shared site, and the same username may exist in every restaurant.
        third = await call("POST", "/developer/clients", role="DEVELOPER", json={"name":"Second restaurant"})
        third_slug = f"restaurant-{third['id']}"
        assert tenant["code"]=="secondrestaurant" and third["code"]=="secondrestaurant2"
        for bad in ("ab", "Has Space", "main", "restaurant-7", "x"*31):
            await call("PUT", f"/developer/clients/{third['id']}", 422, role="DEVELOPER", json={"code":bad})
        await call("PUT", f"/developer/clients/{third['id']}", 409, role="DEVELOPER", json={"code":"secondrestaurant"})
        assert (await call("PUT", f"/developer/clients/{third['id']}", role="DEVELOPER", json={"code":" KababHouse "}))["code"]=="kababhouse"
        assert await call("GET", "/public/restaurant", tenant=third_slug)=={"name":"Second restaurant", "code":"kababhouse"}
        assert (await call("GET", "/public/restaurant"))["code"]==""
        await call("POST", "/staff", role="DEVELOPER", tenant=third_slug, json={"username":"owner2", "name":"Another owner", "role":"ADMIN", "password":"Another-test-password-9"})
        # The typed code decides the restaurant, whatever link the device opened.
        signed = await call("POST", "/auth/login", tenant=slug, json={"restaurant":"KababHouse ", "username":"owner2", "password":"Another-test-password-9"})
        assert signed["restaurant"]==third_slug and signed["restaurant_code"]=="kababhouse"
        tokens["THIRD"] = signed["token"]
        assert (await call("GET", "/auth/me", role="THIRD", tenant=third_slug))["username"]=="owner2"
        await call("GET", "/state", 401, role="THIRD", tenant=slug)
        await call("POST", "/auth/login", 401, tenant=slug, json={"restaurant":"secondrestaurant", "username":"owner2", "password":"Another-test-password-9"})
        await call("POST", "/auth/login", 404, tenant=slug, json={"restaurant":"nosuchplace", "username":"owner2", "password":PASSWORD})
        assert (await call("POST", "/auth/login", tenant=slug, json={"restaurant":"main", "username":"admin", "password":PASSWORD}))["restaurant"]=="main"
        # Changing your own password: the old one is needed, other devices are signed out, this one is not.
        other = await call("POST", "/auth/login", tenant=slug, json={"restaurant":"main", "username":"kitchen", "password":PASSWORD})
        tokens["OTHER_DEVICE"] = other["token"]
        await call("POST", "/auth/password", 401, json={"current_password":PASSWORD, "new_password":"Changed-test-password-5"})
        await call("POST", "/auth/password", 403, role="KITCHEN", json={"current_password":"wrong", "new_password":"Changed-test-password-5"})
        await call("POST", "/auth/password", 422, role="KITCHEN", json={"current_password":PASSWORD, "new_password":"short"})
        await call("POST", "/auth/password", role="KITCHEN", json={"current_password":PASSWORD, "new_password":"Changed-test-password-5"})
        await call("GET", "/state", role="KITCHEN")
        await call("GET", "/state", 401, role="OTHER_DEVICE")
        # The platform owner's password lives in the main restaurant even while another one is open.
        await call("POST", "/auth/password", role="DEVELOPER", tenant=slug, json={"current_password":PASSWORD, "new_password":"Changed-test-password-6"})
        with SessionLocal() as db:
            assert security.verify_password("Changed-test-password-6", db.get(security.StaffAccount, "developer").password_hash)
            assert security.verify_password("Changed-test-password-5", db.get(security.StaffAccount, "kitchen").password_hash)
        # Five wrong passwords lock that account for this connection only; the right one does not get through.
        wrong = {"restaurant":"kababhouse", "username":"owner2", "password":"wrong"}
        for _ in range(5): await call("POST", "/auth/login", 401, tenant=third_slug, json=wrong)
        locked = await call("POST", "/auth/login", 429, tenant=third_slug, json={**wrong, "password":"Another-test-password-9"})
        assert "5 minutes" in locked["detail"]
        await call("GET", "/auth/me", role="THIRD", tenant=third_slug)  # already signed in: not affected
        with tenancy.get_factory(third_slug)() as db:
            assert security.authenticate("owner2", "Another-test-password-9", db, connection="another-connection")["token"]
        checks += 1
        await call("POST", "/auth/logout",role="WAITER")
        await call("GET", "/state",401,role="WAITER")
        # Persistent throttle applies even with fresh connections.
        for _ in range(12):
            response=await client.post('/auth/login',json={"username":"absent","password":"bad"})
        assert response.status_code==429
        checks+=1
        print(f"PASS ({DATABASE_KIND}): {checks} API integration checks, including tenant isolation, auth, billing, stock, feedback, refund replay and backup restore")

if __name__ == "__main__":
    try:
        with asyncio.Runner(loop_factory=InProcessLoop if sys.platform == "win32" else None) as runner:
            runner.run(run_tests())
    finally:
        main.shutdown_event()
        tenancy.dispose_all()
        TEST_ROOT.cleanup()
        faulthandler.cancel_dump_traceback_later()
