"""AgriMart dashboards: what sold, what is left, and where. One function serves the vendor's own dashboard
(`vendor_id` given) and the Admin / Super Admin dashboard (all vendors, or one chosen)."""

from collections import defaultdict
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models import Order, OrderItem
from app.modules.catalog import service as catalog_service
from app.modules.catalog.models import CatalogListing
from app.modules.mart.schemas import (
    DashboardOut,
    DistrictRow,
    GroupRow,
    Kpis,
    ListingSummary,
    ProductRow,
    StatusCount,
    StockRow,
    StockSummary,
    TrendPoint,
)
from app.modules.mart.service import SOLD, base_category
from app.modules.vendors.models import Vendor
from app.modules.vendors.rules import DISTRICT_CODES

LOW_STOCK = 10


def _paise(n: int) -> float:
    return n / 100


def _en(name: dict) -> str:
    return (name or {}).get("en") or next(iter((name or {"": ""}).values()))


def _group(rows: list[tuple[str, str, int, int, int]]) -> list[GroupRow]:
    """(key, name, order_id, units, paise) → one row per key, biggest revenue first."""
    acc: dict[str, dict] = {}
    for key, name, order_id, units, paise in rows:
        g = acc.setdefault(key, {"name": name, "orders": set(), "units": 0, "paise": 0})
        g["orders"].add(order_id)
        g["units"] += units
        g["paise"] += paise
    out = [
        GroupRow(key=k, name=g["name"], orders=len(g["orders"]), units=g["units"], revenue=_paise(g["paise"]))
        for k, g in acc.items()
    ]
    return sorted(out, key=lambda r: -r.revenue)


def dashboard(
    db: Session,
    *,
    vendor_id: int | None = None,
    days: int = 30,
    district: str | None = None,
    category: str | None = None,
) -> DashboardOut:
    since_dt = utcnow() - timedelta(days=days)

    # Every AgriMart order line in the period (a line has a vendor; the shop's older product lines don't).
    query = (
        select(OrderItem, Order)
        .join(Order, Order.id == OrderItem.order_id)
        .where(OrderItem.vendor_id.is_not(None), Order.created_at >= since_dt)
    )
    if vendor_id is not None:
        query = query.where(OrderItem.vendor_id == vendor_id)
    if district:
        query = query.where(Order.district_code == district)
    if category:
        query = query.where(OrderItem.category.in_((category, f"{category}_organic")))
    lines = db.execute(query).all()

    vendors = {v.id: v for v in db.scalars(select(Vendor))}
    sold = [(i, o) for i, o in lines if o.status in SOLD and i.fulfilment != "cancelled"]

    order_status: dict[int, str] = {o.id: o.status for _, o in lines}
    sold_orders = {o.id for _, o in sold}
    revenue = sum(i.unit_price_paise * i.quantity for i, _ in sold)
    kpis = Kpis(
        orders=len(sold_orders),
        units=sum(i.quantity for i, _ in sold),
        revenue=_paise(revenue),
        average_order=_paise(revenue // len(sold_orders)) if sold_orders else 0.0,
        delivered_orders=sum(1 for s in order_status.values() if s == "delivered"),
        pending_payment=sum(1 for s in order_status.values() if s == "pending_payment"),
        cancelled=sum(1 for s in order_status.values() if s == "cancelled"),
        awaiting_dispatch=len({o.id for i, o in sold if i.fulfilment == "pending"}),
    )
    counts: dict[str, int] = defaultdict(int)
    for status in order_status.values():
        counts[status] += 1
    by_status = [StatusCount(status=s, count=c) for s, c in sorted(counts.items(), key=lambda kv: -kv[1])]

    # One point a day, including days with no sales, so the chart is a straight timeline.
    per_day: dict = defaultdict(lambda: {"orders": set(), "units": 0, "paise": 0})
    for i, o in sold:
        d = per_day[o.created_at.date()]
        d["orders"].add(o.id)
        d["units"] += i.quantity
        d["paise"] += i.unit_price_paise * i.quantity
    today = utcnow().date()
    trend = [
        TrendPoint(
            date=day,
            orders=len(per_day[day]["orders"]) if day in per_day else 0,
            units=per_day[day]["units"] if day in per_day else 0,
            revenue=_paise(per_day[day]["paise"]) if day in per_day else 0.0,
        )
        for day in (today - timedelta(days=n) for n in range(days - 1, -1, -1))
    ]

    products: dict[int, dict] = {}
    for i, _o in sold:
        if i.listing_id is None:
            continue
        p = products.setdefault(
            i.listing_id,
            {
                "name": _en(i.name),
                "vendor": vendors[i.vendor_id].trade_name if i.vendor_id in vendors else "",
                "units": 0,
                "paise": 0,
            },
        )
        p["units"] += i.quantity
        p["paise"] += i.unit_price_paise * i.quantity
    listing_ids = {
        c.id: c.public_id
        for c in db.scalars(select(CatalogListing).where(CatalogListing.id.in_(list(products) or [0])))
    }
    top_products = [
        ProductRow(
            listing_id=listing_ids.get(lid, ""),
            name=p["name"],
            vendor_name=p["vendor"],
            units=p["units"],
            revenue=_paise(p["paise"]),
        )
        for lid, p in sorted(products.items(), key=lambda kv: -kv[1]["paise"])[:10]
    ]

    district_rows: dict[str, dict] = {}
    for i, o in sold:
        key = o.district_code or "unknown"
        d = district_rows.setdefault(key, {"orders": set(), "units": 0, "paise": 0})
        d["orders"].add(o.id)
        d["units"] += i.quantity
        d["paise"] += i.unit_price_paise * i.quantity
    by_district = sorted(
        (
            DistrictRow(
                district_code=k,
                district_name=DISTRICT_CODES[k][0] if k in DISTRICT_CODES else "Not known",
                orders=len(d["orders"]),
                units=d["units"],
                revenue=_paise(d["paise"]),
            )
            for k, d in district_rows.items()
        ),
        key=lambda r: -r.revenue,
    )

    by_category = _group(
        [
            (
                base_category(i.category or "other"),
                base_category(i.category or "other").capitalize(),
                o.id,
                i.quantity,
                i.unit_price_paise * i.quantity,
            )
            for i, o in sold
        ]
    )
    by_vendor = (
        []
        if vendor_id is not None
        else _group(
            [
                (
                    str(i.vendor_id),
                    vendors[i.vendor_id].trade_name if i.vendor_id in vendors else "",
                    o.id,
                    i.quantity,
                    i.unit_price_paise * i.quantity,
                )
                for i, o in sold
            ]
        )
    )

    # Stock: every pack size of every product, with what sold in the period next to what is left.
    sold_by_variant: dict[int, dict] = defaultdict(lambda: {"units": 0, "paise": 0})
    for i, _ in sold:
        if i.variant_id is not None:
            sold_by_variant[i.variant_id]["units"] += i.quantity
            sold_by_variant[i.variant_id]["paise"] += i.unit_price_paise * i.quantity
    listing_query = select(CatalogListing).where(CatalogListing.kind == "product", CatalogListing.deleted_at.is_(None))
    if vendor_id is not None:
        listing_query = listing_query.where(CatalogListing.vendor_id == vendor_id)
    if category:
        listing_query = listing_query.where(CatalogListing.category.in_((category, f"{category}_organic")))
    listings = list(db.scalars(listing_query))
    table: list[StockRow] = []
    for listing in listings:
        vendor = vendors.get(listing.vendor_id)
        for v in listing.variants:
            s = sold_by_variant.get(v.id, {"units": 0, "paise": 0})
            table.append(
                StockRow(
                    listing_id=listing.public_id,
                    name=_en(listing.name),
                    variant_id=v.public_id,
                    pack=v.label,
                    vendor_name=vendor.trade_name if vendor else "",
                    category=base_category(listing.category),
                    stock=v.stock_qty or 0,
                    sold=s["units"],
                    revenue=_paise(s["paise"]),
                )
            )
    table.sort(key=lambda r: (-r.sold, r.name))
    low = [r for r in table if 0 < r.stock <= LOW_STOCK]
    out = [r for r in table if r.stock == 0]
    stock = StockSummary(
        units_in_stock=sum(r.stock for r in table),
        products=len(listings),
        pack_sizes=len(table),
        low=len(low),
        out=len(out),
        low_items=sorted(low, key=lambda r: r.stock)[:20],
        out_items=out[:20],
    )

    summary = {"live": 0, "waiting_approval": 0, "hidden_by_vendor": 0, "hidden_other": 0, "taken_down": 0}
    for listing in listings:
        vendor = vendors.get(listing.vendor_id)
        if listing.removed_at is not None:
            summary["taken_down"] += 1
        elif vendor is not None and catalog_service.is_visible(vendor, listing):
            summary["live"] += 1
        elif listing.approval_status == "pending":
            summary["waiting_approval"] += 1
        elif not listing.active:
            summary["hidden_by_vendor"] += 1
        else:
            summary["hidden_other"] += 1

    return DashboardOut(
        days=days,
        since=since_dt.date(),
        kpis=kpis,
        by_status=by_status,
        trend=trend,
        top_products=top_products,
        by_district=by_district,
        by_category=by_category,
        by_vendor=by_vendor,
        stock=stock,
        stock_table=table[:200],
        listings=ListingSummary(**summary),
    )
