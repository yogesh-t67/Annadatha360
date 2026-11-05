import random
from datetime import UTC, date, datetime, time, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError, not_found
from app.core.i18n import resolve
from app.core.security import utcnow
from app.modules.catalog import rules as catalog_rules
from app.modules.catalog import service as catalog_service
from app.modules.catalog.media import media_url
from app.modules.catalog.models import CatalogListing, CatalogVariant
from app.modules.catalog.schemas import AdDetailOut, AdOut, AdPackOut, AdPageOut, AdSellerOut
from app.modules.iam.deps import Principal
from app.modules.iam.models import ErpUser
from app.modules.promotions import gateway, rules, translate
from app.modules.promotions.models import Promotion, PromotionPayment, PromotionRate
from app.modules.promotions.schemas import (
    AdminPromotionOut,
    PayIn,
    PaymentOut,
    PromotionIn,
    PromotionOut,
)
from app.modules.vendors import rules as vendor_rules
from app.modules.vendors.models import Vendor

IST = timezone(timedelta(hours=5, minutes=30))


def _aware(value: datetime | None) -> datetime | None:
    # SQLite drops tzinfo; Postgres keeps it. Normalise before comparing.
    return value if value is None or value.tzinfo else value.replace(tzinfo=UTC)


def today_ist() -> date:
    return utcnow().astimezone(IST).date()


def rates(db: Session) -> dict[str, dict[str, int]]:
    out = {p: dict(r) for p, r in rules.DEFAULT_RATES.items()}
    for row in db.scalars(select(PromotionRate)):
        out[row.placement] = {"daily": row.daily_paise, "weekly": row.weekly_paise, "monthly": row.monthly_paise}
    return out


def discount_percent(mrp: int | None, price: int) -> int | None:
    return round((mrp - price) * 100 / mrp) if mrp and mrp > price else None


def status_of(p: Promotion, now: datetime | None = None) -> str:
    if p.removed_at is not None:
        return "removed"
    if p.status != "paid":
        return p.status
    now = now or utcnow()
    if now < _aware(p.starts_at):
        return "scheduled"
    return "ended" if now >= _aware(p.ends_at) else "live"


def _variant(listing: CatalogListing, variant_id: int | None) -> CatalogVariant | None:
    return next((v for v in listing.variants if v.id == variant_id), None)


def showing_reason(vendor: Vendor, listing: CatalogListing, p: Promotion) -> str | None:
    """Why a running promotion isn't reaching farmers right now (it starts showing again by itself once fixed)."""
    reason = catalog_service.hidden_reason(vendor, listing)
    if reason:
        return reason
    variant = _variant(listing, p.variant_id)
    if variant is None:
        return f"The pack '{p.pack_label}' was removed from the listing"
    if variant.stock_qty is not None and variant.stock_qty <= 0:
        return f"'{p.pack_label}' is out of stock"
    return None


def receipt_no(payment: PromotionPayment) -> str:
    return f"ANP-{_aware(payment.created_at).astimezone(IST):%y%m}-{payment.id:05d}"


def _user(db: Session, user_id: int | None) -> ErpUser | None:
    return db.get(ErpUser, user_id) if user_id else None


def promotion_out(db: Session, p: Promotion) -> PromotionOut:
    listing = db.get(CatalogListing, p.listing_id)
    vendor = db.get(Vendor, p.vendor_id)
    status = status_of(p)
    payment = None
    if p.payment:
        payer = _user(db, p.payment.paid_by_id)
        payment = PaymentOut(
            id=p.payment.public_id,
            receipt_no=receipt_no(p.payment),
            amount_paise=p.payment.amount_paise,
            method=p.payment.method,
            method_name=rules.PAYMENT_METHODS[p.payment.method],
            method_detail=p.payment.method_detail,
            gateway=p.payment.gateway,
            gateway_order_id=p.payment.gateway_order_id,
            gateway_payment_id=p.payment.gateway_payment_id,
            status=p.payment.status,
            paid_by_name=payer.full_name if payer else None,
            paid_by_email=payer.email if payer else None,
            paid_at=p.payment.created_at,
        )
    return PromotionOut(
        id=p.public_id,
        listing_id=listing.public_id,
        product_name=resolve(listing.name, "en") or "",
        brand=listing.brand,
        kind=listing.kind,
        image_url=media_url(listing.image_keys[0]) if listing.image_keys else None,
        pack_label=p.pack_label,
        tag=p.tag,
        tag_name=rules.TAGS[p.tag],
        headline=p.headline,
        telugu=translate.telugu(p, translate.english_of(p, listing, vendor)),
        telugu_typed=list((p.text_te or {}).get("typed") or []),
        mrp_paise=p.mrp_paise,
        price_paise=p.price_paise,
        offer_price_paise=p.offer_price_paise,
        discount_percent=discount_percent(p.mrp_paise, p.offer_price_paise or p.price_paise),
        placement=p.placement,
        placement_name="Top Banner + Home Feed" if p.placement == rules.BOTH else rules.PLACEMENTS[p.placement][0],
        plan=p.plan,
        plan_name=rules.PLANS[p.plan][0],
        quantity=p.quantity,
        days=p.days,
        district_codes=p.district_codes,
        district_names=[vendor_rules.DISTRICT_CODES.get(c, (c, ""))[0] for c in p.district_codes],
        start_date=p.start_date,
        rate_paise=p.rate_paise,
        subtotal_paise=p.subtotal_paise,
        discount_paise=p.discount_paise,
        gst_paise=p.gst_paise,
        total_paise=p.total_paise,
        status=status,
        starts_at=_aware(p.starts_at),
        ends_at=_aware(p.ends_at),
        paid_at=_aware(p.paid_at),
        showing_reason=showing_reason(vendor, listing, p) if status == "live" else None,
        removed_at=_aware(p.removed_at),
        removed_reason=p.removed_reason,
        payment=payment,
        created_at=_aware(p.created_at),
    )


def admin_out(db: Session, p: Promotion) -> AdminPromotionOut:
    vendor = db.get(Vendor, p.vendor_id)
    creator = _user(db, p.created_by_id)
    remover = _user(db, p.removed_by_id)
    return AdminPromotionOut(
        **promotion_out(db, p).model_dump(),
        vendor_id=vendor.public_id,
        vendor_name=vendor.trade_name,
        vendor_phone=vendor.contact_phone,
        created_by_name=creator.full_name if creator else None,
        removed_by_name=remover.full_name if remover else None,
    )


def get_own(db: Session, vendor: Vendor, public_id: str) -> Promotion:
    p = db.scalar(select(Promotion).where(Promotion.public_id == public_id, Promotion.vendor_id == vendor.id))
    if p is None:
        raise not_found("promotion")
    return p


def create(db: Session, principal: Principal, vendor: Vendor, body: PromotionIn) -> Promotion:
    listing = catalog_service.get_own_listing(db, vendor, body.listing_id)
    reason = catalog_service.hidden_reason(vendor, listing)
    if reason:
        raise AppError(422, "listing_not_visible", f"Farmers can't see this listing yet: {reason}")
    variant = next((v for v in listing.variants if v.public_id == body.variant_id), None)
    if variant is None:
        raise AppError(422, "variant_not_found", "Choose one of this listing's packs or rates", {"field": "variant_id"})

    offer = None
    if body.tag == "offer":
        offer = body.offer_price_paise
        if offer is None:
            raise AppError(422, "offer_price_required", "Enter the offer price", {"field": "offer_price_paise"})
        ceiling = variant.mrp_paise or variant.price_paise
        if offer > ceiling:
            raise AppError(
                422, "offer_above_mrp", "The offer price can't be more than the MRP", {"field": "offer_price_paise"}
            )

    codes = list(dict.fromkeys(body.district_codes))
    allowed = {a.district_code for a in listing.areas}
    outside = [c for c in codes if c not in allowed]
    if outside:
        raise AppError(
            422, "district_not_offered", "This listing isn't offered in some of these districts", {"districts": outside}
        )

    _, unit_days, max_quantity = rules.PLANS[body.plan]
    if body.quantity > max_quantity or unit_days * body.quantity > rules.MAX_DAYS:
        raise AppError(422, "too_long", f"A promotion can run for up to {rules.MAX_DAYS} days at a time")
    start = body.start_date or today_ist()
    if not today_ist() <= start <= today_ist() + timedelta(days=rules.MAX_START_AHEAD_DAYS):
        raise AppError(
            422,
            "bad_start_date",
            f"Start today or within the next {rules.MAX_START_AHEAD_DAYS} days",
            {"field": "start_date"},
        )

    q = rules.quote(rates(db), body.placement, body.plan, body.quantity, len(codes))
    p = Promotion(
        vendor_id=vendor.id,
        listing_id=listing.id,
        variant_id=variant.id,
        tag=body.tag,
        headline=(body.headline or "").strip() or None,
        pack_label=variant.label,
        mrp_paise=variant.mrp_paise,
        price_paise=variant.price_paise,
        offer_price_paise=offer,
        placement=body.placement,
        plan=body.plan,
        quantity=body.quantity,
        days=q.days,
        district_codes=codes,
        start_date=start,
        rate_paise=q.rate_paise,
        subtotal_paise=q.subtotal_paise,
        discount_paise=q.discount_paise,
        gst_paise=q.gst_paise,
        total_paise=q.total_paise,
        created_by_id=principal.user.id,
    )
    db.add(p)
    translate.fill(db, p, translate.english_of(p, listing, vendor), body.telugu.model_dump() if body.telugu else None)
    return p


def pay(db: Session, principal: Principal, p: Promotion, body: PayIn) -> PromotionPayment:
    """Takes the payment and starts the promotion straight away (or on its start date). No approval step."""
    if p.status == "paid":
        raise AppError(409, "already_paid", "This promotion is already paid for")
    if p.status != "pending_payment":
        raise AppError(409, "not_payable", "This promotion was cancelled. Create a new one.")
    charge = gateway.charge(p.total_paise, body)
    now = utcnow()
    p.starts_at = max(now, datetime.combine(p.start_date, time(), IST).astimezone(UTC))
    p.ends_at = p.starts_at + timedelta(days=p.days)
    p.paid_at = now
    p.status = "paid"
    listing = db.get(CatalogListing, p.listing_id)
    vendor = db.get(Vendor, p.vendor_id)
    translate.fill(db, p, translate.english_of(p, listing, vendor))  # the shop or product may have changed since
    payment = PromotionPayment(
        promotion_id=p.id,
        vendor_id=p.vendor_id,
        amount_paise=p.total_paise,
        method=body.method,
        method_detail=charge.method_detail,
        gateway=charge.gateway,
        gateway_order_id=charge.order_id,
        gateway_payment_id=charge.payment_id,
        paid_by_id=principal.user.id,
        created_at=now,
    )
    db.add(payment)
    return payment


# ---------- Farmer app ----------

AD_LIMITS = {"top_banner": 8, "home_feed": 10}
AD_PER_VENDOR = 2  # first round per vendor, so one big vendor can't crowd out the others


def _fair(candidates: list[tuple[int, AdOut]], limit: int) -> list[AdOut]:
    """Up to AD_PER_VENDOR from each vendor first; spare slots then go to the rest."""
    first: list[AdOut] = []
    rest: list[AdOut] = []
    per_vendor: dict[int, int] = {}
    for vendor_id, ad in candidates:
        per_vendor[vendor_id] = per_vendor.get(vendor_id, 0) + 1
        (first if per_vendor[vendor_id] <= AD_PER_VENDOR else rest).append(ad)
    return (first + rest)[:limit]


def live_ads(db: Session, district_code: str, lang: str) -> list[AdOut]:
    """Paid promotions running now in this district, each with the placements it shows in. Shuffled every time so
    every paying vendor gets turns at the front."""
    now = utcnow()
    rows = db.execute(
        select(Promotion, CatalogListing, Vendor)
        .join(CatalogListing, CatalogListing.id == Promotion.listing_id)
        .join(Vendor, Vendor.id == Promotion.vendor_id)
        .where(
            Promotion.status == "paid",
            Promotion.removed_at.is_(None),
            Promotion.starts_at <= now,
            Promotion.ends_at > now,
        )
        .limit(1000)
    ).all()
    candidates: list[tuple[int, Promotion, AdOut]] = []
    for p, listing, vendor in rows:
        if district_code not in (p.district_codes or []) or showing_reason(vendor, listing, p):
            continue
        if district_code not in {a.district_code for a in listing.areas}:  # the vendor stopped serving it
            continue
        candidates.append((vendor.id, p, AdOut(**_ad_fields(p, listing, vendor, lang))))
    random.shuffle(candidates)
    chosen: dict[str, AdOut] = {}
    for placement, limit in AD_LIMITS.items():
        here = [(v, ad) for v, p, ad in candidates if placement in rules.placements_of(p.placement)]
        for ad in _fair(here, limit):
            chosen.setdefault(ad.id, ad).placements.append(placement)
    return list(chosen.values())


def _ad_fields(p: Promotion, listing: CatalogListing, vendor: Vendor, lang: str) -> dict:
    """What one ad card shows, in the farmer's language (shared by the ad list and the ad's own page)."""
    price = p.offer_price_paise or _variant(listing, p.variant_id).price_paise
    return {
        "id": p.public_id,
        "listing_id": listing.public_id,
        "kind": listing.kind,
        "title": resolve(listing.name, lang)
        if (listing.name or {}).get(lang)
        else (translate.shown(p, "title", resolve(listing.name, lang), lang) or ""),
        "brand": translate.shown(p, "brand", listing.brand, lang),
        "vendor_name": translate.shown(p, "vendor_name", vendor.trade_name, lang) or vendor.trade_name,
        "image_url": media_url(listing.image_keys[0]) if listing.image_keys else None,
        "price_paise": price,
        "mrp_paise": p.mrp_paise,
        "discount_percent": discount_percent(p.mrp_paise, price),
        "unit": translate.shown(p, "unit", p.pack_label, lang) or p.pack_label,
        "enquiry_only": listing.enquiry_only,
        "tag": p.tag,
        "headline": translate.shown(p, "headline", p.headline, lang),
        "placements": [],
    }


def ad_page(db: Session, public_id: str, lang: str) -> AdPageOut:
    """The page a farmer opens by tapping an ad: the product in full and the seller's contact details. Only while
    the ad is running and the listing can be seen; an ad that ended or was taken down is "not found"."""
    p = db.scalar(select(Promotion).where(Promotion.public_id == public_id))
    now = utcnow()
    if (
        p is None
        or p.status != "paid"
        or p.removed_at is not None
        or not (_aware(p.starts_at) <= now < _aware(p.ends_at))
    ):
        raise not_found("Ad")
    listing = db.get(CatalogListing, p.listing_id)
    vendor = db.get(Vendor, p.vendor_id)
    if listing is None or vendor is None or showing_reason(vendor, listing, p):
        raise not_found("Ad")

    labels = {a.key: a.label for a in catalog_rules.ATTRIBUTES.get(listing.category, ())}
    details = [
        AdDetailOut(label=labels.get(key, key.replace("_", " ").capitalize()), value=str(value))
        for key, value in (listing.attributes or {}).items()
        if value not in (None, "", [])
    ]
    packs = [
        AdPackOut(
            label=(translate.shown(p, "unit", v.label, lang) or v.label) if v.id == p.variant_id else v.label,
            price_paise=(p.offer_price_paise or v.price_paise) if v.id == p.variant_id else v.price_paise,
            mrp_paise=v.mrp_paise,
            in_stock=v.stock_qty is None or v.stock_qty > 0,
            advertised=v.id == p.variant_id,
        )
        for v in sorted(listing.variants, key=lambda v: v.sort_order)
    ]
    district = vendor_rules.DISTRICT_CODES.get(vendor.district_code, (None, None))[0] if vendor.district_code else None
    return AdPageOut(
        **_ad_fields(p, listing, vendor, lang),
        images=[media_url(key) for key in listing.image_keys or []],
        details=details,
        crop_codes=listing.crop_codes or [],
        packs=packs,
        seller=AdSellerOut(
            name=translate.shown(p, "vendor_name", vendor.trade_name, lang) or vendor.trade_name,
            phone=vendor.contact_phone,
            email=vendor.contact_email,
            address=vendor.address_line,
            district=district,
            state=vendor.state,
            pincode=vendor.pincode,
        ),
    )
