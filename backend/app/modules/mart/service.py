"""AgriMart for farmers: browse vendors' products, fill a cart, place an order. Orders are the shop's own Order and
OrderItem rows (payment, stock release on cancel and the unpaid-order expiry job are shared with app.services.shop);
each item remembers its vendor, so every vendor fulfils its own items and the dashboards add them up."""

import logging

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError, not_found
from app.core.i18n import resolve
from app.core.security import utcnow
from app.models import Farmer, Order, OrderItem
from app.modules.catalog import rules as catalog_rules
from app.modules.catalog import service as catalog_service
from app.modules.catalog.media import media_url
from app.modules.catalog.models import CatalogListing, CatalogListingArea, CatalogVariant
from app.modules.mart.models import MartCartItem
from app.modules.mart.schemas import (
    MartCartLineOut,
    MartCartOut,
    MartDetailOut,
    MartProductOut,
    MartVariantOut,
)
from app.modules.vendors import rules as vendor_rules
from app.modules.vendors.models import Vendor
from app.services import shop
from app.services.payments import PaymentGateway

log = logging.getLogger("annadata.mart")

SOLD = ("paid", "confirmed", "shipped", "delivered")  # an order in one of these has been sold
ORGANIC = ("pesticides_organic", "fertilizers_organic")
FLOW = ("pending", "packed", "shipped", "delivered")


def _rupees(paise: int | None) -> float:
    return (paise or 0) / 100


def base_category(code: str) -> str:
    """What the farmer sees: organic pesticides sit under Pesticides, with an Organic tag."""
    return code.removesuffix("_organic")


def district_of(farmer: Farmer) -> str | None:
    if not farmer.district or farmer.state not in ("AP", "TG"):
        return None
    code = vendor_rules.district_code(farmer.district, farmer.state)
    return code if code in vendor_rules.DISTRICT_CODES else None


def address_district(address: dict) -> str | None:
    code = vendor_rules.district_code(address.get("district", ""), address.get("state", ""))
    return code if code in vendor_rules.DISTRICT_CODES else None


# ---------- Catalogue ----------


def _categories(filter_code: str) -> tuple[str, ...]:
    if filter_code == "organic":
        return ORGANIC
    if filter_code in ("pesticides", "fertilizers"):
        return (filter_code, f"{filter_code}_organic")
    return (filter_code,)


def browse(
    db: Session,
    *,
    category: str | None = None,
    crop: str | None = None,
    q: str | None = None,
    district: str | None = None,
    offset: int = 0,
    limit: int | None = 50,
) -> list[tuple[CatalogListing, Vendor]]:
    """Products a farmer can see and buy: live, approved vendor, licences valid, offered in their district."""
    query = (
        select(CatalogListing, Vendor)
        .join(Vendor, Vendor.id == CatalogListing.vendor_id)
        .where(CatalogListing.kind == "product", CatalogListing.deleted_at.is_(None))
        .order_by(CatalogListing.updated_at.desc(), CatalogListing.id.desc())
    )
    if category and category != "all":
        query = query.where(CatalogListing.category.in_(_categories(category)))
    if district:
        query = query.where(
            CatalogListing.id.in_(
                select(CatalogListingArea.listing_id).where(CatalogListingArea.district_code == district)
            )
        )
    rows = [(listing, vendor) for listing, vendor in db.execute(query) if catalog_service.is_visible(vendor, listing)]
    if crop:
        rows = [(lst, v) for lst, v in rows if not lst.crop_codes or crop in lst.crop_codes]
    if q:
        needle = q.strip().lower()
        rows = [
            (lst, v)
            for lst, v in rows
            if any(needle in n.lower() for n in lst.name.values()) or needle in (lst.brand or "").lower()
        ]
    return rows[offset:] if limit is None else rows[offset : offset + limit]


def get_product(db: Session, listing_public_id: str) -> tuple[CatalogListing, Vendor]:
    row = db.execute(
        select(CatalogListing, Vendor)
        .join(Vendor, Vendor.id == CatalogListing.vendor_id)
        .where(CatalogListing.public_id == listing_public_id, CatalogListing.kind == "product")
    ).first()
    if row is None or not catalog_service.is_visible(row[1], row[0]):
        raise not_found("product")
    return row


def product_out(listing: CatalogListing, vendor: Vendor, lang: str, badges: list[str] | None = None) -> MartProductOut:
    variants = [
        MartVariantOut(
            id=v.public_id,
            label=v.label,
            unit=v.unit,
            price=_rupees(v.price_paise),
            mrp=_rupees(v.mrp_paise or v.price_paise),
            discount_percent=round((v.mrp_paise - v.price_paise) * 100 / v.mrp_paise)
            if v.mrp_paise and v.mrp_paise > v.price_paise
            else 0,
            stock=v.stock_qty or 0,
            in_stock=(v.stock_qty or 0) > 0,
        )
        for v in listing.variants
    ]
    labels = {a.key: a.label for a in catalog_rules.ATTRIBUTES.get(listing.category, ())}
    details = [
        MartDetailOut(label=labels.get(k, k.replace("_", " ").capitalize()), value=v)
        for k, v in (listing.attributes or {}).items()
    ]
    photos = [media_url(k) for k in listing.image_keys or []]
    label = media_url(listing.label_image_key) if listing.label_image_key else None
    return MartProductOut(
        id=listing.public_id,
        name=resolve(listing.name, lang) or "",
        brand=listing.brand,
        category=base_category(listing.category),
        category_name=vendor_rules.CAPABILITIES[listing.category].name,
        organic=listing.category in ORGANIC,
        crop_codes=listing.crop_codes or [],
        description=resolve(listing.description, lang),
        images=photos + ([label] if label else []),
        label_image=label,
        details=details,
        variants=variants,
        from_price=min((v.price for v in variants if v.in_stock), default=min((v.price for v in variants), default=0)),
        licence_number=listing.product_licence_number,
        marketing_approval_state=vendor.state if listing.marketing_approval_doc_id else None,
        has_quality_report=listing.quality_report_doc_id is not None,
        seller=vendor.trade_name,
        enquiry_only=listing.enquiry_only,
        badges=badges or [],
    )


# ---------- Cart ----------


def _variant_by_public_id(db: Session, public_id: str) -> CatalogVariant:
    variant = db.scalar(select(CatalogVariant).where(CatalogVariant.public_id == public_id))
    if variant is None:
        raise not_found("product")
    return variant


def _sellable(db: Session, variant: CatalogVariant) -> tuple[CatalogListing, Vendor]:
    listing = db.get(CatalogListing, variant.listing_id)
    vendor = db.get(Vendor, listing.vendor_id) if listing else None
    if (
        listing is None
        or vendor is None
        or listing.kind != "product"
        or not catalog_service.is_visible(vendor, listing)
    ):
        raise AppError(404, "product_not_found", "This product isn't available any more")
    if listing.enquiry_only:
        raise AppError(422, "enquiry_only", "This product can't be bought in the app. Send an enquiry instead.")
    return listing, vendor


def set_cart_quantity(db: Session, farmer: Farmer, variant_public_id: str, quantity: int) -> None:
    variant = _variant_by_public_id(db, variant_public_id)
    item = db.scalar(
        select(MartCartItem).where(MartCartItem.farmer_id == farmer.id, MartCartItem.variant_id == variant.id)
    )
    if quantity == 0:
        if item is not None:
            db.delete(item)
        db.commit()
        return
    _sellable(db, variant)
    stock = variant.stock_qty or 0
    if quantity > stock:
        raise AppError(409, "insufficient_stock", f"Only {stock} left", {"available": stock})
    if item is None:
        db.add(MartCartItem(farmer_id=farmer.id, variant_id=variant.id, quantity=quantity))
    else:
        item.quantity = quantity
    db.commit()


def cart_items(db: Session, farmer_id: int) -> list[MartCartItem]:
    return list(db.scalars(select(MartCartItem).where(MartCartItem.farmer_id == farmer_id).order_by(MartCartItem.id)))


def delivery_fee_paise() -> int:
    return max(0, get_settings().mart_delivery_fee_rupees) * 100


def cart_out(db: Session, farmer: Farmer) -> MartCartOut:
    lines = []
    for item in cart_items(db, farmer.id):
        v = item.variant
        listing = db.get(CatalogListing, v.listing_id)
        vendor = db.get(Vendor, listing.vendor_id)
        ok = (
            catalog_service.is_visible(vendor, listing)
            and not listing.enquiry_only
            and (v.stock_qty or 0) >= item.quantity
        )
        image = (listing.image_keys or [None])[0] or listing.label_image_key
        lines.append(
            MartCartLineOut(
                variant_id=v.public_id,
                listing_id=listing.public_id,
                name=resolve(listing.name, farmer.preferred_language) or "",
                brand=listing.brand,
                pack=v.label,
                category=base_category(listing.category),
                image=media_url(image) if image else None,
                unit_price=_rupees(v.price_paise),
                mrp=_rupees(v.mrp_paise or v.price_paise),
                quantity=item.quantity,
                line_total=_rupees(v.price_paise * item.quantity),
                available=ok,
                stock=v.stock_qty or 0,
            )
        )
    total = sum(line.line_total for line in lines)
    mrp_total = sum(line.mrp * line.quantity for line in lines)
    return MartCartOut(
        items=lines,
        item_count=sum(line.quantity for line in lines),
        total=total,
        mrp_total=mrp_total,
        savings=max(0.0, mrp_total - total),
        delivery_fee=_rupees(delivery_fee_paise()) if lines else 0.0,
        payable=total + (_rupees(delivery_fee_paise()) if lines else 0.0),
    )


# ---------- Orders ----------


def reserve_variant(db: Session, variant_id: int, qty: int) -> bool:
    """Atomically take `qty` from a pack size's stock if enough is left."""
    res = db.execute(
        update(CatalogVariant)
        .where(CatalogVariant.id == variant_id, CatalogVariant.stock_qty >= qty)
        .values(stock_qty=CatalogVariant.stock_qty - qty)
    )
    return res.rowcount == 1


def place_order(
    db: Session, farmer: Farmer, address: dict, gateway: PaymentGateway, payment_method: str = "online"
) -> Order:
    items = cart_items(db, farmer.id)
    if not items:
        raise AppError(422, "cart_empty", "Your cart is empty")
    district = address_district(address)
    total = 0
    problems = []
    checked = []
    for item in items:
        v = item.variant
        try:
            listing, vendor = _sellable(db, v)
        except AppError as err:
            problems.append({"variant_id": v.public_id, "problem": err.code})
            continue
        served = {a.district_code for a in listing.areas}
        if district is not None and district not in served:
            problems.append({"variant_id": v.public_id, "problem": "not_delivered_here"})
            continue
        checked.append((item, listing, vendor))
        total += v.price_paise * item.quantity
    if problems:
        raise AppError(409, "cart_unavailable", "Some items can't be delivered or are no longer sold", problems)

    fee = delivery_fee_paise()
    cod = payment_method == "cod"
    if cod:
        settings = get_settings()
        if not settings.cod_enabled:
            raise AppError(422, "cod_not_available", "Cash on delivery is not available")
        if total > settings.cod_max_order_rupees * 100:
            raise AppError(
                422,
                "cod_limit_exceeded",
                f"Cash on delivery is only for orders up to ₹{settings.cod_max_order_rupees}",
                {"max_order": settings.cod_max_order_rupees},
            )

    short = []
    for item, _, _ in checked:
        if not reserve_variant(db, item.variant_id, item.quantity):
            short.append({"variant_id": item.variant.public_id, "available": item.variant.stock_qty or 0})
    if short:
        db.rollback()  # undo the reservations that did succeed
        raise AppError(409, "insufficient_stock", "Some items are out of stock", short)

    order = Order(
        farmer_id=farmer.id,
        status=shop.COD_CONFIRMED if cod else shop.PENDING,
        total_paise=total + fee,
        delivery_fee_paise=fee,
        mrp_total_paise=sum(
            (item.variant.mrp_paise or item.variant.price_paise) * item.quantity for item, _, _ in checked
        ),
        delivery_address=address,
        payment_provider="cod" if cod else gateway.name,
        district_code=district,
        items=[
            OrderItem(
                product_id=None,
                variant_id=item.variant_id,
                listing_id=listing.id,
                vendor_id=vendor.id,
                category=listing.category,
                image_key=(listing.image_keys or [None])[0] or listing.label_image_key,
                name=listing.name,
                pack_size=item.variant.label[:40],
                unit_price_paise=item.variant.price_paise,
                unit_mrp_paise=item.variant.mrp_paise or item.variant.price_paise,
                quantity=item.quantity,
            )
            for item, listing, vendor in checked
        ],
    )
    db.add(order)
    db.flush()
    if not cod:
        try:
            order.provider_order_id = gateway.create_order(order.total_paise, receipt=f"annadata-{order.id}")
        except Exception:
            db.rollback()  # no gateway order → no order, and stock goes back
            raise
    for item in items:
        db.delete(item)
    db.commit()
    db.refresh(order)
    return order


# ---------- Fulfilment (vendors, and Annadata for any vendor) ----------


def set_fulfilment(db: Session, order: Order, item: OrderItem, to: str, note: str | None) -> Order:
    if order.status not in (*SOLD,):
        raise AppError(409, "order_not_ready", "This order is unpaid or cancelled, so nothing can be sent yet")
    current = item.fulfilment
    if current in ("delivered", "cancelled"):
        raise AppError(409, "already_final", f"This item is already {current}")
    if to == "cancelled":
        if item.variant_id is not None:
            db.execute(
                update(CatalogVariant)
                .where(CatalogVariant.id == item.variant_id)
                .values(stock_qty=CatalogVariant.stock_qty + item.quantity)
            )
        item.fulfilment = "cancelled"
    else:
        if FLOW.index(to) <= FLOW.index(current):
            raise AppError(409, "wrong_step", f"This item is already {current}")
        item.fulfilment = to
        now = utcnow()
        if to == "shipped":
            item.shipped_at = now
        if to == "delivered":
            item.delivered_at = now
            item.shipped_at = item.shipped_at or now
    item.fulfil_note = (note or "").strip() or None
    _roll_up(order)
    db.commit()
    db.refresh(order)
    return order


def _roll_up(order: Order) -> None:
    """The order's own status follows its items."""
    live = [i for i in order.items if i.fulfilment != "cancelled"]
    if not live:
        order.status = "refund_pending" if order.paid_at and order.payment_provider != "cod" else "cancelled"
    elif all(i.fulfilment == "delivered" for i in live):
        order.status = "delivered"
        if order.payment_provider == "cod" and order.paid_at is None:
            order.paid_at = utcnow()  # the farmer paid the delivery person
    elif any(i.fulfilment in ("shipped", "delivered") for i in live) and order.status in ("paid", "confirmed"):
        order.status = "shipped"
