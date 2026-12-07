"""AgriMart API. Farmers: browse, cart, order (payment, cancelling and order history use the shop's /orders routes).
Vendors: orders for their own products, packing and delivery, their dashboard. Admin and Super Admin: every order,
every vendor's products and stock, and the AgriMart dashboard."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, select

from app.api.deps import CurrentFarmer, DbSession
from app.api.v1.shop import Gateway
from app.api.v1.shop import order_out as farmer_order_out
from app.core.errors import AppError, not_found
from app.models import Diagnosis, Farmer, Order, OrderItem
from app.modules.audit.service import record
from app.modules.catalog.models import CatalogListing, CatalogVariant
from app.modules.iam.deps import Principal, require
from app.modules.iam.permissions import P
from app.modules.mart import rank, recommend, service, stats
from app.modules.mart.schemas import (
    AnnadataVendorIn,
    DashboardOut,
    DiagnosisProductsOut,
    ForTextIn,
    FulfilItemIn,
    MartCartOut,
    MartCartQuantityIn,
    MartHomeOut,
    MartOrderItemOut,
    MartOrderOut,
    MartOrderPage,
    MartProductOut,
    MerchOut,
    MerchRow,
    PromotionIn,
    RankPart,
)
from app.modules.vendors.models import Vendor
from app.modules.vendors.rules import DISTRICT_CODES
from app.schemas.shop import OrderOut, PlaceOrderIn

router = APIRouter(tags=["agri-mart"])

VendorSeller = Annotated[Principal, Depends(require(P.VENDOR_CATALOG_EDIT))]
MartAdmin = Annotated[Principal, Depends(require(P.CATALOG_REVIEW))]


def _mask(phone: str) -> str:
    return phone[:3] + "•" * max(0, len(phone) - 6) + phone[-3:]


# ---------- Farmers ----------


SORTS = "^(relevance|price_low|price_high|new|best_selling)$"


@router.get("/mart/products", response_model=list[MartProductOut])
def products(
    farmer: CurrentFarmer,
    db: DbSession,
    category: Annotated[str | None, Query(max_length=30)] = None,
    crop: Annotated[str | None, Query(max_length=30)] = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    district: Annotated[str | None, Query(max_length=60)] = None,
    sort: Annotated[str, Query(pattern=SORTS)] = "relevance",
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
):
    """Products on sale where the farmer is (their district, unless another is asked for), best first."""
    where = district or service.district_of(farmer)
    rows = service.browse(db, category=category, crop=crop, q=q, district=where, limit=None)
    ranks = rank.rank_all(db, [lst for lst, _ in rows], crop=crop)
    key = {
        "relevance": lambda r: -ranks[r[0].id].score,
        "price_low": lambda r: min((v.price_paise for v in r[0].variants), default=0),
        "price_high": lambda r: -max((v.price_paise for v in r[0].variants), default=0),
        "new": lambda r: -(r[0].created_at.timestamp() if r[0].created_at else 0),
        "best_selling": lambda r: -ranks[r[0].id].units_30d,
    }[sort]
    rows.sort(key=key)
    return [
        service.product_out(lst, v, farmer.preferred_language, ranks[lst.id].badges)
        for lst, v in rows[offset : offset + limit]
    ]


@router.get("/mart/home", response_model=MartHomeOut)
def mart_home(farmer: CurrentFarmer, db: DbSession, limit: Annotated[int, Query(ge=1, le=30)] = 10):
    """AgriMart front page: what Annadata pinned, what sells, what is new, offers, and what suits the farmer."""
    rows = service.browse(db, district=service.district_of(farmer), limit=None)
    crop = farmer.primary_crop_code
    ranks = rank.rank_all(db, [lst for lst, _ in rows], crop=crop)
    ordered = sorted(rows, key=lambda r: -ranks[r[0].id].score)

    def pick(test, order=None):
        chosen = [r for r in (order or ordered) if test(r[0], ranks[r[0].id])][:limit]
        return [service.product_out(lst, v, farmer.preferred_language, ranks[lst.id].badges) for lst, v in chosen]

    by_sales = sorted(rows, key=lambda r: -ranks[r[0].id].units_30d)
    return MartHomeOut(
        featured=pick(lambda lst, _r: lst.featured),
        best_sellers=pick(lambda _l, r: "best_seller" in r.badges, by_sales),
        new=pick(lambda _l, r: "new" in r.badges),
        offers=pick(lambda _l, r: "offer" in r.badges),
        for_crop=pick(lambda lst, _r: bool(crop) and (not lst.crop_codes or crop in lst.crop_codes)),
        crop=crop,
    )


@router.get("/mart/for-diagnosis/{diagnosis_id}", response_model=DiagnosisProductsOut)
def for_diagnosis(diagnosis_id: int, farmer: CurrentFarmer, db: DbSession):
    """Products that may help with what this photo diagnosis found: for its crop, sold in the farmer's district,
    matched on the problem and the products its advice names (`matched`), else the category's best for the crop.
    Never a banned or restricted pesticide. Empty for a healthy plant or a problem nothing can be bought for."""
    diagnosis = db.get(Diagnosis, diagnosis_id)
    if diagnosis is None or diagnosis.farmer_id != farmer.id:
        raise not_found("diagnosis")
    found = recommend.for_diagnosis(db, farmer, diagnosis)
    badges = rank.rank_all(db, [lst for lst, _, _ in found.products], crop=diagnosis.crop_code)
    return DiagnosisProductsOut(
        category=found.category,
        matched=found.matched,
        products=[
            service.product_out(lst, v, farmer.preferred_language, badges[lst.id].badges)
            for lst, v, _ in found.products
        ],
    )


@router.post("/mart/for-text", response_model=DiagnosisProductsOut)
def for_text(body: ForTextIn, farmer: CurrentFarmer, db: DbSession):
    """Products an advice text names (an Ask answer, a crop guide step), for the crop, sold in the farmer's
    district: "top-dress with urea" → urea. With a guide `topic` only that kind of product, and its best for the
    crop when the step names none (`matched` false). Never a banned or restricted pesticide."""
    found = recommend.for_text(db, farmer, body.text, crop=body.crop, topic=body.topic)
    badges = rank.rank_all(db, [lst for lst, _, _ in found.products], crop=body.crop)
    return DiagnosisProductsOut(
        category=found.category,
        matched=found.matched,
        products=[
            service.product_out(lst, v, farmer.preferred_language, badges[lst.id].badges)
            for lst, v, _ in found.products
        ],
    )


@router.get("/mart/products/{listing_id}", response_model=MartProductOut)
def product(listing_id: str, farmer: CurrentFarmer, db: DbSession):
    listing, vendor = service.get_product(db, listing_id)
    badges = rank.rank_all(db, [listing])[listing.id].badges
    return service.product_out(listing, vendor, farmer.preferred_language, badges)


@router.get("/mart/cart", response_model=MartCartOut)
def get_cart(farmer: CurrentFarmer, db: DbSession):
    return service.cart_out(db, farmer)


@router.put("/mart/cart/items/{variant_id}", response_model=MartCartOut)
def set_cart_item(variant_id: str, body: MartCartQuantityIn, farmer: CurrentFarmer, db: DbSession):
    service.set_cart_quantity(db, farmer, variant_id, body.quantity)
    return service.cart_out(db, farmer)


@router.delete("/mart/cart/items/{variant_id}", response_model=MartCartOut)
def remove_cart_item(variant_id: str, farmer: CurrentFarmer, db: DbSession):
    service.set_cart_quantity(db, farmer, variant_id, 0)
    return service.cart_out(db, farmer)


@router.post("/mart/orders", response_model=OrderOut, status_code=201)
def place_order(body: PlaceOrderIn, farmer: CurrentFarmer, db: DbSession, gateway: Gateway):
    order = service.place_order(db, farmer, body.address.model_dump(), gateway, body.payment_method)
    return farmer_order_out(order, farmer.preferred_language)


# ---------- Orders as vendors and Annadata see them ----------


def _order_view(db, order: Order, *, vendor_id: int | None, full_phone: bool) -> MartOrderOut:
    farmer = db.get(Farmer, order.farmer_id)
    vendors = {
        v.id: v
        for v in db.scalars(select(Vendor).where(Vendor.id.in_({i.vendor_id for i in order.items if i.vendor_id})))
    }
    listings = {
        listing.id: listing.public_id
        for listing in db.scalars(
            select(CatalogListing).where(CatalogListing.id.in_({i.listing_id for i in order.items if i.listing_id}))
        )
    }
    variants = {
        v.id: v.public_id
        for v in db.scalars(
            select(CatalogVariant).where(CatalogVariant.id.in_({i.variant_id for i in order.items if i.variant_id}))
        )
    }
    shown = [i for i in order.items if i.vendor_id is not None and (vendor_id is None or i.vendor_id == vendor_id)]
    items = [
        MartOrderItemOut(
            id=i.id,
            listing_id=listings.get(i.listing_id),
            variant_id=variants.get(i.variant_id),
            name=(i.name or {}).get("en") or next(iter((i.name or {"": ""}).values())),
            pack=i.pack_size,
            category=i.category,
            quantity=i.quantity,
            unit_price=i.unit_price_paise / 100,
            line_total=i.unit_price_paise * i.quantity / 100,
            vendor_id=vendors[i.vendor_id].public_id if i.vendor_id in vendors else None,
            vendor_name=vendors[i.vendor_id].trade_name if i.vendor_id in vendors else None,
            fulfilment=i.fulfilment,
            shipped_at=i.shipped_at,
            delivered_at=i.delivered_at,
            note=i.fulfil_note,
        )
        for i in shown
    ]
    phone = farmer.phone if farmer else ""
    return MartOrderOut(
        id=order.id,
        status=order.status,
        payment_method="cod" if order.payment_provider == "cod" else "online",
        paid_at=order.paid_at,
        created_at=order.created_at,
        total=order.total_paise / 100,
        delivery_fee=order.delivery_fee_paise / 100,
        vendor_total=sum(i.line_total for i in items) if vendor_id is not None else None,
        farmer_name=(order.delivery_address or {}).get("name") or (farmer.name if farmer else None),
        farmer_phone=phone if full_phone else _mask(phone),
        district_code=order.district_code,
        district_name=DISTRICT_CODES[order.district_code][0] if order.district_code in DISTRICT_CODES else None,
        address=order.delivery_address or {},
        items=items,
    )


def _page(db, query, *, vendor_id: int | None, full_phone: bool, offset: int, limit: int) -> MartOrderPage:
    total = db.scalar(select(func.count()).select_from(query.order_by(None).subquery())) or 0
    orders = db.scalars(query.order_by(Order.id.desc()).offset(offset).limit(limit)).unique().all()
    return MartOrderPage(
        total=total, orders=[_order_view(db, o, vendor_id=vendor_id, full_phone=full_phone) for o in orders]
    )


def _item(db, item_id: int, vendor_id: int | None) -> tuple[Order, OrderItem]:
    item = db.get(OrderItem, item_id)
    if item is None or item.vendor_id is None or (vendor_id is not None and item.vendor_id != vendor_id):
        raise not_found("order item")
    return db.get(Order, item.order_id), item


# Vendors


@router.get("/erp/vendor/mart/orders", response_model=MartOrderPage)
def vendor_orders(
    principal: VendorSeller,
    db: DbSession,
    status: Annotated[str | None, Query(pattern="^(pending|packed|shipped|delivered|cancelled)$")] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
):
    """Orders with this vendor's products in them. Unpaid and cancelled orders aren't shown: nothing to send."""
    vendor_id = _my_vendor(principal)
    mine = select(OrderItem.order_id).where(OrderItem.vendor_id == vendor_id)
    if status:
        mine = mine.where(OrderItem.fulfilment == status)
    query = select(Order).where(Order.id.in_(mine), Order.status.in_(service.SOLD))
    return _page(db, query, vendor_id=vendor_id, full_phone=True, offset=offset, limit=limit)


@router.post("/erp/vendor/mart/items/{item_id}/status", response_model=MartOrderOut)
def vendor_item_status(item_id: int, body: FulfilItemIn, principal: VendorSeller, db: DbSession, request: Request):
    vendor_id = _my_vendor(principal)
    order, item = _item(db, item_id, vendor_id)
    service.set_fulfilment(db, order, item, body.status, body.note)
    record(
        db,
        "erp.mart.item_status",
        "order_item",
        item.id,
        actor_id=principal.user.id,
        request=request,
        status=body.status,
    )
    db.commit()
    return _order_view(db, order, vendor_id=vendor_id, full_phone=True)


@router.get("/erp/vendor/mart/dashboard", response_model=DashboardOut)
def vendor_dashboard(
    principal: VendorSeller,
    db: DbSession,
    days: Annotated[int, Query(ge=1, le=365)] = 30,
    district: Annotated[str | None, Query(max_length=60)] = None,
    category: Annotated[str | None, Query(max_length=30)] = None,
):
    return stats.dashboard(db, vendor_id=_my_vendor(principal), days=days, district=district, category=category)


def _my_vendor(principal: Principal) -> int:
    if principal.vendor_id is None:
        raise AppError(403, "not_a_vendor", "This account doesn't belong to a vendor")
    return principal.vendor_id


# Annadata


@router.get("/erp/admin/mart/orders", response_model=MartOrderPage)
def admin_orders(
    principal: MartAdmin,
    db: DbSession,
    status: Annotated[str | None, Query(max_length=20)] = None,
    vendor: Annotated[str | None, Query(max_length=36)] = None,
    district: Annotated[str | None, Query(max_length=60)] = None,
    q: Annotated[str | None, Query(max_length=60)] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
):
    """Every AgriMart order (those with vendors' products in them), newest first."""
    mart = select(OrderItem.order_id).where(OrderItem.vendor_id.is_not(None))
    if vendor:
        vendor_row = db.scalar(select(Vendor).where(Vendor.public_id == vendor))
        mart = mart.where(OrderItem.vendor_id == (vendor_row.id if vendor_row else -1))
    query = select(Order).where(Order.id.in_(mart))
    if status:
        query = query.where(Order.status == status)
    if district:
        query = query.where(Order.district_code == district)
    if q:
        term = q.strip()
        farmer_ids = select(Farmer.id).where(Farmer.phone.contains(term) | Farmer.name.ilike(f"%{term}%"))
        query = query.where(Order.id == int(term) if term.isdigit() else Order.farmer_id.in_(farmer_ids))
    return _page(db, query, vendor_id=None, full_phone=principal.has(P.FARMERS_CONTACT), offset=offset, limit=limit)


@router.get("/erp/admin/mart/orders/{order_id}", response_model=MartOrderOut)
def admin_order(order_id: int, principal: MartAdmin, db: DbSession):
    order = db.get(Order, order_id)
    if order is None or not any(i.vendor_id for i in order.items):
        raise not_found("order")
    return _order_view(db, order, vendor_id=None, full_phone=principal.has(P.FARMERS_CONTACT))


@router.post("/erp/admin/mart/items/{item_id}/status", response_model=MartOrderOut)
def admin_item_status(item_id: int, body: FulfilItemIn, principal: MartAdmin, db: DbSession, request: Request):
    order, item = _item(db, item_id, None)
    service.set_fulfilment(db, order, item, body.status, body.note)
    record(
        db,
        "erp.mart.item_status",
        "order_item",
        item.id,
        actor_id=principal.user.id,
        request=request,
        status=body.status,
    )
    db.commit()
    return _order_view(db, order, vendor_id=None, full_phone=principal.has(P.FARMERS_CONTACT))


@router.get("/erp/admin/mart/dashboard", response_model=DashboardOut)
def admin_dashboard(
    principal: MartAdmin,
    db: DbSession,
    days: Annotated[int, Query(ge=1, le=365)] = 30,
    vendor: Annotated[str | None, Query(max_length=36)] = None,
    district: Annotated[str | None, Query(max_length=60)] = None,
    category: Annotated[str | None, Query(max_length=30)] = None,
):
    vendor_id = None
    if vendor:
        row = db.scalar(select(Vendor).where(Vendor.public_id == vendor))
        if row is None:
            raise not_found("vendor")
        vendor_id = row.id
    return stats.dashboard(db, vendor_id=vendor_id, days=days, district=district, category=category)


# Annadata: which products come first


@router.get("/erp/admin/mart/merchandising", response_model=MerchOut)
def merchandising(
    principal: MartAdmin,
    db: DbSession,
    vendor: Annotated[str | None, Query(max_length=36)] = None,
    category: Annotated[str | None, Query(max_length=30)] = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 200,
):
    """Every product with its ranking score and why: the page where Annadata features, pushes or demotes products."""
    from app.modules.catalog import service as catalog_service

    query = (
        select(CatalogListing, Vendor)
        .join(Vendor, Vendor.id == CatalogListing.vendor_id)
        .where(CatalogListing.kind == "product", CatalogListing.deleted_at.is_(None))
    )
    if vendor:
        query = query.where(Vendor.public_id == vendor)
    if category:
        query = query.where(CatalogListing.category.in_((category, f"{category}_organic")))
    rows = list(db.execute(query))
    if q:
        term = q.strip().lower()
        rows = [
            (lst, v)
            for lst, v in rows
            if any(term in n.lower() for n in lst.name.values()) or term in (lst.brand or "").lower()
        ]
    ranks = rank.rank_all(db, [lst for lst, _ in rows])
    labels = {r["key"]: r for r in rank.RULES}
    out = []
    for lst, v in sorted(rows, key=lambda r: -ranks[r[0].id].score)[:limit]:
        r = ranks[lst.id]
        out.append(
            MerchRow(
                listing_id=lst.public_id,
                name=(lst.name or {}).get("en") or next(iter((lst.name or {"": ""}).values())),
                vendor_id=v.public_id,
                vendor_annadata=v.is_annadata,
                vendor_name=v.trade_name,
                category=service.base_category(lst.category),
                visible=catalog_service.is_visible(v, lst),
                hidden_reason=catalog_service.hidden_reason(v, lst),
                featured=lst.featured,
                priority=lst.priority,
                highlight=lst.highlight,
                score=r.score,
                parts=[
                    RankPart(key=k, label=labels[k]["label"], value=val, max=labels[k]["max"])
                    for k, val in r.parts.items()
                ],
                units_30d=r.units_30d,
                stock=sum(x.stock_qty or 0 for x in lst.variants),
                discount_percent=rank._discount(lst),
                badges=r.badges,
            )
        )
    return MerchOut(rules=rank.RULES, rows=out)


@router.put("/erp/admin/mart/listings/{listing_id}/promotion", response_model=MerchRow)
def set_promotion(listing_id: str, body: PromotionIn, principal: MartAdmin, db: DbSession, request: Request):
    from app.modules.catalog import service as catalog_service

    row = db.execute(
        select(CatalogListing, Vendor)
        .join(Vendor, Vendor.id == CatalogListing.vendor_id)
        .where(
            CatalogListing.public_id == listing_id,
            CatalogListing.kind == "product",
            CatalogListing.deleted_at.is_(None),
        )
    ).first()
    if row is None:
        raise not_found("product")
    lst, v = row
    lst.featured, lst.priority, lst.highlight = body.featured, body.priority, body.highlight
    record(
        db,
        "erp.mart.promotion",
        "catalog_listing",
        lst.id,
        actor_id=principal.user.id,
        request=request,
        featured=body.featured,
        priority=body.priority,
        highlight=body.highlight,
    )
    db.commit()
    db.refresh(lst)
    r = rank.rank_all(db, [lst])[lst.id]
    labels = {x["key"]: x for x in rank.RULES}
    return MerchRow(
        listing_id=lst.public_id,
        name=(lst.name or {}).get("en") or "",
        vendor_id=v.public_id,
        vendor_annadata=v.is_annadata,
        vendor_name=v.trade_name,
        category=service.base_category(lst.category),
        visible=catalog_service.is_visible(v, lst),
        hidden_reason=catalog_service.hidden_reason(v, lst),
        featured=lst.featured,
        priority=lst.priority,
        highlight=lst.highlight,
        score=r.score,
        parts=[
            RankPart(key=k, label=labels[k]["label"], value=val, max=labels[k]["max"]) for k, val in r.parts.items()
        ],
        units_30d=r.units_30d,
        stock=sum(x.stock_qty or 0 for x in lst.variants),
        discount_percent=rank._discount(lst),
        badges=r.badges,
    )


@router.put("/erp/admin/mart/vendors/{vendor_id}/annadata")
def set_annadata_vendor(vendor_id: str, body: AnnadataVendorIn, principal: MartAdmin, db: DbSession, request: Request):
    """Marks a vendor as Annadata's own store, so its products rank higher in AgriMart (or takes the mark off)."""
    vendor = db.scalar(select(Vendor).where(Vendor.public_id == vendor_id, Vendor.deleted_at.is_(None)))
    if vendor is None:
        raise not_found("vendor")
    vendor.is_annadata = body.value
    record(
        db,
        "erp.mart.annadata_vendor",
        "vendor",
        vendor.id,
        actor_id=principal.user.id,
        request=request,
        value=body.value,
    )
    db.commit()
    return {"vendor_id": vendor.public_id, "name": vendor.trade_name, "is_annadata": vendor.is_annadata}
