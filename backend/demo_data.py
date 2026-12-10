"""Rebuild the main restaurant as a polished demo for presentations.

Run with the app stopped:
    .\\backend\\venv\\Scripts\\python.exe .\\backend\\demo_data.py

What it does
- Copies the main database to backend/backups/before-demo/ first.
- Keeps every sign-in (staff accounts, PIN users, sessions) and the audit history.
- Replaces the menu, tables and all service history with a realistic restaurant:
  three weeks of settled bills, kitchen timings, guest requests, feedback, rewards
  and a lively "right now" floor (tables cooking, ready, asking for water or the bill).
History is generated relative to the moment the script runs, so run it again
on the morning of a presentation and "today" will be full again.

Only the main restaurant is touched. Other restaurants have their own files.
"""
import hashlib
import json
import random
import socket
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from database import DATABASE_URL, IS_SQLITE, local_folder  # noqa: E402
from money import totals  # noqa: E402

PKT = timezone(timedelta(hours=5))
RNG = random.Random(143)

IMG = "https://images.unsplash.com/photo-{}?w=600&auto=format&fit=crop&q=80"

# name, name_ur, category, price, station, photo id, portion, portion_ur, description, description_ur,
# modifiers, dietary tags, allergens, popularity weight
MENU = [
    ("Loaded Masala Fries", "لوڈڈ مصالحہ فرائز", "Starters", 590, "FRYER", "1573080496219-bb080dd4f877",
     "Sharing basket", "شیئرنگ باسکٹ", "Crispy fries tossed in house masala, topped with cheese and herbs.",
     "گھر کے مصالحے میں لپٹے کرسپی فرائز، اوپر چیز اور ہری بوٹیاں۔",
     ["Extra Cheese Sauce", "Garlic Mayo Dip", "Extra Spicy"], ["Vegetarian", "Spicy"], ["Milk"], 9),
    ("Aloo Samosa", "آلو سموسہ", "Starters", 240, "FRYER", "1601050690597-df0568f70950",
     "3 pieces", "3 عدد", "Golden pastry filled with spiced potato and peas, served with green chutney.",
     "مصالحے دار آلو اور مٹر سے بھرا سنہری سموسہ، ہری چٹنی کے ساتھ۔",
     ["Imli Chutney", "Extra Green Chutney"], ["Vegetarian", "Halal"], ["Wheat", "Gluten"], 7),
    ("Garlic Bread", "گارلک بریڈ", "Starters", 450, "FRYER", "1619535860434-ba1d8fa12536",
     "8 slices", "8 سلائس", "Toasted bread with garlic herb butter and melted mozzarella.",
     "لہسن اور ہربز والے مکھن کے ساتھ ٹوسٹ بریڈ اور پگھلا ہوا موزریلا۔",
     ["Melted Mozzarella", "Extra Crispy"], ["Vegetarian"], ["Wheat", "Gluten", "Milk"], 5),
    ("Mutton Karahi", "مٹن کڑاہی", "Mains", 2650, "GRILL", "1565557623262-b51c2513a641",
     "Half kg, serves 2", "آدھا کلو، 2 افراد", "Tender mutton cooked in a wok with tomato, ginger and green chilli.",
     "ٹماٹر، ادرک اور ہری مرچ کے ساتھ کڑاہی میں پکا نرم مٹن۔",
     ["Desi Ghee", "Mild Gravy", "Extra Ginger & Green Chilli"], ["Halal", "Spicy"], [], 11),
    ("Chicken Biryani", "چکن بریانی", "Mains", 890, "GRILL", "1589302168068-964664d93dc0",
     "Full plate with raita", "فل پلیٹ، رائتے کے ساتھ", "Fragrant basmati layered with spiced chicken, saffron and fried onions.",
     "خوشبودار باسمتی، مصالحے دار چکن، زعفران اور تلی ہوئی پیاز کی تہوں کے ساتھ۔",
     ["Extra Raita", "Extra Salad", "Less Spicy"], ["Halal", "Spicy"], ["Milk"], 16),
    ("Butter Chicken", "بٹر چکن", "Mains", 1450, "GRILL", "1631452180519-c014fe946bc7",
     "Serves 2, with 2 naan", "2 افراد، 2 نان کے ساتھ", "Charcoal chicken in a creamy tomato and butter sauce.",
     "کوئلے پر بنا چکن، کریمی ٹماٹر اور مکھن کی گریوی میں۔",
     ["Extra Naan", "Garlic Naan", "Less Cream"], ["Halal"], ["Milk", "Wheat", "Gluten"], 7),
    ("Chicken Tikka Boti", "چکن تکہ بوٹی", "BBQ", 980, "GRILL", "1599487488170-d11ec9c172f0",
     "12 pieces", "12 بوٹیاں", "Yoghurt-marinated chicken cubes grilled over charcoal.",
     "دہی میں میرینیٹ چکن کی بوٹیاں، کوئلوں پر گرل کی ہوئی۔",
     ["Mint Chutney", "Extra Spicy", "Lemon & Onion"], ["Halal", "Spicy"], ["Milk"], 8),
    ("Beef Bihari Boti", "بیف بہاری بوٹی", "BBQ", 1150, "GRILL", "1603360946369-dc9bb6258143",
     "4 skewers with fries", "4 سیخیں، فرائز کے ساتھ", "Thin beef strips in Bihari spices, slow-grilled and smoky.",
     "بہاری مصالحے میں پتلی بیف بوٹیاں، آہستہ آنچ پر دھوئیں دار گرل۔",
     ["Butter Glaze", "Lemon & Onion", "Red Chilli Mayo"], ["Halal", "Spicy"], [], 6),
    ("Mixed BBQ Platter", "مکس باربی کیو پلیٹر", "BBQ", 3450, "GRILL", "1555939594-58d7cb561ad1",
     "Serves 3 to 4", "3 سے 4 افراد", "Tikka, seekh kabab, malai boti and wings with grilled vegetables and dips.",
     "تکہ، سیخ کباب، ملائی بوٹی اور ونگز، گرل سبزیوں اور ڈپس کے ساتھ۔",
     ["Extra Naan", "Extra Mint Chutney", "Less Spicy"], ["Halal"], ["Milk"], 4),
    ("Smoked Beef Ribs", "اسموکڈ بیف ربز", "BBQ", 2950, "GRILL", "1544025162-d76694265947",
     "Full rack", "فل ریک", "Slow-smoked beef ribs with a sticky barbecue glaze.",
     "آہستہ دھوئیں میں پکائی گئی بیف ربز، میٹھی باربی کیو گلیز کے ساتھ۔",
     ["Extra BBQ Sauce", "Mushroom Pepper Sauce"], ["Halal"], [], 3),
    ("Smash Beef Burger", "اسمیش بیف برگر", "Burgers", 950, "GRILL", "1568901346375-23c9450c58cd",
     "Double patty with fries", "ڈبل پیٹی، فرائز کے ساتھ", "Two smashed beef patties, cheddar, pickles and house sauce in a brioche bun.",
     "دو اسمیش بیف پیٹیز، چیڈر، اچار اور خاص ساس، بریوش بن میں۔",
     ["Extra Cheddar", "No Pickles", "Jalapenos"], ["Halal"], ["Wheat", "Gluten", "Milk", "Eggs", "Sesame"], 9),
    ("Classic Cheeseburger", "کلاسک چیز برگر", "Burgers", 790, "GRILL", "1571091718767-18b5b1457add",
     "Single patty with fries", "سنگل پیٹی، فرائز کے ساتھ", "Grilled beef patty with cheese, lettuce, tomato and onion.",
     "گرل بیف پیٹی، چیز، سلاد پتہ، ٹماٹر اور پیاز کے ساتھ۔",
     ["Add Cheese Slice", "No Onion", "Smoked BBQ Sauce"], ["Halal"], ["Wheat", "Gluten", "Milk", "Sesame"], 6),
    ("Mint Margarita", "منٹ مارگریٹا", "Drinks", 390, "DRINK_BAR", "1513558161293-cdaf765ed2fd",
     "Tall glass", "بڑا گلاس", "Fresh mint and lime blended with crushed ice.",
     "تازہ پودینہ اور لیموں، کچلی برف کے ساتھ۔",
     ["Extra Mint", "Less Sugar", "Sprite Base"], ["Vegan"], [], 6),
    ("Seasonal Mocktail", "موسمی موکٹیل", "Drinks", 450, "DRINK_BAR", "1551024709-8f23befc6f87",
     "Tall glass", "بڑا گلاس", "Ask your waiter for today's flavour: peach, lime or berry.",
     "آج کا ذائقہ ویٹر سے پوچھیں: آڑو، لیموں یا بیری۔",
     ["Less Sugar", "No Ice"], ["Vegan"], [], 6),
    ("Green Tea", "سبز چائے", "Drinks", 220, "DRINK_BAR", "1576092768241-dec231879fc3",
     "Cup", "کپ", "Light green tea with cardamom, perfect after a heavy meal.",
     "الائچی والی ہلکی سبز چائے، بھاری کھانے کے بعد بہترین۔",
     ["With Honey", "With Lemon"], ["Vegan"], [], 3),
    ("Chocolate Fudge Brownie", "چاکلیٹ فج براؤنی", "Desserts", 650, "DRINK_BAR", "1606313564200-e75d5e30476c",
     "Warm, 2 pieces", "گرم، 2 ٹکڑے", "Rich warm brownie with chocolate fudge sauce.",
     "گرم اور بھرپور براؤنی، چاکلیٹ فج ساس کے ساتھ۔",
     ["Vanilla Ice Cream", "Crushed Walnuts"], ["Vegetarian"], ["Milk", "Eggs", "Wheat", "Gluten", "Tree nuts"], 3),
]

# table number, seats, section, x, y
TABLES = [
    (1, 2, "Main Dining", 120, 110), (2, 4, "Main Dining", 300, 110), (3, 4, "Main Dining", 480, 110),
    (4, 6, "Main Dining", 300, 270), (5, 6, "Family Hall", 120, 430), (6, 8, "Family Hall", 360, 430),
    (7, 4, "Outdoor Patio", 600, 300), (8, 4, "Outdoor Patio", 600, 450),
]

FEEDBACK = {
    5: ["Karahi was outstanding, will come back with family.", "Ordering from the phone was so easy!",
        "Food came quickly and hot. Great service.", "Biryani was perfect, just the right spice.",
        "Bohat zabardast khana, staff bhi bohat acha tha.", "Loved the BBQ platter, enough for all of us.",
        "The kids loved the samosas.", "Best mint margarita in town.", "Waiter was very polite and quick.",
        "Paying at the table was so convenient.", "Ribs were smoky and tender, highly recommend.", ""],
    4: ["Very good food, the wait was a little long on Saturday.", "Nice ambience, fries could be crispier.",
        "Good burgers. Would love more dessert options.", "Achi service, thora rush tha.",
        "Tasty biryani, raita could be cooler.", "Lovely evening, parking was a bit tight."],
    3: ["Food was fine but the AC was too cold.", "Tikka was a bit dry today."],
    2: ["Our second round took too long to arrive."],
}

REQUESTS = ["NEEDS_WATER", "NEEDS_NAPKINS", "NEEDS_WAITER"]
CLEARED = ["orders", "order_request_keys", "refund_request_keys", "refund_records", "receipt_records",
           "guest_feedback", "service_requests", "notifications", "guest_journeys", "loyalty_redemptions",
           "loyalty_visits", "loyalty_members", "table_sessions", "menu_items"]


def utc(local_dt):
    return local_dt.astimezone(timezone.utc).replace(tzinfo=None)


def iso(dt):
    return dt.isoformat()


def main():
    if not IS_SQLITE and not DATABASE_URL.startswith("postgresql"):
        sys.exit("This script works with SQLite or PostgreSQL only.")
    if IS_SQLITE:
        db_path = Path(DATABASE_URL.removeprefix("sqlite:///"))
        if not db_path.exists():
            sys.exit(f"Database not found: {db_path}")
    with socket.socket() as probe:
        probe.settimeout(0.5)
        if probe.connect_ex(("127.0.0.1", 8000)) == 0:
            sys.exit("DineSync is running. Double-click stop.bat first, then run this again.")

    if IS_SQLITE:
        backup_root = db_path.parent / "backups"
    else:
        import os
        backup_root = Path(os.getenv("DINESYNC_BACKUP_DIR", str(local_folder("backups"))))
    backup_dir = backup_root / "before-demo"
    backup_dir.mkdir(parents=True, exist_ok=True)
    backup_file = backup_dir / f"dinesync-{datetime.now(PKT):%Y%m%dT%H%M%S}.db"
    if IS_SQLITE:
        src = sqlite3.connect(db_path)
        with sqlite3.connect(backup_file) as dst:
            src.backup(dst)
        src.close()
    else:
        from database import engine
        from dbcopy import export_to_sqlite
        export_to_sqlite(engine, backup_file)
    print(f"Backup saved: {backup_file}")
    # Resets can run often: keep the first backup (the data from before the demo) and the newest five.
    backups = sorted(backup_dir.glob("dinesync-*.db"))
    for old in backups[1:-5]:
        old.unlink()

    if IS_SQLITE:
        rebuild(db_path)
        return
    # PostgreSQL: rebuild a working SQLite copy with the same code, then load it back in one transaction.
    import shutil
    import tempfile
    from database import engine, make_engine
    from dbcopy import copy_all
    with tempfile.TemporaryDirectory(prefix="demo-", dir=backup_dir.parent) as work:
        work_file = Path(work) / "demo.db"
        shutil.copyfile(backup_file, work_file)
        rebuild(work_file)
        work_engine = make_engine(f"sqlite:///{work_file.resolve().as_posix()}")
        try:
            copy_all(work_engine, engine)
        finally:
            work_engine.dispose()
    print("Loaded into PostgreSQL.")


def rebuild(db_path):
    con = sqlite3.connect(db_path)
    con.execute("PRAGMA foreign_keys=OFF")
    cur = con.cursor()
    for table in CLEARED:
        cur.execute(f"DELETE FROM {table}")
    if cur.execute("SELECT 1 FROM sqlite_master WHERE name='sqlite_sequence'").fetchone():
        cur.execute("DELETE FROM sqlite_sequence WHERE name IN (%s)" % ",".join("?" * len(CLEARED)), CLEARED)

    # --- restaurant settings ---
    now_local = datetime.now(PKT)
    cur.execute("""UPDATE restaurant_config SET restaurant_name=?, owner_name=?, owner_phone=?, subscription_tier='ENTERPRISE',
                   subscription_status='ACTIVE', monthly_fee_pkr=9500, billing_cycle_end=?, cash_tax_rate=5, card_tax_rate=16,
                   service_charge_rate=0, setup_completed=1, loyalty_enabled=1, loyalty_target=5,
                   loyalty_reward='Free Mint Margarita', loyalty_reward_ur='مفت منٹ مارگریٹا', require_table_code=0,
                   simple_mode=1""",
                ("DineSync Grill & Café", "Tariq Mahmood", "+92 300 1234567",
                 (now_local + timedelta(days=30)).strftime("%Y-%m-%d")))
    cfg_cash, cfg_card = 5.0, 16.0

    # --- menu ---
    menu = []
    for i, m in enumerate(MENU, start=1):
        (name, name_ur, cat, price, station, photo, portion, portion_ur, desc, desc_ur, mods, tags, allergens, weight) = m
        stock = {"Smoked Beef Ribs": 0, "Mixed BBQ Platter": 4}.get(name, RNG.randint(18, 40))
        cur.execute("""INSERT INTO menu_items (id, name, category, price, image_url, is_available, modifiers, stock_count, station,
                       name_ur, description, description_ur, portion, portion_ur, dietary_tags, allergens)
                       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (i, name, cat, float(price), IMG.format(photo), int(stock > 0), json.dumps(mods), stock, station,
                     name_ur, desc, desc_ur, portion, portion_ur, json.dumps(tags), json.dumps(allergens)))
        menu.append({"id": i, "name": name, "name_ur": name_ur, "price": float(price), "mods": mods,
                     "cat": cat, "weight": weight, "available": stock > 0})

    # --- tables (keep existing row ids so printed QR keys still match) ---
    existing = {n: tid for tid, n in cur.execute("SELECT id, table_number FROM restaurant_tables")}
    for number, seats, section, x, y in TABLES:
        pin = f"{RNG.randint(1000, 9999)}"
        if number in existing:
            cur.execute("""UPDATE restaurant_tables SET status='FREE', active_pin=?, active_alert=NULL, capacity=?, section=?,
                           pos_x=?, pos_y=? WHERE table_number=?""", (pin, seats, section, x, y, number))
        else:
            cur.execute("""INSERT INTO restaurant_tables (table_number, status, active_pin, active_alert, capacity, section, pos_x, pos_y)
                           VALUES (?, 'FREE', ?, NULL, ?, ?, ?, ?)""", (number, pin, seats, section, x, y))
    keep = [t[0] for t in TABLES]
    cur.execute("DELETE FROM guest_table_keys WHERE table_id IN (SELECT id FROM restaurant_tables WHERE table_number NOT IN (%s))"
                % ",".join("?" * len(keep)), keep)
    cur.execute("DELETE FROM restaurant_tables WHERE table_number NOT IN (%s)" % ",".join("?" * len(keep)), keep)
    table_ids = {n: tid for tid, n in cur.execute("SELECT id, table_number FROM restaurant_tables")}
    seats_of = {t[0]: t[1] for t in TABLES}

    available = [m for m in menu if m["available"]]
    food = [m for m in available if m["cat"] not in ("Drinks", "Desserts")]
    drinks = [m for m in available if m["cat"] == "Drinks"]
    desserts = [m for m in available if m["cat"] == "Desserts"]

    def pick(pool):
        return RNG.choices(pool, weights=[m["weight"] for m in pool])[0]

    def line(m, qty):
        mods = RNG.sample(m["mods"], k=RNG.choice([0, 0, 1, 1, 2])) if m["mods"] else []
        note = RNG.choice([""] * 12 + ["No onions please", "Less spicy for kids", "Extra crispy", "Sauce on the side"]) \
            if m["cat"] not in ("Drinks", "Desserts") else ""
        return {"item_id": m["id"], "name": m["name"], "price": m["price"], "qty": qty, "modifiers": mods,
                "note": note, "name_ur": m["name_ur"]}

    def make_round(party, first):
        items = {}
        if first:
            for _ in range(max(2, party // 2 + RNG.randint(0, 1))):
                m = pick(food); items.setdefault(m["id"], [m, 0])[1] += 1
            if RNG.random() < 0.5:
                m = pick(drinks); items.setdefault(m["id"], [m, 0])[1] += 1
        else:
            for _ in range(RNG.randint(1, 2)):
                m = pick(RNG.choice([food, food, food, desserts, drinks])); items.setdefault(m["id"], [m, 0])[1] += 1
        return [line(m, q) for m, q in items.values()]

    counters = {"session": 0, "order": 0, "receipt": 0}
    member_hashes = [hashlib.sha256(f"demo-member-{i}".encode()).hexdigest() for i in range(14)]

    def add_session(table_no, start_local, rounds_plan, settle=True, method=None):
        """rounds_plan: list of (offset_minutes, status, prep_minutes). Returns (session_id, orders, closed)."""
        counters["session"] += 1
        sid = counters["session"]
        party = RNG.randint(max(1, seats_of[table_no] - 3), seats_of[table_no])
        orders = []
        for idx, (offset, status, prep) in enumerate(rounds_plan):
            created = start_local + timedelta(minutes=offset)
            items = make_round(party, idx == 0)
            counters["order"] += 1
            cooking = created + timedelta(minutes=RNG.uniform(0.5, 3)) if status in ("COOKING", "READY", "SERVED") else None
            ready = created + timedelta(minutes=prep) if status in ("READY", "SERVED") else None
            served = ready + timedelta(minutes=RNG.uniform(1, 4)) if status == "SERVED" else None
            by = RNG.choices(["GUEST", "WAITER"], weights=[65, 35])[0]
            total = totals(items, 0)["subtotal"]
            cur.execute("""INSERT INTO orders (id, session_id, table_number, ordered_by, status, items, round_total, created_at,
                           cooking_at, ready_at, served_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
                        (counters["order"], sid, table_no, by, status, json.dumps(items, ensure_ascii=False), total,
                         str(utc(created)), cooking and str(utc(cooking)), ready and str(utc(ready)), served and str(utc(served))))
            orders.append({"id": counters["order"], "ordered_by": by, "round_total": total, "items": items,
                           "created_at": iso(utc(created)), "_served": served or created, "_created": created})
        all_items = [i for o in orders for i in o["items"]]
        created_utc = utc(start_local)
        if not settle:
            sub = round(sum(o["round_total"] for o in orders), 2)
            cur.execute("""INSERT INTO table_sessions (id, table_id, table_number, is_open, payment_method, subtotal, tax_amount,
                           total_amount, created_at, closed_at) VALUES (?,?,?,1,NULL,?,0,?,?,NULL)""",
                        (sid, table_ids[table_no], table_no, sub, sub, str(created_utc)))
            return sid, orders, None
        method = method or RNG.choices(["CASH", "CARD"], weights=[60, 40])[0]
        rate = cfg_cash if method == "CASH" else cfg_card
        calc = totals(all_items, rate, 0)
        closed = max(o["_served"] for o in orders) + timedelta(minutes=RNG.uniform(12, 30))
        cur.execute("""INSERT INTO table_sessions (id, table_id, table_number, is_open, payment_method, subtotal, tax_amount,
                       total_amount, created_at, closed_at) VALUES (?,?,?,0,?,?,?,?,?,?)""",
                    (sid, table_ids[table_no], table_no, method, calc["subtotal"], calc["tax_amount"], calc["total_amount"],
                     str(created_utc), str(utc(closed))))
        receipt = {
            "restaurant_name": "DineSync Grill & Café", "owner_phone": "+92 300 1234567",
            "service_charge_rate": 0.0, "service_charge_amount": calc["service_charge_amount"],
            "receipt_id": f"DS-{table_no}-{sid}-{int(utc(closed).replace(tzinfo=timezone.utc).timestamp())}",
            "table_number": table_no, "session_id": sid, "payment_method": method,
            "subtotal": calc["subtotal"], "tax_rate": rate, "tax_amount": calc["tax_amount"],
            "total_amount": calc["total_amount"], "created_at": iso(created_utc), "closed_at": iso(utc(closed)),
            "orders": [{k: v for k, v in o.items() if not k.startswith("_")} for o in orders],
        }
        counters["receipt"] += 1
        cur.execute("INSERT INTO receipt_records (id, session_id, data, refunded_amount) VALUES (?,?,?,0)",
                    (counters["receipt"], sid, json.dumps(receipt, ensure_ascii=False)))
        return sid, orders, (closed, calc["total_amount"], counters["receipt"])

    # --- three weeks of settled service ---
    cutoff = now_local - timedelta(minutes=50)
    today = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
    settled = []
    for days_ago in range(21, -1, -1):
        day = today - timedelta(days=days_ago)
        busy = day.weekday() in (4, 5, 6)
        count = RNG.randint(24, 34) if busy else RNG.randint(14, 22)
        for _ in range(count):
            if days_ago == 0:
                # Today always looks like a good service so far, whatever time the script runs.
                window_start = min(day.replace(hour=11, minute=30), cutoff - timedelta(hours=3))
                start = window_start + (cutoff - window_start) * RNG.random()
            elif RNG.random() < 0.35:
                start = day.replace(hour=12, minute=30) + timedelta(minutes=RNG.uniform(0, 180))
            else:
                start = day.replace(hour=19) + timedelta(minutes=RNG.uniform(0, 260))
            if start > cutoff:
                continue
            n_rounds = RNG.choices([1, 2, 3], weights=[45, 40, 15])[0]
            plan, offset = [], 0
            for _ in range(n_rounds):
                plan.append((offset, "SERVED", RNG.uniform(8, 22) + (4 if busy else 0)))
                offset += RNG.uniform(20, 40)
            # Longest possible visit: last round, its preparation, serving, then up to 30 min to pay.
            if start + timedelta(minutes=plan[-1][0] + plan[-1][2] + 4 + 30) > now_local - timedelta(minutes=5):
                continue
            sid, orders, (closed, total, rid) = add_session(RNG.choice(keep), start, plan)
            settled.append((sid, start, closed, total, rid, orders))

    # Guest requests, feedback, journeys, rewards and refunds for history.
    # Comments are dealt from a shuffled deck per rating, so neighbouring cards rarely repeat.
    decks = {}

    def next_comment(rating):
        if not decks.get(rating):
            decks[rating] = RNG.sample(FEEDBACK[rating], k=len(FEEDBACK[rating]))
        return decks[rating].pop()

    for sid, start, closed, total, rid, orders in settled:
        table_no = cur.execute("SELECT table_number FROM table_sessions WHERE id=?", (sid,)).fetchone()[0]
        if RNG.random() < 0.4:
            at = start + timedelta(minutes=RNG.uniform(5, 40))
            cur.execute("INSERT INTO service_requests (table_number, kind, created_at, resolved_at) VALUES (?,?,?,?)",
                        (table_no, RNG.choice(REQUESTS), str(utc(at)), str(utc(at + timedelta(minutes=RNG.uniform(0.7, 4.5))))))
        if RNG.random() < 0.27:
            rating = RNG.choices([5, 4, 3, 2], weights=[55, 30, 10, 5])[0]
            cur.execute("INSERT INTO guest_feedback (session_id, rating, comment, created_at) VALUES (?,?,?,?)",
                        (sid, rating, next_comment(rating), str(utc(closed + timedelta(minutes=RNG.uniform(2, 20))))))
        if orders[0]["ordered_by"] == "GUEST" and closed > now_local - timedelta(days=29):
            viewed = start - timedelta(minutes=RNG.uniform(1, 6))
            cur.execute("INSERT INTO guest_journeys (key, table_number, viewed_at, cart_at, ordered_at, session_id) VALUES (?,?,?,?,?,?)",
                        (hashlib.sha256(f"j{sid}".encode()).hexdigest(), table_no, str(utc(viewed)),
                         str(utc(viewed + timedelta(minutes=2))), str(utc(start)), sid))
        if RNG.random() < 0.18:
            member = RNG.choice(member_hashes)
            cur.execute("INSERT OR IGNORE INTO loyalty_members (token_hash, created_at) VALUES (?,?)", (member, str(utc(start))))
            cur.execute("INSERT INTO loyalty_visits (session_id, member_hash, created_at) VALUES (?,?,?)", (sid, member, str(utc(closed))))
    # Visitors who looked at the menu but did not order (keeps the funnel honest)
    for n in range(60):
        at = now_local - timedelta(days=RNG.uniform(0, 20), hours=RNG.uniform(0, 4))
        cart = at + timedelta(minutes=3) if RNG.random() < 0.35 else None
        cur.execute("INSERT INTO guest_journeys (key, table_number, viewed_at, cart_at, ordered_at, session_id) VALUES (?,?,?,?,NULL,NULL)",
                    (hashlib.sha256(f"v{n}".encode()).hexdigest(), RNG.choice(keep), str(utc(at)), cart and str(utc(cart))))
    # Two rewards already redeemed
    busiest = cur.execute("SELECT member_hash, COUNT(*) c FROM loyalty_visits GROUP BY member_hash ORDER BY c DESC LIMIT 2").fetchall()
    for i, (member, visits) in enumerate(busiest):
        if visits >= 5:
            cur.execute("INSERT INTO loyalty_redemptions (request_id, member_hash, stamps, reward, actor, created_at) VALUES (?,?,5,?,?,?)",
                        (f"demo-redeem-{i}", member, "Free Mint Margarita", "dinesync_admin", str(utc(now_local - timedelta(days=3 + i)))))
    # Two refunds with reasons
    for (sid, start, closed, total, rid, orders), (amount, reason) in zip(
            [s for s in settled if s[3] > 1500][-15:-13],
            [(450.0, "Seasonal Mocktail returned, too sweet"), (590.0, "Fries arrived cold, refunded and replaced")]):
        cur.execute("INSERT INTO refund_records (receipt_id, amount, reason, created_at) VALUES (?,?,?,?)",
                    (rid, amount, reason, str(utc(closed + timedelta(minutes=5)))))
        cur.execute("UPDATE receipt_records SET refunded_amount=? WHERE id=?", (amount, rid))

    # --- the floor right now ---
    live = [
        # table, minutes ago seated, rounds (offset from seat, status, prep), alert
        (1, 38, [(2, "SERVED", 14), (30, "COOKING", 0)], None),
        (3, 6, [(3, "PENDING", 0)], None),
        (4, 55, [(4, "SERVED", 16), (36, "READY", 13)], None),
        (6, 70, [(3, "SERVED", 18), (40, "SERVED", 9)], "BILL_REQUESTED"),
        (7, 25, [(4, "SERVED", 12)], "NEEDS_WATER"),
    ]
    for table_no, ago, plan, alert in live:
        sid, orders, _ = add_session(table_no, now_local - timedelta(minutes=ago), plan, settle=False)
        status = alert or "OCCUPIED"
        cur.execute("UPDATE restaurant_tables SET status=?, active_alert=? WHERE table_number=?", (status, alert, table_no))
        if alert == "NEEDS_WATER":
            cur.execute("INSERT INTO service_requests (table_number, kind, created_at, resolved_at) VALUES (?,?,?,NULL)",
                        (table_no, alert, str(utc(now_local - timedelta(minutes=2)))))

    # --- recent notifications for the bell ---
    notes = [
        (3, "ORDER_CREATED", "New order from Table 3", "A guest sent a new order from the table QR.", 5),
        (7, "GUEST_ALERT", "Water Requested", "Table 7 asked for water.", 2),
        (6, "GUEST_ALERT", "Bill Requested", "Table 6 asked for the bill.", 4),
        (4, "ORDER_STATUS", "Table 4 order ready", "Round 2 is ready to serve.", 6),
        (1, "ORDER_STATUS", "Table 1 order cooking", "The kitchen started round 2.", 7),
        (None, "SYSTEM", "Daily backup completed", "A verified backup of today's data was saved.", 180),
    ]
    for table_no, kind, title, msg, ago in notes:
        cur.execute("INSERT INTO notifications (type, title, message, table_number, is_read, created_at) VALUES (?,?,?,?,0,?)",
                    (kind, title, msg, table_no, str(utc(now_local - timedelta(minutes=ago)))))

    con.commit()
    con.execute("PRAGMA foreign_keys=ON")
    problems = con.execute("PRAGMA foreign_key_check").fetchall()
    con.close()
    if problems:
        sys.exit(f"Foreign key problems after rebuild: {problems[:5]}")

    today_utc = utc(today)
    s = sqlite3.connect(db_path)
    rev = s.execute("SELECT COALESCE(SUM(total_amount),0) FROM table_sessions WHERE is_open=0 AND closed_at>=?", (str(today_utc),)).fetchone()[0]
    print(f"Menu: {len(MENU)} dishes. Tables: {len(TABLES)}. Settled bills: {len(settled)} over 22 days.")
    print(f"Today so far: PKR {rev:,.0f} settled, {len(live)} tables open right now.")
    s.close()


if __name__ == "__main__":
    main()
