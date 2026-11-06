from datetime import datetime, time
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy import func, or_, select

from app.api.deps import AppLanguage, DbSession, OptionalFarmer
from app.core.errors import AppError, not_found
from app.core.i18n import resolve
from app.core.security import utcnow
from app.modules.audit.service import record
from app.modules.catalog import service as catalog_service
from app.modules.catalog.media import media_url
from app.modules.catalog.models import CatalogListing
from app.modules.catalog.schemas import AdOut, AdPageOut
from app.modules.iam.deps import Principal, require
from app.modules.iam.permissions import P
from app.modules.iam.router import Email
from app.modules.promotions import rules, service, translate
from app.modules.promotions.models import Promotion, PromotionPayment, PromotionRate
from app.modules.promotions.schemas import (
    AdminPromotionOut,
    AdTeluguIn,
    PayIn,
    PromotionIn,
    PromotionOut,
    QuoteIn,
    QuoteOut,
    RateIn,
    RateOut,
    RemoveIn,
    SummaryOut,
)
from app.modules.vendors import rules as vendor_rules
from app.modules.vendors.models import Vendor
from app.modules.vendors.review import owner_emails

router = APIRouter(tags=["erp-promotions"])

Promoter = Annotated[Principal, Depends(require(P.VENDOR_PROMOTE))]
Viewer = Annotated[Principal, Depends(require(P.PROMOTIONS_VIEW))]
RateEditor = Annotated[Principal, Depends(require(P.PROMOTIONS_RATES))]
Remover = Annotated[Principal, Depends(require(P.PROMOTIONS_REMOVE))]


def _district_name(code: str) -> str:
    return vendor_rules.DISTRICT_CODES.get(code, (code, ""))[0]


# ---------- Vendor: promote my listings ----------


@router.get("/erp/promotions/options")
def options(principal: Promoter, db: DbSession):
    """Rate card, plans, and this vendor's listings that can be promoted (with their packs and districts)."""
    vendor = catalog_service.selling_vendor(db, principal)
    listings = db.scalars(
        select(CatalogListing)
        .where(CatalogListing.vendor_id == vendor.id, CatalogListing.deleted_at.is_(None))
        .order_by(CatalogListing.updated_at.desc(), CatalogListing.id.desc())
    ).all()
    rates = service.rates(db)
    return {
        "placements": [
            {"code": code, "name": name, "description": desc, "rates": rates[code]}
            for code, (name, desc) in rules.PLACEMENTS.items()
        ],
        "plans": [
            {"code": code, "name": name, "days": days, "max_quantity": most}
            for code, (name, days, most) in rules.PLANS.items()
        ],
        "both_discount_percent": rules.BOTH_DISCOUNT_PERCENT,
        "gst_percent": rules.GST_PERCENT,
        "max_days": rules.MAX_DAYS,
        "max_start_ahead_days": rules.MAX_START_AHEAD_DAYS,
        "today": service.today_ist().isoformat(),
        "listings": [
            {
                "id": listing.public_id,
                "name": resolve(listing.name, "en") or "",
                "brand": listing.brand,
                "kind": listing.kind,
                "image_url": media_url(listing.image_keys[0]) if listing.image_keys else None,
                "hidden_reason": catalog_service.hidden_reason(vendor, listing),
                "variants": [
                    {
                        "id": v.public_id,
                        "label": v.label,
                        "mrp_paise": v.mrp_paise,
                        "price_paise": v.price_paise,
                        "stock_qty": v.stock_qty,
                    }
                    for v in listing.variants
                ],
                "districts": [
                    {"code": a.district_code, "name": _district_name(a.district_code)} for a in listing.areas
                ],
            }
            for listing in listings
        ],
    }


@router.post("/erp/promotions/quote", response_model=QuoteOut)
def quote(body: QuoteIn, _: Promoter, db: DbSession):
    _, _, most = rules.PLANS[body.plan]
    q = rules.quote(service.rates(db), body.placement, body.plan, min(body.quantity, most), body.districts)
    return QuoteOut(**q.__dict__)


@router.get("/erp/promotions", response_model=list[PromotionOut])
def my_promotions(principal: Promoter, db: DbSession):
    vendor = catalog_service.selling_vendor(db, principal)
    rows = db.scalars(
        select(Promotion)
        .where(Promotion.vendor_id == vendor.id, Promotion.status != "cancelled")
        .order_by(Promotion.created_at.desc(), Promotion.id.desc())
    )
    return [service.promotion_out(db, p) for p in rows]


@router.post("/erp/promotions", response_model=PromotionOut, status_code=status.HTTP_201_CREATED)
def create_promotion(body: PromotionIn, principal: Promoter, db: DbSession, request: Request):
    """Creates the promotion waiting for payment, with its price worked out here (never trusted from the browser)."""
    vendor = catalog_service.selling_vendor(db, principal)
    p = service.create(db, principal, vendor, body)
    db.flush()
    record(db, "erp.promotion.create", "promotion", p.id, actor_id=principal.user.id, request=request)
    db.commit()
    return service.promotion_out(db, p)


@router.get("/erp/promotions/{promotion_id}", response_model=PromotionOut)
def get_promotion(promotion_id: str, principal: Promoter, db: DbSession):
    vendor = catalog_service.selling_vendor(db, principal)
    return service.promotion_out(db, service.get_own(db, vendor, promotion_id))


@router.put("/erp/promotions/{promotion_id}/telugu", response_model=PromotionOut)
def set_telugu(promotion_id: str, body: AdTeluguIn, principal: Promoter, db: DbSession, request: Request):
    """The vendor corrects the ad's Telugu. A box left empty goes back to the automatic translation."""
    vendor = catalog_service.selling_vendor(db, principal)
    p = service.get_own(db, vendor, promotion_id)
    listing = db.get(CatalogListing, p.listing_id)
    translate.fill(db, p, translate.english_of(p, listing, vendor), body.model_dump())
    record(db, "erp.promotion.telugu", "promotion", p.id, actor_id=principal.user.id, request=request)
    db.commit()
    return service.promotion_out(db, p)


@router.post("/erp/promotions/{promotion_id}/pay", response_model=PromotionOut)
def pay_promotion(promotion_id: str, body: PayIn, principal: Promoter, db: DbSession, request: Request):
    """Demo payment: always succeeds. The promotion then runs in the farmer app with no approval step."""
    vendor = catalog_service.selling_vendor(db, principal)
    p = service.get_own(db, vendor, promotion_id)
    service.pay(db, principal, p, body)
    record(db, "erp.promotion.pay", "promotion", p.id, actor_id=principal.user.id, request=request)
    db.commit()
    db.refresh(p)
    return service.promotion_out(db, p)


@router.post("/erp/promotions/{promotion_id}/cancel", response_model=PromotionOut)
def cancel_promotion(promotion_id: str, principal: Promoter, db: DbSession, request: Request):
    """Only before paying: a paid promotion runs its full time."""
    vendor = catalog_service.selling_vendor(db, principal)
    p = service.get_own(db, vendor, promotion_id)
    if p.status != "pending_payment":
        raise AppError(409, "not_cancellable", "Only a promotion that isn't paid yet can be cancelled")
    p.status = "cancelled"
    record(db, "erp.promotion.cancel", "promotion", p.id, actor_id=principal.user.id, request=request)
    db.commit()
    return service.promotion_out(db, p)


# ---------- Annadata: every promotion and payment, the rate card ----------


@router.get("/erp/admin/promotions/summary", response_model=SummaryOut)
def summary(_: Viewer, db: DbSession):
    now = utcnow()
    month_start = datetime.combine(service.today_ist().replace(day=1), time(), service.IST)
    paid = db.execute(
        select(
            func.count(),
            func.coalesce(func.sum(Promotion.total_paise), 0),
            func.coalesce(func.sum(Promotion.gst_paise), 0),
        ).where(Promotion.status == "paid")
    ).one()
    this_month = db.scalar(
        select(func.coalesce(func.sum(PromotionPayment.amount_paise), 0)).where(
            PromotionPayment.created_at >= month_start
        )
    )
    count = lambda *where: db.scalar(select(func.count()).select_from(Promotion).where(*where))  # noqa: E731
    running = (Promotion.status == "paid", Promotion.removed_at.is_(None))
    return SummaryOut(
        revenue_paise=paid[1],
        gst_paise=paid[2],
        revenue_this_month_paise=this_month,
        paid_count=paid[0],
        live_count=count(*running, Promotion.starts_at <= now, Promotion.ends_at > now),
        scheduled_count=count(*running, Promotion.starts_at > now),
        pending_count=count(Promotion.status == "pending_payment", Promotion.removed_at.is_(None)),
        removed_count=count(Promotion.removed_at.is_not(None)),
        vendors_count=db.scalar(
            select(func.count(func.distinct(Promotion.vendor_id))).where(Promotion.status == "paid")
        ),
    )


@router.get("/erp/admin/promotions", response_model=list[AdminPromotionOut])
def admin_promotions(
    _: Viewer,
    db: DbSession,
    state: Annotated[
        str | None, Query(pattern="^(live|scheduled|ended|pending_payment|cancelled|removed)$", description="Status")
    ] = None,
    q: Annotated[str | None, Query(max_length=100, description="Vendor name or payment id")] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
):
    now = utcnow()
    query = select(Promotion).join(Vendor, Vendor.id == Promotion.vendor_id)
    kept = Promotion.removed_at.is_(None)
    if state == "removed":
        query = query.where(Promotion.removed_at.is_not(None))
    elif state == "live":
        query = query.where(kept, Promotion.status == "paid", Promotion.starts_at <= now, Promotion.ends_at > now)
    elif state == "scheduled":
        query = query.where(kept, Promotion.status == "paid", Promotion.starts_at > now)
    elif state == "ended":
        query = query.where(kept, Promotion.status == "paid", Promotion.ends_at <= now)
    elif state:
        query = query.where(kept, Promotion.status == state)
    if q and q.strip():
        term = f"%{q.strip().lower()}%"
        query = query.outerjoin(PromotionPayment, PromotionPayment.promotion_id == Promotion.id).where(
            or_(func.lower(Vendor.trade_name).like(term), func.lower(PromotionPayment.gateway_payment_id).like(term))
        )
    rows = db.scalars(query.order_by(Promotion.created_at.desc(), Promotion.id.desc()).offset(offset).limit(limit))
    return [service.admin_out(db, p) for p in rows]


@router.post("/erp/admin/promotions/{promotion_id}/remove", response_model=AdminPromotionOut)
def remove_promotion(
    promotion_id: str, body: RemoveIn, principal: Remover, db: DbSession, request: Request, mail: Email
):
    """Takes an ad out of the farmer app at once. Nothing is deleted: the promotion, its payment and who removed it
    and why stay in the admin list (status "removed"). No automatic refund."""
    p = db.scalar(select(Promotion).where(Promotion.public_id == promotion_id))
    if p is None:
        raise not_found("promotion")
    if p.removed_at is not None:
        raise AppError(409, "already_removed", "This ad was already removed")
    p.removed_at = utcnow()
    p.removed_reason = body.reason.strip()
    p.removed_by_id = principal.user.id
    record(db, "erp.promotion.remove", "promotion", p.id, actor_id=principal.user.id, request=request)
    db.commit()
    vendor = db.get(Vendor, p.vendor_id)
    out = service.admin_out(db, p)
    for email in owner_emails(db, vendor):
        mail.send(
            email,
            "Annadata 360: your ad was taken down",
            f"Your ad for '{out.product_name}' is no longer shown to farmers.\n\nReason: {p.removed_reason}\n\n"
            "Contact Annadata support if you have questions about this or about your payment.",
        )
    return out


def _rates_out(db) -> list[RateOut]:
    rates = service.rates(db)
    return [
        RateOut(
            placement=code,
            name=name,
            description=desc,
            daily_paise=rates[code]["daily"],
            weekly_paise=rates[code]["weekly"],
            monthly_paise=rates[code]["monthly"],
        )
        for code, (name, desc) in rules.PLACEMENTS.items()
    ]


@router.get("/erp/admin/promotions/rates", response_model=list[RateOut])
def get_rates(_: Viewer, db: DbSession):
    return _rates_out(db)


@router.put("/erp/admin/promotions/rates", response_model=list[RateOut])
def set_rates(body: list[RateIn], principal: RateEditor, db: DbSession, request: Request):
    """New rates apply to promotions created from now on; already-created ones keep their price."""
    for r in body:
        row = db.get(PromotionRate, r.placement) or PromotionRate(placement=r.placement)
        row.daily_paise, row.weekly_paise, row.monthly_paise = r.daily_paise, r.weekly_paise, r.monthly_paise
        row.updated_by_id = principal.user.id
        db.add(row)
    record(db, "erp.promotion.rates", "promotion_rates", None, actor_id=principal.user.id, request=request)
    db.commit()
    return _rates_out(db)


# ---------- Farmer app ----------


@router.get("/ads", response_model=list[AdOut], tags=["farmer-ads"])
def farmer_ads(
    farmer: OptionalFarmer,
    lang: AppLanguage,
    db: DbSession,
    state: Annotated[str | None, Query(max_length=2, description="AP | TG")] = None,
    district: Annotated[str | None, Query(max_length=80, description="English district name")] = None,
):
    """Paid promotions running now in a district, matched on the district only. Each ad says where it goes
    (top_banner, home_feed). No login needed: a farmer who hasn't signed in (or verified a phone) sees the ads of
    the district they picked.

    The app sends the district on screen; without it, a signed-in farmer's profile district.
    """
    if not (state and district) and farmer is not None:
        state, district = farmer.state, farmer.district
    code = vendor_rules.district_code(district, state) if state and district else None
    if code not in vendor_rules.DISTRICT_CODES:
        return []
    return service.live_ads(db, code, lang)


@router.get("/ads/{ad_id}", response_model=AdPageOut, tags=["farmer-ads"])
def farmer_ad_page(ad_id: str, lang: AppLanguage, db: DbSession):
    """The page a tapped ad opens: the product's photos, details and packs, and the seller's name, phone, email
    and address (vendors pay to advertise them). No login needed. Only while the ad is running; afterwards 404."""
    return service.ad_page(db, ad_id, lang)
