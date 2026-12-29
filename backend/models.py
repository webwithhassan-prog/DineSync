from datetime import datetime
from sqlalchemy import (
    Column,
    Integer,
    String,
    Float,
    Boolean,
    DateTime,
    ForeignKey,
    JSON,
    Text,
)
from sqlalchemy.orm import relationship
from database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    role = Column(String(50), nullable=False)  # ADMIN, WAITER, KITCHEN
    pin_code = Column(String(10), nullable=False)


class MenuItem(Base):
    __tablename__ = "menu_items"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    category = Column(String(50), nullable=False, index=True)  # Starters, Mains, BBQ, Burgers, Drinks, Desserts
    price = Column(Float, nullable=False)
    image_url = Column(Text, nullable=False)
    is_available = Column(Boolean, default=True, index=True)
    modifiers = Column(JSON, default=list)  # list of strings, e.g. ["Spicy", "No Mayo"]
    stock_count = Column(Integer, default=15, nullable=False)
    station = Column(String(50), default="GRILL", nullable=False, index=True)  # GRILL, FRYER, DRINK_BAR
    name_ur = Column(String(120), default="", nullable=False)
    description = Column(Text, default="", nullable=False)
    description_ur = Column(Text, default="", nullable=False)
    portion = Column(String(100), default="", nullable=False)
    portion_ur = Column(String(100), default="", nullable=False)
    dietary_tags = Column(JSON, default=list, nullable=False)
    allergens = Column(JSON, default=list, nullable=False)



class RestaurantTable(Base):
    __tablename__ = "restaurant_tables"

    id = Column(Integer, primary_key=True, index=True)
    table_number = Column(Integer, unique=True, index=True, nullable=False)
    status = Column(
        String(50),
        default="FREE",
        nullable=False,
        index=True,
    )  # FREE, OCCUPIED, NEEDS_WATER, NEEDS_NAPKINS, NEEDS_WAITER, BILL_REQUESTED
    active_pin = Column(String(10), default="00", nullable=True)
    active_alert = Column(String(100), nullable=True)
    capacity = Column(Integer, default=4, nullable=False)  # 2, 4, 6, 8 seats
    section = Column(String(50), default="Main Dining", nullable=False, index=True)  # Main Dining, VIP Booths, Outdoor Patio, Lounge
    pos_x = Column(Integer, default=50, nullable=True)
    pos_y = Column(Integer, default=50, nullable=True)

    # On: guests at this table cannot send orders until staff allow it again.
    guest_orders_blocked = Column(Boolean, default=False, nullable=False)

    sessions = relationship("TableSession", back_populates="table", cascade="all, delete-orphan")


# One package with every feature, per restaurant. Paid yearly it is 10% less.
MONTHLY_PRICE_PKR = 15000


class RestaurantConfig(Base):
    __tablename__ = "restaurant_config"

    id = Column(Integer, primary_key=True, index=True)
    restaurant_name = Column(String(120), default="My Restaurant", nullable=False)
    owner_name = Column(String(120), default="", nullable=False)
    owner_phone = Column(String(50), default="", nullable=False)
    subscription_tier = Column(String(50), default="ENTERPRISE", nullable=False)  # unused: there is one package
    subscription_status = Column(String(50), default="ACTIVE", nullable=False)  # ACTIVE, TRIAL, PAST_DUE, SUSPENDED
    monthly_fee_pkr = Column(Integer, default=MONTHLY_PRICE_PKR, nullable=False)
    billing_cycle_end = Column(String(50), default="2026-12-08", nullable=False)
    cash_tax_rate = Column(Float, default=5.0, nullable=False)
    card_tax_rate = Column(Float, default=16.0, nullable=False)
    service_charge_rate = Column(Float, default=0.0, nullable=False)
    setup_completed = Column(Boolean, default=False, nullable=False)
    # Off: an open table's QR is enough. On: guests also need the table code.
    require_table_code = Column(Boolean, default=False, nullable=False)
    # On: hide advanced tools on staff screens for new teams.
    simple_mode = Column(Boolean, default=True, nullable=False)
    # On: scanning a free table's QR opens the table, so the waiter need not open it first.
    guest_can_open_table = Column(Boolean, default=False, nullable=False)
    # Limits on what guests can send from a phone. Waiters are never limited.
    guest_max_per_dish = Column(Integer, default=10, nullable=False)
    guest_max_items = Column(Integer, default=30, nullable=False)
    guest_max_orders = Column(Integer, default=3, nullable=False)  # per table in five minutes
    # A guest order above this many rupees waits for staff approval. 0 switches it off.
    approval_above = Column(Integer, default=10000, nullable=False)
    loyalty_enabled = Column(Boolean, default=False, nullable=False)
    loyalty_target = Column(Integer, default=5, nullable=False)
    loyalty_reward = Column(String(160), default="Complimentary drink", nullable=False)
    loyalty_reward_ur = Column(String(160), default="", nullable=False)


class SaaSTenantClient(Base):
    __tablename__ = "saas_tenant_clients"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    branch = Column(String(120), default="Lahore", nullable=False)
    owner_name = Column(String(120), default="Owner", nullable=False)
    owner_phone = Column(String(50), default="+92 300 0000000", nullable=False)
    tier = Column(String(50), default="ENTERPRISE", nullable=False)  # unused: there is one package
    status = Column(String(50), default="ACTIVE", nullable=False)  # ACTIVE, TRIAL, PAST_DUE, SUSPENDED
    monthly_fee_pkr = Column(Integer, default=MONTHLY_PRICE_PKR, nullable=False)
    payment_method = Column(String(80), default="Raast / Bank Transfer", nullable=False)
    onboarded_date = Column(String(50), default="2026-11-01", nullable=False)
    cash_tax_rate = Column(Float, default=5.0, nullable=False)
    card_tax_rate = Column(Float, default=16.0, nullable=False)
    billing_cycle_end = Column(String(50), default="2026-12-08", nullable=False)
    # What staff type to sign in to this restaurant, e.g. "kababhouse". Unique (see tenancy.fill_codes).
    code = Column(String(30), nullable=True)


class TableSession(Base):
    __tablename__ = "table_sessions"

    id = Column(Integer, primary_key=True, index=True)
    table_id = Column(Integer, ForeignKey("restaurant_tables.id"), nullable=False, index=True)
    table_number = Column(Integer, nullable=False, index=True)
    is_open = Column(Boolean, default=True, nullable=False, index=True)
    payment_method = Column(String(50), nullable=True)  # CASH, CARD
    subtotal = Column(Float, default=0.0, nullable=False)
    tax_amount = Column(Float, default=0.0, nullable=False)
    total_amount = Column(Float, default=0.0, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)
    closed_at = Column(DateTime, nullable=True)

    table = relationship("RestaurantTable", back_populates="sessions")
    orders = relationship("Order", back_populates="session", cascade="all, delete-orphan")


class Order(Base):
    __tablename__ = "orders"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("table_sessions.id"), nullable=False, index=True)
    table_number = Column(Integer, nullable=False, index=True)
    ordered_by = Column(String(50), nullable=False)  # GUEST, WAITER
    status = Column(String(50), default="PENDING", nullable=False, index=True)  # NEEDS_APPROVAL, PENDING, COOKING, READY, SERVED, CANCELLED
    items = Column(JSON, default=list, nullable=False)  # [{item_id, name, price, qty, modifiers}]
    round_total = Column(Float, default=0.0, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)
    approved_at = Column(DateTime, nullable=True)  # only for orders that waited for approval
    cooking_at = Column(DateTime, nullable=True)
    ready_at = Column(DateTime, nullable=True)
    served_at = Column(DateTime, nullable=True)

    session = relationship("TableSession", back_populates="orders")


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    type = Column(String(50), nullable=False, index=True)  # GUEST_ALERT, ORDER_CREATED, ORDER_STATUS, TABLE_CHECKOUT, DELAYED_ALERT, SYSTEM
    title = Column(String(150), nullable=False)
    message = Column(Text, nullable=False)
    table_number = Column(Integer, nullable=True, index=True)
    is_read = Column(Boolean, default=False, nullable=False, index=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)



class ReceiptRecord(Base):
    __tablename__ = "receipt_records"
    id = Column(Integer, primary_key=True)
    session_id = Column(Integer, unique=True, nullable=False)
    data = Column(JSON, nullable=False)
    refunded_amount = Column(Float, default=0.0, nullable=False)

class RefundRecord(Base):
    __tablename__ = "refund_records"
    id = Column(Integer, primary_key=True)
    receipt_id = Column(Integer, ForeignKey("receipt_records.id"), nullable=False)
    amount = Column(Float, nullable=False)
    reason = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

class OrderRequestKey(Base):
    __tablename__ = "order_request_keys"
    key = Column(String(100), primary_key=True)
    fingerprint = Column(String(64), nullable=False)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)

class GuestFeedback(Base):
    __tablename__ = "guest_feedback"
    id = Column(Integer, primary_key=True)
    session_id = Column(Integer, unique=True, nullable=False)
    rating = Column(Integer, nullable=False)
    comment = Column(Text, default="", nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

class GuestTableKey(Base):
    __tablename__ = "guest_table_keys"
    table_id = Column(Integer, ForeignKey("restaurant_tables.id"), primary_key=True)
    token = Column(String(80), unique=True, nullable=False)

class PrintSettings(Base):
    """What the printed table QR cards show. One row per restaurant."""
    __tablename__ = "print_settings"
    id = Column(Integer, primary_key=True)
    logo = Column(Text, default="", nullable=False)  # small PNG/JPEG/WebP data URL, or empty
    wifi_name = Column(String(64), default="", nullable=False)
    wifi_password = Column(String(64), default="", nullable=False)
    note = Column(String(120), default="", nullable=False)
    note_ur = Column(String(120), default="", nullable=False)
    style = Column(String(20), default="forest", nullable=False)


class MenuDesign(Base):
    """How the guest menu looks on phones: theme, layout, picks and badges."""
    __tablename__ = "menu_design"
    id = Column(Integer, primary_key=True)
    options = Column(JSON, default=dict, nullable=False)


class MenuPrintSettings(Base):
    """How the owner likes the printed menu: format, sections shown and wording."""
    __tablename__ = "menu_print_settings"
    id = Column(Integer, primary_key=True)
    options = Column(JSON, default=dict, nullable=False)

class RefundRequestKey(Base):
    __tablename__ = "refund_request_keys"
    key = Column(String(100), primary_key=True)
    fingerprint = Column(String(64), nullable=False)
    refund_id = Column(Integer, ForeignKey("refund_records.id"), nullable=False)


class ServiceRequest(Base):
    __tablename__ = "service_requests"
    id = Column(Integer, primary_key=True)
    table_number = Column(Integer, nullable=False, index=True)
    kind = Column(String(40), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)
    resolved_at = Column(DateTime, nullable=True)


class GuestJourney(Base):
    __tablename__ = "guest_journeys"
    key = Column(String(64), primary_key=True)
    table_number = Column(Integer, nullable=False)
    viewed_at = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)
    cart_at = Column(DateTime, nullable=True)
    ordered_at = Column(DateTime, nullable=True)
    session_id = Column(Integer, nullable=True)


class LoyaltyMember(Base):
    __tablename__ = "loyalty_members"
    token_hash = Column(String(64), primary_key=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class LoyaltyVisit(Base):
    __tablename__ = "loyalty_visits"
    session_id = Column(Integer, ForeignKey("table_sessions.id"), primary_key=True)
    member_hash = Column(String(64), ForeignKey("loyalty_members.token_hash"), nullable=False, index=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class LoyaltyRedemption(Base):
    __tablename__ = "loyalty_redemptions"
    request_id = Column(String(100), primary_key=True)
    member_hash = Column(String(64), ForeignKey("loyalty_members.token_hash"), nullable=False, index=True)
    stamps = Column(Integer, nullable=False)
    reward = Column(String(160), nullable=False)
    actor = Column(String(80), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
