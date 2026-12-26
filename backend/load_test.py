"""Busy-evening load test against a running DineSync API.

Simulates many tables at once: guests scan, browse, join, order (sometimes twice),
call the waiter and ask for the bill, while the kitchen moves orders along, the
floor and cashier screens keep refreshing, and the cashier settles each table.
Every staff screen also holds a live update connection (/ws).

Use only against a throwaway database. Example:
  python load_test.py --api http://localhost:8010 --tables 20 --password <test password>
"""
import argparse
import asyncio
import json
import random
import statistics
import sys
import time
import uuid

import httpx
import websockets

if hasattr(sys.stdout, "reconfigure"): sys.stdout.reconfigure(encoding="utf-8")

timings = {}
errors = []
counts = {"orders": 0, "settled": 0, "ws_messages": 0}


def note(name, started, response=None, expect=(200,)):
    timings.setdefault(name, []).append((time.perf_counter() - started) * 1000)
    if response is not None and response.status_code not in expect:
        errors.append(f"{name}: {response.status_code} {response.text[:160]}")
        return False
    return True


async def call(client, name, method, path, expect=(200,), **kw):
    started = time.perf_counter()
    try:
        response = await client.request(method, path, **kw)
    except Exception as exc:  # network failure or timeout
        timings.setdefault(name, []).append((time.perf_counter() - started) * 1000)
        errors.append(f"{name}: {type(exc).__name__} {exc}")
        return None
    note(name, started, response, expect)
    return response


async def staff_login(client, username, password, slug):
    r = await call(client, "staff sign-in", "POST", "/auth/login", json={"username": username, "password": password}, headers={"X-Restaurant": slug})
    return {"X-Restaurant": slug, "Authorization": "Bearer " + r.json()["token"]}


async def live_updates(api, slug, stop):
    url = api.replace("http", "ws", 1) + f"/ws?restaurant={slug}"
    try:
        async with websockets.connect(url, open_timeout=15) as ws:
            while not stop.is_set():
                try:
                    await asyncio.wait_for(ws.recv(), timeout=1)
                    counts["ws_messages"] += 1
                except asyncio.TimeoutError:
                    pass
    except Exception as exc:
        errors.append(f"live updates: {type(exc).__name__} {exc}")


async def guest_phone(api, slug, table, qr_token, menu, phone_no, join_lock):
    """One guest phone at a table."""
    h = {"X-Restaurant": slug}
    async with httpx.AsyncClient(base_url=api, timeout=30) as c:
        await asyncio.sleep(random.uniform(0, 2))
        await call(c, "guest opens menu", "GET", f"/public/state?table_number={table}", headers=h)
        # The first phone at the table starts the visit; the others join it.
        async with join_lock:
            r = await call(c, "guest joins table", "POST", f"/tables/{table}/verify-pin", json={"qr_token": qr_token}, headers=h)
        if not r or r.status_code != 200: return None
        g = {**h, "X-Guest-Token": r.json()["guest_token"]}
        await call(c, "guest analytics", "POST", "/public/journey", expect=(200, 204, 429), headers=h,
                   json={"journey_id": uuid.uuid4().hex + uuid.uuid4().hex[:8], "table_number": table, "event": "view", "consent": True})
        rounds = random.choice([1, 1, 2])
        for _ in range(rounds):
            await asyncio.sleep(random.uniform(0.5, 3))
            picks = random.sample(menu, k=min(len(menu), random.randint(1, 3)))
            items = [{"item_id": m["id"], "name": m["name"], "price": m["price"], "qty": random.randint(1, 2),
                      "modifiers": (random.sample(m["modifiers"], 1) if m.get("modifiers") and random.random() < 0.4 else []), "note": random.choice(["", "", "Less spicy"])} for m in picks]
            r = await call(c, "guest places order", "POST", f"/tables/{table}/orders", headers=g,
                           json={"ordered_by": "GUEST", "request_id": uuid.uuid4().hex, "items": items})
            if r and r.status_code == 200: counts["orders"] += 1
            await call(c, "guest refreshes", "GET", f"/public/state?table_number={table}", headers=g)
        if phone_no == 0:
            await call(c, "guest calls waiter", "POST", f"/tables/{table}/alert", headers=g, json={"alert_type": "NEEDS_WAITER"})
        return g


async def table_visit(api, slug, table, qr_token, menu, staff, phones):
    lock = asyncio.Lock()
    results = await asyncio.gather(*(guest_phone(api, slug, table, qr_token, menu, i, lock) for i in range(phones)))
    async with httpx.AsyncClient(base_url=api, timeout=30) as c:
        await asyncio.sleep(random.uniform(2, 5))
        if results[0]:
            await call(c, "guest asks for bill", "POST", f"/tables/{table}/alert", headers=results[0], json={"alert_type": "BILL_REQUESTED"})
        await asyncio.sleep(random.uniform(1, 3))
        r = await call(c, "cashier opens table", "GET", f"/tables/{table}/session", headers=staff["ADMIN"])
        session = r.json().get("session") if r and r.status_code == 200 else None
        session_id = (session or {}).get("id") or (r.json().get("id") if r and r.status_code == 200 else None)
        if not session_id:
            errors.append(f"table {table}: no open visit to settle")
            return
        # Checkout is refused until the kitchen has served every order; wait like a cashier would.
        payment = random.choice(["CASH", "CARD"])
        for _ in range(180):
            started = time.perf_counter()
            r = await c.post(f"/tables/{table}/checkout", headers=staff["ADMIN"], json={"expected_session_id": session_id, "payment_method": payment})
            if r.status_code == 409 and "kitchen" in r.text:
                await asyncio.sleep(1)
                continue
            if note("cashier settles bill", started, r): counts["settled"] += 1
            break
        else:
            errors.append(f"table {table}: kitchen never finished")


async def kitchen(api, staff, stop):
    async with httpx.AsyncClient(base_url=api, timeout=30) as c:
        while not stop.is_set():
            r = await call(c, "kitchen screen refresh", "GET", "/state", headers=staff["KITCHEN"])
            if r and r.status_code == 200:
                for order in sorted((o for o in r.json().get("active_orders", []) if o["status"] != "SERVED"), key=lambda o: o["id"]):
                    nxt = {"PENDING": "COOKING", "COOKING": "READY", "READY": "SERVED"}.get(order["status"])
                    if nxt:
                        await call(c, "kitchen moves order", "PATCH", f"/orders/{order['id']}/status", expect=(200, 409),
                                   headers=staff["KITCHEN"], json={"status": nxt})
            await asyncio.sleep(0.5)


async def screen_refresher(api, headers, name, stop, every):
    async with httpx.AsyncClient(base_url=api, timeout=30) as c:
        while not stop.is_set():
            await call(c, name, "GET", "/state", headers=headers)
            await asyncio.sleep(every)


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default="http://localhost:8010")
    ap.add_argument("--slug", default="main")
    ap.add_argument("--tables", type=int, default=20)
    ap.add_argument("--phones", type=int, default=2, help="guest phones per table")
    ap.add_argument("--password", required=True)
    ap.add_argument("--prefix", default="load", help="staff usernames: <prefix>admin, <prefix>kitchen, <prefix>waiter")
    a = ap.parse_args()
    async with httpx.AsyncClient(base_url=a.api, timeout=30) as c:
        staff = {role: await staff_login(c, a.prefix + role.lower(), a.password, a.slug) for role in ("ADMIN", "KITCHEN", "WAITER")}
        # This test sends more orders per table than the spam limits allow, so lift them for its restaurant.
        (await c.patch("/config/preferences", headers=staff["ADMIN"], json={"guest_max_orders": 60, "approval_above": 0})).raise_for_status()
        state = (await c.get("/state", headers=staff["ADMIN"])).json()
        menu = [m for m in state["menu_items"] if m["is_available"] and m["stock_count"] > 50]
        if not menu: sys.exit("No dishes with stock to order.")
        tables = sorted(t["table_number"] for t in state["tables"])[: a.tables]
        if len(tables) < a.tables: sys.exit(f"Only {len(tables)} tables exist; add more first.")
        tokens = {}
        for t in tables:
            tokens[t] = (await c.get(f"/tables/{t}/qr-token", headers=staff["ADMIN"])).json()["qr_token"]
            await c.post(f"/tables/{t}/open", headers=staff["WAITER"])
    stop = asyncio.Event()
    background = [asyncio.create_task(live_updates(a.api, a.slug, stop)) for _ in range(4)]
    background += [asyncio.create_task(kitchen(a.api, staff, stop)),
                   asyncio.create_task(screen_refresher(a.api, staff["WAITER"], "floor screen refresh", stop, 2)),
                   asyncio.create_task(screen_refresher(a.api, staff["ADMIN"], "cashier screen refresh", stop, 2))]
    started = time.perf_counter()
    await asyncio.gather(*(table_visit(a.api, a.slug, t, tokens[t], menu, staff, a.phones) for t in tables))
    elapsed = time.perf_counter() - started
    stop.set()
    await asyncio.gather(*background)
    print(f"\n{a.tables} tables x {a.phones} phones = {a.tables * a.phones} guests at once, plus kitchen, floor and cashier screens")
    print(f"Finished in {elapsed:.1f}s. Orders placed: {counts['orders']}. Tables settled: {counts['settled']}/{a.tables}. Live updates received: {counts['ws_messages']}")
    print(f"\n{'Action':28} {'count':>6} {'median ms':>10} {'95% ms':>8} {'slowest':>8}")
    for name, values in sorted(timings.items()):
        values.sort()
        p95 = values[min(len(values) - 1, int(len(values) * 0.95))]
        print(f"{name:28} {len(values):6} {statistics.median(values):10.0f} {p95:8.0f} {values[-1]:8.0f}")
    print(f"\nProblems: {len(errors)}")
    for line in sorted(set(errors))[:25]: print("  " + line)
    sys.exit(1 if errors else 0)

if __name__ == "__main__":
    asyncio.run(main())
