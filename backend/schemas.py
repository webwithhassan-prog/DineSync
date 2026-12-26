from typing import List, Optional, Any, Literal
from datetime import datetime
from pydantic import BaseModel, Field, field_validator
from menu_validation import photo


class MenuDetails(BaseModel):
    name_ur: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=1500)
    description_ur: str = Field(default="", max_length=1500)
    portion: str = Field(default="", max_length=100)
    portion_ur: str = Field(default="", max_length=100)
    dietary_tags: List[str] = Field(default_factory=list, max_length=12)
    allergens: List[str] = Field(default_factory=list, max_length=20)

    @field_validator("dietary_tags", "allergens")
    @classmethod
    def clean_labels(cls, values):
        if any(len(value) > 80 for value in values):
            raise ValueError("Keep each dietary or allergen label under 80 characters")
        return list(dict.fromkeys(value.strip() for value in values if value.strip()))


class MenuItemCreate(MenuDetails):
    name: str = Field(min_length=1, max_length=120)
    category: str = Field(min_length=1, max_length=50)
    price: float = Field(ge=0, le=10_000_000, allow_inf_nan=False)
    image_url: str
    is_available: bool = True
    modifiers: List[str] = Field(default_factory=list, max_length=30)
    stock_count: int = Field(default=15, ge=0, le=1_000_000, strict=True)
    station: str = "GRILL"

    _validate_photo = field_validator("image_url")(photo)
    _clean_modifiers = field_validator("modifiers")(MenuDetails.clean_labels)

    @field_validator("name", "category")
    @classmethod
    def meaningful_text(cls, value):
        if not value.strip():
            raise ValueError("Enter a name and category")
        return value.strip()


class MenuItemUpdate(BaseModel):
    name_ur: Optional[str] = Field(default=None, max_length=120)
    description: Optional[str] = Field(default=None, max_length=1500)
    description_ur: Optional[str] = Field(default=None, max_length=1500)
    portion: Optional[str] = Field(default=None, max_length=100)
    portion_ur: Optional[str] = Field(default=None, max_length=100)
    dietary_tags: Optional[List[str]] = Field(default=None, max_length=12)
    allergens: Optional[List[str]] = Field(default=None, max_length=20)
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    category: Optional[str] = Field(default=None, min_length=1, max_length=50)
    price: Optional[float] = Field(default=None, ge=0, le=10_000_000, allow_inf_nan=False)
    image_url: Optional[str] = None
    is_available: Optional[bool] = None
    modifiers: Optional[List[str]] = Field(default=None, max_length=30)
    stock_count: Optional[int] = Field(default=None, ge=0, le=1_000_000, strict=True)
    station: Optional[str] = None

    _validate_photo = field_validator("image_url")(photo)
    _clean_labels = field_validator("dietary_tags", "allergens", "modifiers")(lambda values: MenuDetails.clean_labels(values) if values is not None else None)
    _meaningful_text = field_validator("name", "category")(lambda value: MenuItemCreate.meaningful_text(value) if value is not None else None)


class MenuItemOut(MenuDetails):
    id: int
    name: str
    category: str
    price: float = Field(ge=0, allow_inf_nan=False)
    image_url: str
    is_available: bool
    modifiers: List[str]
    stock_count: int = Field(default=15, ge=0)
    station: str = "GRILL"

    class Config:
        from_attributes = True


class RestockRequest(BaseModel):
    qty: int = Field(default=15, gt=0, le=1_000_000, strict=True)


class OrderItemSchema(BaseModel):
    item_id: int
    name: str
    price: float = Field(ge=0, allow_inf_nan=False)
    qty: int = Field(gt=0, le=1000, strict=True)
    modifiers: List[str] = Field(default_factory=list, max_length=30)
    # Free-text note for the kitchen, e.g. "no onions". Never changes the price.
    note: str = Field(default="", max_length=140)

    _clean_modifiers = field_validator("modifiers")(MenuDetails.clean_labels)

    @field_validator("note")
    @classmethod
    def clean_note(cls, value: str) -> str:
        # Strip control characters and squeeze whitespace.
        return " ".join("".join(ch if ch.isprintable() else " " for ch in value).split())


class OrderCreate(BaseModel):
    journey_id: Optional[str] = Field(default=None, pattern=r"^[A-Za-z0-9_-]{20,100}$")
    request_id: Optional[str] = Field(default=None, min_length=16, max_length=100)
    ordered_by: Literal["GUEST", "WAITER"] = "GUEST"  # GUEST or WAITER
    pin: Optional[str] = Field(default=None, max_length=10)
    items: List[OrderItemSchema] = Field(min_length=1, max_length=100)


class OrderStatusUpdate(BaseModel):
    status: str  # PENDING, COOKING, READY, SERVED


class OrderOut(BaseModel):
    id: int
    session_id: int
    table_number: int
    ordered_by: str
    status: str
    items: List[OrderItemSchema] = Field(min_length=1, max_length=100)
    round_total: float
    created_at: datetime

    class Config:
        from_attributes = True


class TableSessionOut(BaseModel):
    id: int
    table_id: int
    table_number: int
    is_open: bool
    payment_method: Optional[str] = None
    subtotal: float
    tax_amount: float
    total_amount: float
    created_at: datetime
    closed_at: Optional[datetime] = None
    orders: List[OrderOut] = Field(default_factory=list)

    class Config:
        from_attributes = True


class RestaurantTableOut(BaseModel):
    id: int
    table_number: int
    status: str
    active_pin: Optional[str] = None
    active_alert: Optional[str] = None
    capacity: Optional[int] = 4
    section: Optional[str] = "Main Dining"
    pos_x: Optional[int] = 50
    pos_y: Optional[int] = 50
    guest_orders_blocked: bool = False
    active_session: Optional[TableSessionOut] = None

    class Config:
        from_attributes = True


class TableCreate(BaseModel):
    table_number: Optional[int] = Field(default=None, ge=1, le=9999, strict=True)
    capacity: int = Field(default=4, ge=1, le=100)
    section: str = Field(default="Main Dining", min_length=1, max_length=50)
    pos_x: Optional[int] = 50
    pos_y: Optional[int] = 50


class TableUpdate(BaseModel):
    capacity: Optional[int] = Field(default=None, ge=1, le=100)
    section: Optional[str] = Field(default=None, min_length=1, max_length=50)
    # Table codes are always four digits.
    active_pin: Optional[str] = Field(default=None, pattern=r"^\s*\d{4}\s*$")
    status: Optional[Literal["FREE", "OCCUPIED", "NEEDS_WATER", "NEEDS_NAPKINS", "NEEDS_WAITER", "BILL_REQUESTED"]] = None
    pos_x: Optional[int] = Field(default=None, ge=0, le=10_000)
    pos_y: Optional[int] = Field(default=None, ge=0, le=10_000)


class NotificationOut(BaseModel):
    id: int
    type: str
    title: str
    message: str
    table_number: Optional[int] = None
    is_read: bool = False
    created_at: datetime

    class Config:
        from_attributes = True


class VerifyPinRequest(BaseModel):
    pin: str = Field(default="", max_length=10)
    qr_token: str = Field(default="", max_length=80)


class AlertRequest(BaseModel):
    alert_type: str  # NEEDS_WATER, NEEDS_NAPKINS, NEEDS_WAITER, BILL_REQUESTED


class CheckoutRequest(BaseModel):
    expected_session_id: int = Field(gt=0)
    payment_method: str  # CASH, CARD
    override_tax_rate: Optional[float] = Field(default=None, ge=0, le=100, allow_inf_nan=False)


class DailyStatsOut(BaseModel):
    today_revenue: float
    total_orders: int
    active_tables: int
    top_selling_dishes: List[dict]


class RestaurantConfigOut(BaseModel):
    id: int
    restaurant_name: str
    owner_name: str = ""
    owner_phone: str = ""
    subscription_tier: str = "ENTERPRISE"  # LITE, PRO, ENTERPRISE
    subscription_status: str = "ACTIVE"  # ACTIVE, TRIAL, PAST_DUE, SUSPENDED
    monthly_fee_pkr: int = 9500
    billing_cycle_end: str = "2026-12-08"
    cash_tax_rate: float = 5.0
    card_tax_rate: float = 16.0
    service_charge_rate: float = 0.0
    require_table_code: bool = False
    simple_mode: bool = True
    guest_can_open_table: bool = False
    guest_max_per_dish: int = 10
    guest_max_items: int = 30
    guest_max_orders: int = 3
    approval_above: int = 10000

    class Config:
        from_attributes = True


class PreferencesUpdate(BaseModel):
    # Each setting is optional: missing means unchanged, so one switch can save on its own.
    simple_mode: Optional[bool] = None
    require_table_code: Optional[bool] = None
    guest_can_open_table: Optional[bool] = None
    guest_max_per_dish: Optional[int] = Field(default=None, ge=1, le=1000, strict=True)
    guest_max_items: Optional[int] = Field(default=None, ge=1, le=1000, strict=True)
    guest_max_orders: Optional[int] = Field(default=None, ge=1, le=60, strict=True)
    approval_above: Optional[int] = Field(default=None, ge=0, le=10_000_000, strict=True)


class TableBlockUpdate(BaseModel):
    blocked: bool


class TaxConfigUpdate(BaseModel):
    cash_tax_rate: float = Field(ge=0, le=100, allow_inf_nan=False)
    card_tax_rate: float = Field(ge=0, le=100, allow_inf_nan=False)
    # Missing means unchanged.
    service_charge_rate: Optional[float] = Field(default=None, ge=0, le=100, allow_inf_nan=False)
    require_table_code: Optional[bool] = None


class UpdateTierRequest(BaseModel):
    tier: str  # LITE, PRO, ENTERPRISE


class SaaSTenantClientOut(BaseModel):
    id: int
    name: str
    branch: str
    owner_name: str
    owner_phone: str
    tier: str
    status: str
    monthly_fee_pkr: int
    payment_method: str
    onboarded_date: str
    cash_tax_rate: float = 5.0
    card_tax_rate: float = 16.0
    billing_cycle_end: str = "2026-12-08"
    code: Optional[str] = None

    class Config:
        from_attributes = True


class DeveloperOverviewOut(BaseModel):
    mrr_pkr: int
    active_licenses_count: int
    platform_health_pct: Optional[float] = None
    pending_renewals_count: int
    live_tenant: RestaurantConfigOut
    clients: List[SaaSTenantClientOut]


class UpdateSubscriptionRequest(BaseModel):
    tier: Optional[str] = None
    status: Optional[str] = None
    restaurant_name: Optional[str] = None
    owner_name: Optional[str] = None
    owner_phone: Optional[str] = None
    monthly_fee_pkr: Optional[int] = None
    billing_cycle_end: Optional[str] = None
    cash_tax_rate: Optional[float] = Field(default=None, ge=0, le=100, allow_inf_nan=False)
    card_tax_rate: Optional[float] = Field(default=None, ge=0, le=100, allow_inf_nan=False)
    service_charge_rate: Optional[float] = Field(default=None, ge=0, le=100, allow_inf_nan=False)


Plan = Literal["LITE", "PRO", "ENTERPRISE"]
ClientStatus = Literal["ACTIVE", "TRIAL", "PAST_DUE", "SUSPENDED"]


def _upper(value):
    return value.strip().upper() if isinstance(value, str) else value


class OnboardClientRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    branch: str = Field(default="", max_length=120)
    owner_name: str = Field(default="", max_length=120)
    owner_phone: str = Field(default="", max_length=40)
    tier: Plan = "PRO"
    payment_method: str = Field(default="Raast / Bank Transfer", max_length=80)
    monthly_fee_pkr: Optional[int] = Field(default=None, ge=0, le=10_000_000)

    _upper_tier = field_validator("tier", mode="before")(_upper)


class UpdateClientRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    branch: Optional[str] = Field(default=None, max_length=120)
    owner_name: Optional[str] = Field(default=None, max_length=120)
    owner_phone: Optional[str] = Field(default=None, max_length=40)
    tier: Optional[Plan] = None
    status: Optional[ClientStatus] = None
    monthly_fee_pkr: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    payment_method: Optional[str] = Field(default=None, max_length=80)
    cash_tax_rate: Optional[float] = Field(default=None, ge=0, le=100, allow_inf_nan=False)
    card_tax_rate: Optional[float] = Field(default=None, ge=0, le=100, allow_inf_nan=False)
    billing_cycle_end: Optional[str] = Field(default=None, max_length=20)
    code: Optional[str] = Field(default=None, max_length=30)

    _upper_choices = field_validator("tier", "status", mode="before")(_upper)


class LoginRequest(BaseModel):
    # Restaurant code. Empty: the restaurant named in the request header (the main one by default).
    restaurant: str = Field(default="", max_length=60)
    username: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=1, max_length=256)
    remember: bool = False  # keep this device signed in

class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=12, max_length=256)

class RefundRequest(BaseModel):
    request_id: str = Field(min_length=16, max_length=100)
    amount: float = Field(gt=0, allow_inf_nan=False)
    reason: str = Field(min_length=1, max_length=500)

class FeedbackRequest(BaseModel):
    rating: int = Field(ge=1, le=5, strict=True)
    comment: str = Field(default="", max_length=1000)


LOGO_PREFIXES = ("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,")
LOGO_MAGIC = {"png": b"\x89PNG\r\n\x1a\n", "jpeg": b"\xff\xd8\xff", "webp": b"RIFF"}

class PrintSettingsIn(BaseModel):
    logo: str = Field(default="", max_length=400_000)
    wifi_name: str = Field(default="", max_length=64)
    wifi_password: str = Field(default="", max_length=64)
    note: str = Field(default="", max_length=120)
    note_ur: str = Field(default="", max_length=120)
    style: Literal["forest", "classic", "mono"] = "forest"

    @field_validator("wifi_name", "wifi_password", "note", "note_ur")
    @classmethod
    def strip_text(cls, value: str) -> str:
        return " ".join(value.split())

    @field_validator("logo")
    @classmethod
    def check_logo(cls, value: str) -> str:
        """Only a real PNG, JPEG or WebP picture. SVG is refused because it can carry scripts."""
        import base64, binascii
        value = value.strip()
        if not value: return ""
        prefix = next((p for p in LOGO_PREFIXES if value.startswith(p)), None)
        if prefix is None: raise ValueError("The logo must be a PNG, JPEG or WebP picture")
        try: data = base64.b64decode(value[len(prefix):], validate=True)
        except (binascii.Error, ValueError): raise ValueError("The logo picture could not be read")
        kind = prefix.split("/")[1].split(";")[0]
        if not data.startswith(LOGO_MAGIC[kind]) or (kind == "webp" and data[8:12] != b"WEBP"):
            raise ValueError("The logo picture could not be read")
        return value

class MenuDesignIn(BaseModel):
    theme: Literal["garden", "saffron", "charcoal", "ocean"] = "garden"
    layout: Literal["cards", "list", "grid", "classic"] = "cards"
    font: Literal["classic", "elegant", "modern"] = "classic"
    hero: Literal["full", "compact"] = "full"
    sections: bool = False
    show_descriptions: bool = True
    headline: str = Field(default="", max_length=60)
    headline_ur: str = Field(default="", max_length=60)
    tagline: str = Field(default="", max_length=140)
    tagline_ur: str = Field(default="", max_length=140)
    featured_title: str = Field(default="", max_length=40)
    featured: list[int] = Field(default_factory=list, max_length=6)
    badges: dict[int, Literal["new", "popular", "chef", "value"]] = Field(default_factory=dict, max_length=300)
    category_order: list[str] = Field(default_factory=list, max_length=60)

    @field_validator("headline", "headline_ur", "tagline", "tagline_ur", "featured_title")
    @classmethod
    def strip_text(cls, value: str) -> str:
        return " ".join(value.split())

    @field_validator("category_order")
    @classmethod
    def short_names(cls, value: list[str]) -> list[str]:
        return [name.strip()[:50] for name in value if name.strip()]

    @field_validator("featured")
    @classmethod
    def unique_ids(cls, value: list[int]) -> list[int]:
        return list(dict.fromkeys(value))


class MenuPrintSettingsIn(BaseModel):
    format: Literal["full", "half", "board", "specials"] = "full"
    style: Literal["forest", "classic", "mono"] = "forest"
    columns: Literal[1, 2] = 2
    text_size: Literal["small", "normal", "large"] = "normal"
    price_prefix: Literal["PKR", "Rs", "none"] = "PKR"
    title: str = Field(default="", max_length=60)
    subtitle: str = Field(default="Menu", max_length=80)
    footer: str = Field(default="", max_length=160)
    footer_ur: str = Field(default="", max_length=160)
    specials_heading: str = Field(default="Today's specials", max_length=40)
    show_descriptions: bool = True
    show_urdu: bool = True
    show_details: bool = True
    show_order_line: bool = True
    hide_sold_out: bool = False
    hidden_categories: list[str] = Field(default_factory=list, max_length=60)
    hidden_items: list[int] = Field(default_factory=list, max_length=1000)
    specials: list[int] = Field(default_factory=list, max_length=4)

    @field_validator("title", "subtitle", "footer", "footer_ur", "specials_heading")
    @classmethod
    def strip_text(cls, value: str) -> str:
        return " ".join(value.split())

    @field_validator("hidden_categories")
    @classmethod
    def short_names(cls, value: list[str]) -> list[str]:
        return [name.strip()[:50] for name in value if name.strip()]


class PrintSettingsOut(PrintSettingsIn):
    class Config:
        from_attributes = True
