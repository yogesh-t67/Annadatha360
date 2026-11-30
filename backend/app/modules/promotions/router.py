from datetime import datetime, time, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy import func, or_, select

from app.api.deps import AppLanguage, DbSession, OptionalFarmer
from app.core.config import get_settings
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
    AdEditIn,
    AdminPromotionIn,
    AdminPromotionOut,
    AdTeluguIn,
    AdVendorOut,
    OfflinePaymentIn,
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
Manager = Annotated[Principal, Depends(require(P.PROMOTIONS_MANAGE))]
Approver = Annotated[Principal, Depends(require(P.PROMOTIONS_APPROVE))]


def _district_name(code: str) -> str:
    return vendor_rules.DISTRICT_CODES.get(code, (code, ""))[0]


# ---------- Vendor: promote my listings ----------


@router.get("/erp/promotions/options")
def options(principal: Promoter, db: DbSession):
    """Rate card, plans, and this vendor's listings that can be promoted (with their packs and districts)."""
    return _options(db, catalog_service.selling_vendor(db, principal))


def _options(db, vendor: Vendor) -> dict:
    listings = db.scalars(
        select(CatalogListing)
        .where(CatalogListing.vendor_id == vendor.id, CatalogListing.deleted_at.is_(None))
        .order_by(CatalogListing.updated_at.desc(), CatalogListing.id.desc())
    ).all()
    rates = service.rates(db)
    return {
        "vendor_name": vendor.trade_name,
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
    return _quote(db, body)


def _quote(db, body: QuoteIn) -> QuoteOut:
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
    count = lambda *where: db.scalar(select(func.count()).select_from(Promotion).where(*where))  # noqa: E731
    month_start = datetime.combine(service.today_ist().replace(day=1), time(), service.IST)
    # Money actually collected: a free ad's payment is ₹0, and no GST is owed on it.
    revenue = db.scalar(select(func.coalesce(func.sum(PromotionPayment.amount_paise), 0)))
    gst = db.scalar(
        select(func.coalesce(func.sum(Promotion.gst_paise), 0)).where(
            Promotion.status == "paid", Promotion.complimentary_reason.is_(None)
        )
    )
    this_month = db.scalar(
        select(func.coalesce(func.sum(PromotionPayment.amount_paise), 0)).where(
            PromotionPayment.created_at >= month_start
        )
    )
    running = (Promotion.status == "paid", Promotion.removed_at.is_(None), Promotion.paused_at.is_(None))
    return SummaryOut(
        revenue_paise=revenue,
        gst_paise=gst,
        revenue_this_month_paise=this_month,
        paid_count=count(Promotion.status == "paid"),
        live_count=count(*running, Promotion.starts_at <= now, Promotion.ends_at > now),
        scheduled_count=count(*running, Promotion.starts_at > now),
        pending_count=count(Promotion.status == "pending_payment", Promotion.removed_at.is_(None)),
        removed_count=count(Promotion.removed_at.is_not(None)),
        vendors_count=db.scalar(
            select(func.count(func.distinct(Promotion.vendor_id))).where(Promotion.status == "paid")
        ),
        review_count=count(Promotion.status == "in_review"),
        two_person_approval=get_settings().ads_two_person_approval,
    )


@router.get("/erp/admin/promotions", response_model=list[AdminPromotionOut])
def admin_promotions(
    _: Viewer,
    db: DbSession,
    state: Annotated[
        str | None,
        Query(
            pattern="^(in_review|rejected|live|paused|scheduled|ended|pending_payment|cancelled|removed)$",
            description="Status",
        ),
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
    elif state in ("live", "scheduled", "paused"):
        running = (kept, Promotion.status == "paid", Promotion.ends_at > now)
        if state == "paused":
            query = query.where(*running, Promotion.paused_at.is_not(None))
        else:
            started = Promotion.starts_at <= now if state == "live" else Promotion.starts_at > now
            query = query.where(*running, Promotion.paused_at.is_(None), started)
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
    p = service.get_any(db, promotion_id)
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


# ---------- Annadata's team makes and runs the ads ----------


@router.get("/erp/admin/promotions/vendors", response_model=list[AdVendorOut])
def ad_vendors(_: Manager, db: DbSession):
    """Approved vendors, for choosing whose ad to make."""
    rows = db.scalars(select(Vendor).where(Vendor.status == "approved").order_by(Vendor.trade_name))
    return [
        AdVendorOut(
            id=v.public_id,
            name=v.trade_name,
            phone=v.contact_phone,
            district=_district_name(v.district_code) if v.district_code else None,
        )
        for v in rows
    ]


@router.get("/erp/admin/promotions/options")
def admin_options(_: Manager, db: DbSession, vendor_id: Annotated[str, Query(max_length=36)]):
    """The rate card, plans and this vendor's products, as the vendor's own Promote page gets them, plus every district:
    an admin may run the ad anywhere (districts the vendor doesn't serve yet are added with `add_districts`)."""
    vendor = db.scalar(select(Vendor).where(Vendor.public_id == vendor_id))
    if vendor is None:
        raise not_found("vendor")
    return _options(db, vendor) | {
        "all_districts": [
            {"code": code, "name": name, "state": state}
            for code, (name, state) in sorted(vendor_rules.DISTRICT_CODES.items(), key=lambda kv: kv[1])
        ]
    }


@router.post("/erp/admin/promotions/quote", response_model=QuoteOut)
def admin_quote(body: QuoteIn, _: Manager, db: DbSession):
    return _quote(db, body)


@router.post("/erp/admin/promotions", response_model=AdminPromotionOut, status_code=status.HTTP_201_CREATED)
def admin_create(body: AdminPromotionIn, principal: Manager, db: DbSession, request: Request):
    """Makes an ad for a vendor, priced from the rate card. It waits for a second admin's approval; a paid ad then
    waits for the payment to be recorded, a free one starts at once."""
    p = service.admin_create(db, principal, body)
    db.flush()
    record(db, "erp.promotion.admin_create", "promotion", p.id, actor_id=principal.user.id, request=request)
    db.commit()
    return service.admin_out(db, p)


@router.post("/erp/admin/promotions/{promotion_id}/approve", response_model=AdminPromotionOut)
def approve(promotion_id: str, principal: Approver, db: DbSession, request: Request, mail: Email):
    p = service.get_any(db, promotion_id)
    service.approve(db, principal, p)
    record(db, "erp.promotion.approve", "promotion", p.id, actor_id=principal.user.id, request=request)
    db.commit()
    db.refresh(p)
    if p.status == "paid":
        _tell_vendor_its_on(db, mail, p)
    return service.admin_out(db, p)


@router.post("/erp/admin/promotions/{promotion_id}/reject", response_model=AdminPromotionOut)
def reject(promotion_id: str, body: RemoveIn, principal: Approver, db: DbSession, request: Request):
    p = service.get_any(db, promotion_id)
    service.reject(principal, p, body.reason)
    record(db, "erp.promotion.reject", "promotion", p.id, actor_id=principal.user.id, request=request)
    db.commit()
    return service.admin_out(db, p)


@router.post("/erp/admin/promotions/{promotion_id}/payment", response_model=AdminPromotionOut)
def record_payment(
    promotion_id: str, body: OfflinePaymentIn, principal: Manager, db: DbSession, request: Request, mail: Email
):
    """Records money the team collected offline. The ad then runs from its start date."""
    p = service.get_any(db, promotion_id)
    service.record_payment(db, principal, p, body)
    record(db, "erp.promotion.payment", "promotion", p.id, actor_id=principal.user.id, request=request)
    db.commit()
    db.refresh(p)
    _tell_vendor_its_on(db, mail, p)
    return service.admin_out(db, p)


@router.post("/erp/admin/promotions/{promotion_id}/pause", response_model=AdminPromotionOut)
def pause(promotion_id: str, principal: Manager, db: DbSession, request: Request):
    """Hides the ad from farmers until it's resumed. The last day doesn't move."""
    p = service.get_any(db, promotion_id)
    service.pause(p)
    record(db, "erp.promotion.pause", "promotion", p.id, actor_id=principal.user.id, request=request)
    db.commit()
    return service.admin_out(db, p)


@router.post("/erp/admin/promotions/{promotion_id}/resume", response_model=AdminPromotionOut)
def resume(promotion_id: str, principal: Manager, db: DbSession, request: Request):
    p = service.get_any(db, promotion_id)
    service.resume(p)
    record(db, "erp.promotion.resume", "promotion", p.id, actor_id=principal.user.id, request=request)
    db.commit()
    return service.admin_out(db, p)


@router.patch("/erp/admin/promotions/{promotion_id}", response_model=AdminPromotionOut)
def edit(promotion_id: str, body: AdEditIn, principal: Manager, db: DbSession, request: Request):
    """Headline, offer price, districts, and a paid ad's last day. Only the fields sent change."""
    p = service.get_any(db, promotion_id)
    service.edit(db, p, body)
    changes = body.model_dump(mode="json", exclude_unset=True)
    record(db, "erp.promotion.edit", "promotion", p.id, actor_id=principal.user.id, request=request, **changes)
    db.commit()
    return service.admin_out(db, p)


@router.put("/erp/admin/promotions/{promotion_id}/telugu", response_model=AdminPromotionOut)
def admin_telugu(promotion_id: str, body: AdTeluguIn, principal: Manager, db: DbSession, request: Request):
    """Corrects the ad's Telugu. A box left empty goes back to the automatic translation."""
    p = service.get_any(db, promotion_id)
    listing = db.get(CatalogListing, p.listing_id)
    translate.fill(db, p, translate.english_of(p, listing, db.get(Vendor, p.vendor_id)), body.model_dump())
    record(db, "erp.promotion.telugu", "promotion", p.id, actor_id=principal.user.id, request=request)
    db.commit()
    return service.admin_out(db, p)


@router.post("/erp/admin/promotions/{promotion_id}/cancel", response_model=AdminPromotionOut)
def admin_cancel(promotion_id: str, principal: Manager, db: DbSession, request: Request):
    """Before it's approved or paid. A running ad is removed instead (kept in the history)."""
    p = service.get_any(db, promotion_id)
    if p.status not in ("in_review", "pending_payment"):
        raise AppError(409, "not_cancellable", "Only an ad that isn't approved or paid yet can be cancelled")
    p.status = "cancelled"
    record(db, "erp.promotion.cancel", "promotion", p.id, actor_id=principal.user.id, request=request)
    db.commit()
    return service.admin_out(db, p)


def _tell_vendor_its_on(db, mail, p: Promotion) -> None:
    """Emails the vendor's owners when an ad the team made starts (or is scheduled)."""
    vendor = db.get(Vendor, p.vendor_id)
    out = service.admin_out(db, p)
    first = out.starts_at.astimezone(service.IST)
    last = (out.ends_at - timedelta(seconds=1)).astimezone(service.IST)
    receipt = f"\nReceipt: {out.payment.receipt_no}" if out.payment and out.payment.amount_paise else ""
    for email in owner_emails(db, vendor):
        mail.send(
            email,
            "Annadata 360: your ad is on",
            f"Your ad for '{out.product_name}' shows to farmers in {', '.join(out.district_names)} "
            f"from {first:%d %b %Y} to {last:%d %b %Y}.{receipt}\n\n"
            "Contact Annadata if you would like to change it.",
        )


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
