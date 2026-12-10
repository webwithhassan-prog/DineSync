import os
from datetime import datetime
from sqlalchemy.orm import Session
from models import User, MenuItem, RestaurantTable, TableSession, Order, RestaurantConfig


def seed_database(db: Session):
    # Fresh installations are empty. Sample dishes and sales are explicit opt-in.
    if os.getenv("DINESYNC_DEMO_DATA", "0") != "1":
        if not db.query(RestaurantConfig).first():
            db.add(RestaurantConfig(restaurant_name="My Restaurant", owner_name="Owner", owner_phone="", cash_tax_rate=0, card_tax_rate=0, monthly_fee_pkr=0, billing_cycle_end=""))
            if not db.query(RestaurantTable).first():
                db.add(RestaurantTable(table_number=1, active_pin=None))
            db.commit()
        return
    # Ensure RestaurantConfig exists even if database was previously created
    if db.query(RestaurantConfig).first() is None:
        cfg = RestaurantConfig(
            restaurant_name="DineSync Grill & Café - Gulberg Branch",
            owner_name="Tariq Mahmood",
            owner_phone="+92 300 1234567",
            subscription_tier="ENTERPRISE",
            subscription_status="ACTIVE",
            monthly_fee_pkr=9500,
            billing_cycle_end="2026-12-08",
        )
        db.add(cfg)
        db.commit()

    # Check if database already has users or menu items
    if db.query(User).first() is not None:
        return

    print("Seeding database with initial data for DineSync...")

    # 1. Staff Users
    staff_members = [
        User(name="Head Cashier & Admin", role="ADMIN", pin_code="1111"),
        User(name="Floor Captain / Waiter", role="WAITER", pin_code="2222"),
        User(name="Executive Kitchen Chef", role="KITCHEN", pin_code="3333"),
    ]
    db.add_all(staff_members)
    db.commit()

    # 2. Menu Items (12 realistic items with Unsplash images & rich modifiers)
    menu_items_data = [
        # Starters
        {
            "name": "Loaded Peri Fries",
            "category": "Starters",
            "station": "FRYER",
            "stock_count": 15,
            "price": 650.0,
            "image_url": "https://images.unsplash.com/photo-1573080496219-bb080dd4f877?w=600&auto=format&fit=crop&q=80",
            "is_available": True,
            "modifiers": ["Extra Cheese Sauce", "Spicy Peri Dust", "Garlic Mayo Dip", "No Jalapenos"],
        },
        {
            "name": "Dynamite Prawns",
            "category": "Starters",
            "station": "FRYER",
            "stock_count": 10,
            "price": 1250.0,
            "image_url": "https://images.unsplash.com/photo-1559737558-245cb75ff124?w=600&auto=format&fit=crop&q=80",
            "is_available": True,
            "modifiers": ["Extra Spicy Sriracha", "Mild Creamy Glaze", "Extra Spring Onions"],
        },
        {
            "name": "Garlic Bread Supreme",
            "category": "Starters",
            "station": "FRYER",
            "stock_count": 12,
            "price": 550.0,
            "image_url": "https://images.unsplash.com/photo-1619535860434-ba1d8fa12536?w=600&auto=format&fit=crop&q=80",
            "is_available": True,
            "modifiers": ["Melted Mozzarella", "Herb Butter", "Extra Crispy Crust"],
        },
        # Mains & BBQ
        {
            "name": "Mutton Karahi",
            "category": "Mains",
            "station": "GRILL",
            "stock_count": 4,  # Low stock demo trigger
            "price": 2400.0,
            "image_url": "https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=600&auto=format&fit=crop&q=80",
            "is_available": True,
            "modifiers": ["Half (0.5 kg)", "Full (1.0 kg)", "Desi Ghee", "Mild Gravy", "Extra Ginger & Green Chilli"],
        },
        {
            "name": "Chicken Malai Boti",
            "category": "BBQ",
            "station": "GRILL",
            "stock_count": 15,
            "price": 1150.0,
            "image_url": "https://images.unsplash.com/photo-1603360946369-dc9bb6258143?w=600&auto=format&fit=crop&q=80",
            "is_available": True,
            "modifiers": ["Extra Cream & Butter", "Smoky Charcoal Flavor", "Spicy Mint Chutney", "Less Spicy"],
        },
        {
            "name": "Reshmi Seekh Kabab",
            "category": "BBQ",
            "station": "GRILL",
            "stock_count": 15,
            "price": 1050.0,
            "image_url": "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=600&auto=format&fit=crop&q=80",
            "is_available": True,
            "modifiers": ["Butter Brush Glaze", "Lemon & Onion Slices", "Red Chili Mayo"],
        },
        # Burgers
        {
            "name": "Smash Beef Burger",
            "category": "Burgers",
            "station": "GRILL",
            "stock_count": 4,  # Low stock demo trigger
            "price": 950.0,
            "image_url": "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=600&auto=format&fit=crop&q=80",
            "is_available": True,
            "modifiers": ["Double Beef Patty", "Extra Cheddar Melt", "No Pickles", "Truffle Secret Mayo", "Brioche Bun"],
        },
        {
            "name": "Crispy Zinger Burger",
            "category": "Burgers",
            "station": "FRYER",
            "stock_count": 15,
            "price": 850.0,
            "image_url": "https://images.unsplash.com/photo-1625813506062-0aeb1d7a094b?w=600&auto=format&fit=crop&q=80",
            "is_available": True,
            "modifiers": ["Extra Spicy Crust", "Add Cheddar Slice", "No Mayo", "Smoked BBQ Sauce"],
        },
        # Drinks & Desserts
        {
            "name": "Mint Margarita",
            "category": "Drinks",
            "station": "DRINK_BAR",
            "stock_count": 20,
            "price": 380.0,
            "image_url": "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=600&auto=format&fit=crop&q=80",
            "is_available": True,
            "modifiers": ["Extra Fresh Mint", "Low Sugar", "Crushed Ice", "Sprite Base"],
        },
        {
            "name": "Fresh Lime Soda",
            "category": "Drinks",
            "station": "DRINK_BAR",
            "stock_count": 20,
            "price": 320.0,
            "image_url": "https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=600&auto=format&fit=crop&q=80",
            "is_available": True,
            "modifiers": ["Sweet & Salt Mix", "Only Salt", "Only Sweet", "Extra Lemon Slice"],
        },
        {
            "name": "Peshawari Kahwa",
            "category": "Drinks",
            "station": "DRINK_BAR",
            "stock_count": 25,
            "price": 250.0,
            "image_url": "https://images.unsplash.com/photo-1576092768241-dec231879fc3?w=600&auto=format&fit=crop&q=80",
            "is_available": True,
            "modifiers": ["Traditional Gur (Jaggery)", "Green Cardamom", "Saffron Threads"],
        },
        {
            "name": "Molten Lava Cake",
            "category": "Desserts",
            "station": "DRINK_BAR",
            "stock_count": 15,
            "price": 750.0,
            "image_url": "https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=600&auto=format&fit=crop&q=80",
            "is_available": True,
            "modifiers": ["Vanilla Gelato Scoop", "Warm Chocolate Fudge", "Roasted Crushed Walnuts", "Extra Cocoa Dust"],
        },
    ]

    created_menu_items = []
    for item in menu_items_data:
        mi = MenuItem(**item)
        db.add(mi)
        created_menu_items.append(mi)
    db.commit()

    # 3. Restaurant Tables 1 to 6
    tables = []
    table_meta = {
        1: {"pin": "21", "capacity": 2, "section": "Main Dining", "pos_x": 50, "pos_y": 55},
        2: {"pin": "4826","capacity": 4, "section": "Main Dining", "pos_x": 230, "pos_y": 55},
        3: {"pin": "35", "capacity": 4, "section": "VIP Booths", "pos_x": 440, "pos_y": 55},
        4: {"pin": "62", "capacity": 6, "section": "VIP Booths", "pos_x": 620, "pos_y": 55},
        5: {"pin": "77", "capacity": 4, "section": "Outdoor Patio", "pos_x": 140, "pos_y": 260},
        6: {"pin": "94", "capacity": 8, "section": "Outdoor Patio", "pos_x": 500, "pos_y": 260},
    }
    for t_num in range(1, 7):
        is_table_2 = t_num == 2
        meta = table_meta.get(t_num, {"pin": "00", "capacity": 4, "section": "Main Dining", "pos_x": 50, "pos_y": 50})
        table = RestaurantTable(
            table_number=t_num,
            status="OCCUPIED" if is_table_2 else "FREE",
            active_pin=meta["pin"],
            capacity=meta["capacity"],
            section=meta["section"],
            pos_x=meta["pos_x"],
            pos_y=meta["pos_y"],
            active_alert=None,
        )
        db.add(table)
        tables.append(table)
    db.commit()

    # 4. Pre-open Table 2 with active session and 2 orders for instant demo magic
    table_2 = next(t for t in tables if t.table_number == 2)
    session_2 = TableSession(
        table_id=table_2.id,
        table_number=2,
        is_open=True,
        subtotal=1980.0,
        tax_amount=99.0,  # 5% cash estimated
        total_amount=2079.0,
        created_at=datetime.utcnow(),
    )
    db.add(session_2)
    db.commit()

    # Round 1 Order: Starter (Ready in kitchen / served)
    order_1 = Order(
        session_id=session_2.id,
        table_number=2,
        ordered_by="GUEST",
        status="READY",
        items=[
            {
                "item_id": created_menu_items[0].id,
                "name": "Loaded Peri Fries",
                "price": 650.0,
                "qty": 1,
                "modifiers": ["Extra Cheese Sauce", "Spicy Peri Dust"],
            }
        ],
        round_total=650.0,
        created_at=datetime.utcnow(),
    )

    # Round 2 Order: Main Burger & Drink (Currently Cooking)
    order_2 = Order(
        session_id=session_2.id,
        table_number=2,
        ordered_by="WAITER",
        status="COOKING",
        items=[
            {
                "item_id": created_menu_items[6].id,
                "name": "Smash Beef Burger",
                "price": 950.0,
                "qty": 1,
                "modifiers": ["Brioche Bun", "Extra Cheddar Melt"],
            },
            {
                "item_id": created_menu_items[8].id,
                "name": "Mint Margarita",
                "price": 380.0,
                "qty": 1,
                "modifiers": ["Extra Fresh Mint", "Crushed Ice"],
            },
        ],
        round_total=1330.0,
        created_at=datetime.utcnow(),
    )

    db.add_all([order_1, order_2])
    db.commit()

    print("Seed completed: 3 Staff users, 12 Menu items, 6 Tables, and active Session on Table 2.")

