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


class AdminPromotionIn(PromotionIn):
    """An ad Annadata's team makes for a vendor. It waits for a second admin's approval."""

    vendor_id: str = Field(max_length=36)
    complimentary_reason: str | None = Field(default=None, max_length=300)  # set: a free ad (no payment), and why
    # Districts the vendor doesn't serve yet are refused (district_not_offered) unless this is true: then they are
    # added to the vendor's districts and this product's first, so farmers there can open the product too.
    add_districts: bool = False


class OfflinePaymentIn(BaseModel):
    """Money Annadata's team collected for an approved ad."""

    method: Literal["cash", "upi", "bank", "cheque"]
    reference: str | None = Field(default=None, max_length=60)  # UTR, cheque or receipt number (not needed for cash)


class AdEditIn(BaseModel):
    """Only the fields sent are changed."""

    headline: str | None = Field(default=None, max_length=60)
    offer_price_paise: int | None = Field(default=None, ge=1, le=10**10)  # an "offer" ad only
    district_codes: list[str] | None = Field(default=None, min_length=1, max_length=100)
    end_date: date | None = None  # a paid ad's last day
    add_districts: bool = False  # admin only: also add new districts to the vendor and the product (see above)


class AdVendorOut(BaseModel):
    id: str
    name: str
    phone: str | None
    district: str | None


class DistrictOut(BaseModel):
    code: str
    name: str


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
    # in_review | rejected | pending_payment | scheduled | live | paused | ended | cancelled | removed (taken down)
    status: str
    starts_at: datetime | None
    ends_at: datetime | None
    paid_at: datetime | None
    showing_reason: str | None  # live but not reaching farmers right now, and why (hidden, out of stock…)
    removed_at: datetime | None
    removed_reason: str | None
    complimentary_reason: str | None  # a free ad, and why
    paused_at: datetime | None
    payment: PaymentOut | None
    created_at: datetime


class AdminPromotionOut(PromotionOut):
    vendor_id: str
    vendor_name: str
    vendor_phone: str | None
    created_by_name: str | None
    created_by_user_id: str | None  # the approver must be someone else
    removed_by_name: str | None
    reviewed_by_name: str | None
    reviewed_at: datetime | None
    review_note: str | None  # why it was rejected
    listing_districts: list[DistrictOut]  # where the product is offered: the districts the ad can be moved to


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
    review_count: int  # made by the team, waiting for approval
    two_person_approval: bool  # the admin who made an ad can't approve it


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
