"""Which AgriMart products come first, and which carry a badge. One score per product, worked out from what
the farmer can see (stock, offer, completeness, how well it sells, how new it is) plus Annadata's own push
(featured, priority). The breakdown is kept so the admin page can show exactly why a product ranks where it does.

Rules (weights are the maximum each part can add):
  Sales        up to 25   units sold in the last 30 days (50 units or more = full marks)
  In stock     15         at least one pack size in stock; -40 when everything is sold out
  Offer        up to 10   discount against MRP (30% or more = full marks)
  Complete     up to 15   label image 5, photos 3, description 2, licence and documents 5
  New          5          listed in the last 14 days
  Crop match   10         only when the farmer is browsing for a crop the product suits
  Annadata     20         the product belongs to Annadata's own store (a vendor Annadata marks as its own)
  Featured     30         switched on by Annadata
  Priority     -50..+50   Annadata's manual push or demotion
"""

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models import Order, OrderItem
from app.modules.catalog import rules as catalog_rules
from app.modules.catalog.models import CatalogListing
from app.modules.mart.service import SOLD, base_category
from app.modules.vendors.models import Vendor

RULES = [
    {
        "key": "sales",
        "label": "Sales in 30 days",
        "max": 25,
        "help": "Units sold recently. 50 or more earns the full 25.",
    },
    {"key": "stock", "label": "In stock", "max": 15, "help": "Something to buy. Sold-out products lose 40."},
    {"key": "offer", "label": "Offer", "max": 10, "help": "Discount against MRP. 30% or more earns the full 10."},
    {
        "key": "complete",
        "label": "Complete listing",
        "max": 15,
        "help": "Label image, photos, description, licence and documents.",
    },
    {"key": "fresh", "label": "New", "max": 5, "help": "Listed in the last 14 days."},
    {"key": "crop", "label": "Crop match", "max": 10, "help": "Suits the crop the farmer is shopping for."},
    {
        "key": "house",
        "label": "Annadata's own store",
        "max": 20,
        "help": "Products sold by Annadata's own vendor account rank higher.",
    },
    {"key": "featured", "label": "Featured by Annadata", "max": 30, "help": "Switched on in Merchandising."},
    {
        "key": "priority",
        "label": "Annadata priority",
        "max": 50,
        "help": "Manual push (+) or demotion (-), up to 50 either way.",
    },
]
HIGHLIGHTS = ("annadata_choice", "festival_offer")
BEST_SELLER_MIN_UNITS = 5


@dataclass
class Rank:
    score: float
    parts: dict[str, float]
    units_30d: int
    badges: list[str] = field(default_factory=list)


def sold_units_30d(db: Session) -> dict[int, int]:
    since = utcnow() - timedelta(days=30)
    rows = db.execute(
        select(OrderItem.listing_id, OrderItem.quantity)
        .join(Order, Order.id == OrderItem.order_id)
        .where(
            OrderItem.listing_id.is_not(None),
            Order.created_at >= since,
            Order.status.in_(SOLD),
            OrderItem.fulfilment != "cancelled",
        )
    )
    units: dict[int, int] = defaultdict(int)
    for listing_id, qty in rows:
        units[listing_id] += qty
    return units


def _discount(listing: CatalogListing) -> int:
    best = 0
    for v in listing.variants:
        if v.mrp_paise and v.mrp_paise > v.price_paise:
            best = max(best, round((v.mrp_paise - v.price_paise) * 100 / v.mrp_paise))
    return best


def rank_all(db: Session, listings: list[CatalogListing], crop: str | None = None) -> dict[int, Rank]:
    units = sold_units_30d(db)
    now = utcnow()
    house = set(db.scalars(select(Vendor.id).where(Vendor.is_annadata.is_(True))))
    out: dict[int, Rank] = {}
    for listing in listings:
        u = units.get(listing.id, 0)
        in_stock = any((v.stock_qty or 0) > 0 for v in listing.variants)
        discount = _discount(listing)
        complete = (
            (5 if listing.label_image_key else 0)
            + (3 if listing.image_keys else 0)
            + (2 if listing.description else 0)
            + (5 if listing.category not in catalog_rules.COMPLIANCE_CATEGORIES else 0)
        )
        if (
            listing.category in catalog_rules.COMPLIANCE_CATEGORIES
            and listing.product_licence_number
            and listing.marketing_approval_doc_id
            and listing.quality_report_doc_id
        ):
            complete += 5
        made = listing.created_at
        if made is not None and made.tzinfo is None:
            made = made.replace(tzinfo=now.tzinfo)  # SQLite hands back naive times; Postgres aware ones
        fresh = bool(made and (now - made).days <= 14)
        parts = {
            "sales": round(min(u / 50, 1) * 25, 1),
            "stock": 15.0 if in_stock else -40.0,
            "offer": round(min(discount / 30, 1) * 10, 1),
            "complete": float(complete),
            "fresh": 5.0 if fresh else 0.0,
            "crop": 10.0 if crop and crop in (listing.crop_codes or []) else 0.0,
            "house": 20.0 if listing.vendor_id in house else 0.0,
            "featured": 30.0 if listing.featured else 0.0,
            "priority": float(max(-50, min(50, listing.priority or 0))),
        }
        badges = []
        if listing.highlight in HIGHLIGHTS:
            badges.append(listing.highlight)
        if fresh:
            badges.append("new")
        if discount >= 15:
            badges.append("offer")
        if listing.category.endswith("_organic"):
            badges.append("organic")
        out[listing.id] = Rank(score=round(sum(parts.values()), 1), parts=parts, units_30d=u, badges=badges)

    # Best sellers: the top three of each category with real sales, so the badge means something.
    by_category: dict[str, list[tuple[int, int]]] = defaultdict(list)
    for listing in listings:
        by_category[base_category(listing.category)].append((out[listing.id].units_30d, listing.id))
    for rows in by_category.values():
        for units_sold, listing_id in sorted(rows, reverse=True)[:3]:
            if units_sold >= BEST_SELLER_MIN_UNITS:
                out[listing_id].badges.append("best_seller")
    return out
