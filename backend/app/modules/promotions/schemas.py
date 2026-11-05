from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

Placement = Literal["top_banner", "home_feed", "both"]
Plan = Literal["daily", "weekly", "monthly"]
Tag = Literal["offer", "new", "none"]


class QuoteIn(BaseModel):
    placement: Placement
    plan: Plan
    quantity: int = Field(ge=1, le=90)
    districts: int = Field(ge=1, le=100)


class QuoteOut(BaseModel):
    days: int
    rate_paise: int
    subtotal_paise: int
    discount_paise: int
    gst_paise: int
    total_paise: int


class AdTeluguIn(BaseModel):
    """The vendor's own Telugu for the ad. Empty boxes are translated automatically."""

    vendor_name: str | None = Field(default=None, max_length=160)
    brand: str | None = Field(default=None, max_length=80)
    unit: str | None = Field(default=None, max_length=60)
    headline: str | None = Field(default=None, max_length=60)


class PromotionIn(BaseModel):
    listing_id: str = Field(max_length=36)
    variant_id: str = Field(max_length=36)  # the pack or rate the ad shows
    tag: Tag = "none"
    offer_price_paise: int | None = Field(default=None, ge=1, le=10**10)  # required for tag "offer"
    headline: str | None = Field(default=None, max_length=60)
    placement: Placement
    plan: Plan
    quantity: int = Field(ge=1, le=90)
    district_codes: list[str] = Field(min_length=1, max_length=100)
    start_date: date | None = None  # default today
    telugu: AdTeluguIn | None = None


class PayIn(BaseModel):
    """Payment details from the checkout. Demo: any details succeed; only masked ones are kept."""

    method: Literal["upi", "card", "netbanking"]
    upi_id: str | None = Field(default=None, max_length=100)
    card_number: str | None = Field(default=None, max_length=30)
    card_name: str | None = Field(default=None, max_length=100)
    card_expiry: str | None = Field(default=None, max_length=7)
    card_cvv: str | None = Field(default=None, max_length=4)  # checked for shape only, never stored
    bank: str | None = Field(default=None, max_length=80)


class PaymentOut(BaseModel):
    id: str
    receipt_no: str
    amount_paise: int
    method: str
    method_name: str
    method_detail: str
    gateway: str
    gateway_order_id: str
    gateway_payment_id: str
    status: str
    paid_by_name: str | None
    paid_by_email: str | None
    paid_at: datetime


class PromotionOut(BaseModel):
    id: str
    listing_id: str
    product_name: str
    brand: str | None
    kind: str
    image_url: str | None
    pack_label: str
    tag: str
    tag_name: str
    headline: str | None
    # The ad in Telugu, per field (title, vendor_name, brand, unit, headline); missing = shown in English
    telugu: dict[str, str]
    telugu_typed: list[str]  # the fields the vendor wrote in Telugu themselves
    mrp_paise: int | None
    price_paise: int
    offer_price_paise: int | None
    discount_percent: int | None  # on the card: offer (or price) against MRP
    placement: str
    placement_name: str
    plan: str
    plan_name: str
    quantity: int
    days: int
    district_codes: list[str]
    district_names: list[str]
    start_date: date
    rate_paise: int
    subtotal_paise: int
    discount_paise: int
    gst_paise: int
    total_paise: int
    # pending_payment | scheduled | live | ended | cancelled | removed (taken down by Annadata)
    status: str
    starts_at: datetime | None
    ends_at: datetime | None
    paid_at: datetime | None
    showing_reason: str | None  # live but not reaching farmers right now, and why (hidden, out of stock…)
    removed_at: datetime | None
    removed_reason: str | None
    payment: PaymentOut | None
    created_at: datetime


class AdminPromotionOut(PromotionOut):
    vendor_id: str
    vendor_name: str
    vendor_phone: str | None
    created_by_name: str | None
    removed_by_name: str | None


class SummaryOut(BaseModel):
    revenue_paise: int  # total collected, GST included
    gst_paise: int
    revenue_this_month_paise: int
    paid_count: int
    live_count: int
    scheduled_count: int
    pending_count: int
    removed_count: int
    vendors_count: int


class RateIn(BaseModel):
    placement: Literal["top_banner", "home_feed"]
    daily_paise: int = Field(ge=100, le=10**8)
    weekly_paise: int = Field(ge=100, le=10**8)
    monthly_paise: int = Field(ge=100, le=10**8)


class RateOut(RateIn):
    name: str
    description: str


class RemoveIn(BaseModel):
    reason: str = Field(min_length=3, max_length=300)
