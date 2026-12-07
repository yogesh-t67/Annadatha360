from datetime import date, datetime

from pydantic import BaseModel, Field

# ---------- Farmer: catalogue, cart ----------


class MartVariantOut(BaseModel):
    id: str  # the pack size's public id: what the cart and orders refer to
    label: str
    unit: str
    price: float  # rupees
    mrp: float
    discount_percent: int
    stock: int
    in_stock: bool


class MartDetailOut(BaseModel):
    label: str
    value: str


class MartProductOut(BaseModel):
    id: str  # the listing's public id
    name: str  # in the farmer's language when the vendor gave one, else English
    brand: str | None
    category: str  # seeds | fertilizers | pesticides | tools | irrigation | …
    category_name: str
    organic: bool  # organic / bio: no licence, Annadata approved the product itself
    crop_codes: list[str]
    description: str | None
    images: list[str]  # photos first, then the pack label (URLs relative to the API host)
    label_image: str | None
    details: list[MartDetailOut]  # composition, dose, target pests… (the category's own details)
    variants: list[MartVariantOut]
    from_price: float
    licence_number: str | None
    marketing_approval_state: str | None  # "AP" | "TG" when the vendor uploaded one
    has_quality_report: bool
    seller: str
    enquiry_only: bool  # too expensive to buy in the app: farmer sends an enquiry instead
    # annadata_choice | festival_offer | best_seller | new | offer | organic (the app words each one)
    badges: list[str] = []


class DiagnosisProductsOut(BaseModel):
    category: str | None  # the diagnosis issue category: pest | disease | weed | nutrient_deficiency | …
    matched: bool  # true: named for the problem or the advised products; false: the category's best for the crop
    products: list[MartProductOut]


class ForTextIn(BaseModel):
    text: str = Field(min_length=1, max_length=4000)  # the advice: an Ask answer, or a guide step's title + body
    crop: str | None = Field(default=None, max_length=30)  # the crop it is about (crop code)
    topic: str | None = Field(default=None, pattern="^(fertilizer|pest|irrigation|harvest|general)$")  # guide step


class MartCartQuantityIn(BaseModel):
    quantity: int = Field(ge=0, le=100)  # 0 removes the item


class MartCartLineOut(BaseModel):
    variant_id: str
    listing_id: str
    name: str
    brand: str | None
    pack: str
    category: str
    image: str | None
    unit_price: float
    mrp: float
    quantity: int
    line_total: float
    available: bool  # false: hidden, sold out or not enough left; checkout fails until fixed
    stock: int


class MartCartOut(BaseModel):
    items: list[MartCartLineOut]
    item_count: int
    total: float  # the items
    mrp_total: float
    savings: float
    delivery_fee: float  # flat, per order; 0 for an empty cart
    payable: float  # items plus delivery: what the farmer pays


# ---------- Vendor and Admin: orders ----------


class FulfilItemIn(BaseModel):
    status: str = Field(pattern="^(packed|shipped|delivered|cancelled)$")
    note: str | None = Field(default=None, max_length=200)


class MartOrderItemOut(BaseModel):
    id: int
    listing_id: str | None
    variant_id: str | None
    name: str
    pack: str
    category: str | None
    quantity: int
    unit_price: float
    line_total: float
    vendor_id: str | None
    vendor_name: str | None
    fulfilment: str  # pending | packed | shipped | delivered | cancelled
    shipped_at: datetime | None
    delivered_at: datetime | None
    note: str | None


class MartOrderOut(BaseModel):
    id: int
    status: str
    payment_method: str  # online | cod
    paid_at: datetime | None
    created_at: datetime
    total: float  # the whole order, delivery included; vendors see only `vendor_total`
    delivery_fee: float = 0
    vendor_total: float | None = None  # this vendor's share, on the vendor's orders
    farmer_name: str | None
    farmer_phone: str  # masked for Admin, full for the vendor delivering it and the Super Admin
    district_code: str | None
    district_name: str | None
    address: dict
    items: list[MartOrderItemOut]


class MartOrderPage(BaseModel):
    total: int
    orders: list[MartOrderOut]


# ---------- Dashboards ----------


class Kpis(BaseModel):
    orders: int
    units: int
    revenue: float
    average_order: float
    delivered_orders: int
    pending_payment: int
    cancelled: int
    awaiting_dispatch: int  # paid or confirmed, nothing packed yet


class StatusCount(BaseModel):
    status: str
    count: int


class TrendPoint(BaseModel):
    date: date
    orders: int
    units: int
    revenue: float


class ProductRow(BaseModel):
    listing_id: str
    name: str
    vendor_name: str
    units: int
    revenue: float


class DistrictRow(BaseModel):
    district_code: str
    district_name: str
    orders: int
    units: int
    revenue: float


class GroupRow(BaseModel):
    key: str
    name: str
    orders: int
    units: int
    revenue: float


class StockRow(BaseModel):
    listing_id: str
    name: str
    variant_id: str
    pack: str
    vendor_name: str
    category: str
    stock: int  # left
    sold: int  # in the chosen period
    revenue: float


class StockSummary(BaseModel):
    units_in_stock: int
    products: int
    pack_sizes: int
    low: int
    out: int
    low_items: list[StockRow]
    out_items: list[StockRow]


class ListingSummary(BaseModel):
    live: int
    waiting_approval: int
    hidden_by_vendor: int
    hidden_other: int  # licence expired, account suspended…
    taken_down: int


class DashboardOut(BaseModel):
    days: int
    since: date
    kpis: Kpis
    by_status: list[StatusCount]
    trend: list[TrendPoint]
    top_products: list[ProductRow]
    by_district: list[DistrictRow]
    by_category: list[GroupRow]
    by_vendor: list[GroupRow]  # empty on a vendor's own dashboard
    stock: StockSummary
    stock_table: list[StockRow]  # every pack size: left, sold, revenue
    listings: ListingSummary


# ---------- Home sections and merchandising ----------


class MartHomeOut(BaseModel):
    featured: list[MartProductOut]  # pinned by Annadata
    best_sellers: list[MartProductOut]
    new: list[MartProductOut]
    offers: list[MartProductOut]
    for_crop: list[MartProductOut]  # suits the farmer's main crop
    crop: str | None


class RankPart(BaseModel):
    key: str
    label: str
    value: float
    max: float


class MerchRow(BaseModel):
    listing_id: str
    name: str
    vendor_id: str
    vendor_name: str
    vendor_annadata: bool  # the vendor is Annadata's own store (ranked higher)
    category: str
    visible: bool  # farmers can see it now
    hidden_reason: str | None
    featured: bool
    priority: int
    highlight: str | None
    score: float
    parts: list[RankPart]
    units_30d: int
    stock: int
    discount_percent: int
    badges: list[str]


class MerchOut(BaseModel):
    rules: list[dict]  # how the ranking works, in words, for the admin page
    rows: list[MerchRow]


class PromotionIn(BaseModel):
    featured: bool = False
    priority: int = Field(default=0, ge=-50, le=50)
    highlight: str | None = Field(default=None, pattern="^(annadata_choice|festival_offer)$")


class AnnadataVendorIn(BaseModel):
    value: bool
