"""ERP: buyers browse crops for sale with their Crop Passport and make offers; Annadata staff keep the rule book and
see the market (docs/api/crop-passport.md)."""

from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import DbSession
from app.core.errors import AppError, not_found
from app.core.security import utcnow
from app.models import CropPlan, Farmer
from app.modules.audit.service import record
from app.modules.croprules.models import (
    PRODUCT_KINDS,
    PRODUCT_STATUSES,
    TIP_TOPICS,
    AgroProduct,
    CropTip,
    ProductCropUse,
)
from app.modules.croprules.service import RuleBook, SeasonSafety, season_records, season_safety
from app.modules.iam.deps import Principal, require
from app.modules.iam.permissions import P
from app.modules.produce import passport as pp
from app.modules.produce.models import ProduceListing, ProduceOffer
from app.modules.vendors.models import Vendor
from app.schemas.farmer import CropRef
from app.services.crop_history import today_ist
from app.services.serializers import crop_ref

router = APIRouter(prefix="/erp", tags=["erp-produce"])

BuyerPrincipal = Annotated[Principal, Depends(require(P.VENDOR_BUY_CROPS))]
MarketViewer = Annotated[Principal, Depends(require(P.PRODUCE_VIEW))]
RuleEditor = Annotated[Principal, Depends(require(P.RULES_MANAGE))]


def buying_vendor(db, principal: Principal) -> Vendor:
    vendor = db.get(Vendor, principal.vendor_id) if principal.vendor_id is not None else None
    if vendor is None or vendor.deleted_at is not None:
        raise AppError(403, "not_a_vendor", "This account doesn't belong to a vendor")
    if vendor.status != "approved" or not any(
        c.code == "crop_buying" and c.status == "approved" for c in vendor.capabilities
    ):
        raise AppError(
            403, "not_a_buyer", "Ask Annadata to approve 'Buying crops from farmers' for your account to buy crops"
        )
    return vendor


# ---------- buyers ----------


class Place(BaseModel):
    state: str | None
    district: str | None
    mandal: str | None
    village: str | None


class MyOffer(BaseModel):
    public_id: str
    price_per_unit: float
    quantity: float
    pickup_on: date | None
    message: str | None
    status: str
    created_at: str


class MarketListing(BaseModel):
    public_id: str
    crop: CropRef | None
    quantity: float
    unit: str
    ready_on: date
    asking_price: float | None
    notes: str | None
    status: str
    farmer_name: str
    place: Place
    safety: SeasonSafety | None  # None: no season attached (no Crop Passport)
    photo_thumbs: list[str]  # up to 3, signed links on the API (/api/v1/crop-history/photos/…)
    offers: int  # how many buyers made an offer (pending)
    my_offer: MyOffer | None
    created_at: str


class MarketDetail(MarketListing):
    passport: pp.PassportOut | None
    my_offers: list[MyOffer]
    farmer_phone: str | None  # only after the farmer accepted your offer


def _my_offer(o: ProduceOffer) -> MyOffer:
    return MyOffer(
        public_id=o.public_id,
        price_per_unit=o.price_per_unit_paise / 100,
        quantity=float(o.quantity),
        pickup_on=o.pickup_on,
        message=o.message,
        status=o.status,
        created_at=o.created_at.isoformat() if o.created_at else "",
    )


def _market_listing(db, lst: ProduceListing, vendor_id: int | None, book: RuleBook) -> MarketListing:
    farmer = db.get(Farmer, lst.farmer_id)
    plan = db.get(CropPlan, lst.plan_id) if lst.plan_id else None
    safety, thumbs = None, []
    crop = crop_ref(db, lst.crop_code, "en")
    if plan is not None:
        records = season_records(db, plan)
        safety, _ = season_safety(book, plan, records, crop.name if crop else None, "en", today_ist())
        thumbs = [pp.photo_url(p.id, "thumb") for r in records for p in r.photos][:3]
    mine = [o for o in lst.offers if vendor_id is not None and o.vendor_id == vendor_id]
    return MarketListing(
        public_id=lst.public_id,
        crop=crop,
        quantity=float(lst.quantity),
        unit=lst.unit,
        ready_on=lst.ready_on,
        asking_price=lst.asking_price_paise / 100 if lst.asking_price_paise else None,
        notes=lst.notes,
        status=lst.status,
        farmer_name=pp.first_name(farmer.name if farmer else None),
        place=Place(state=lst.state, district=lst.district, mandal=lst.mandal, village=lst.village),
        safety=safety,
        photo_thumbs=thumbs,
        offers=sum(1 for o in lst.offers if o.status == "pending"),
        my_offer=_my_offer(mine[0]) if mine else None,
        created_at=lst.created_at.isoformat() if lst.created_at else "",
    )


def _passes(safety: SeasonSafety | None, safe_only: bool) -> bool:
    if not safe_only:
        return True
    return (
        safety is not None
        and safety.no_banned == "ok"
        and safety.approved_only == "ok"
        and (safety.waiting_respected in ("ok", "pending"))
    )


@router.get("/produce", response_model=list[MarketListing])
def market(
    principal: BuyerPrincipal,
    db: DbSession,
    crop: str | None = None,
    district: str | None = None,
    safe_only: bool = False,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
):
    """Crops farmers are selling now (open), newest first. `safe_only`: no banned or unapproved sprays, and waiting
    periods respected."""
    vendor = buying_vendor(db, principal)
    q = select(ProduceListing).where(ProduceListing.status == "open")
    if crop:
        q = q.where(ProduceListing.crop_code == crop)
    if district:
        q = q.where(ProduceListing.district == district)
    book = RuleBook.load(db)
    out = []
    for lst in db.scalars(q.order_by(ProduceListing.id.desc()).limit(500)):
        item = _market_listing(db, lst, vendor.id, book)
        if _passes(item.safety, safe_only):
            out.append(item)
        if len(out) >= limit:
            break
    return out


def _listing(db, public_id: str) -> ProduceListing:
    lst = db.scalar(select(ProduceListing).where(ProduceListing.public_id == public_id))
    if lst is None:
        raise not_found("listing")
    return lst


def _detail(db, lst: ProduceListing, vendor_id: int | None) -> MarketDetail:
    book = RuleBook.load(db)
    base = _market_listing(db, lst, vendor_id, book)
    plan = db.get(CropPlan, lst.plan_id) if lst.plan_id else None
    mine = [o for o in lst.offers if vendor_id is not None and o.vendor_id == vendor_id]
    accepted = any(o.status == "accepted" for o in mine)
    farmer = db.get(Farmer, lst.farmer_id)
    return MarketDetail(
        **base.model_dump(),
        passport=pp.build(db, plan, "en", book=book) if plan else None,
        my_offers=[_my_offer(o) for o in mine],
        farmer_phone=farmer.phone if accepted and farmer else None,
    )


@router.get("/produce/offers", response_model=list[MarketListing])
def my_offers(principal: BuyerPrincipal, db: DbSession):
    """Crops you made an offer on (any status), newest offer first."""
    vendor = buying_vendor(db, principal)
    offers = db.scalars(
        select(ProduceOffer).where(ProduceOffer.vendor_id == vendor.id).order_by(ProduceOffer.id.desc())
    )
    seen, out, book = set(), [], RuleBook.load(db)
    for o in offers:
        if o.listing_id not in seen:
            seen.add(o.listing_id)
            out.append(_market_listing(db, o.listing, vendor.id, book))
    return out


@router.get("/produce/{public_id}", response_model=MarketDetail)
def listing_detail(public_id: str, principal: BuyerPrincipal, db: DbSession):
    vendor = buying_vendor(db, principal)
    lst = _listing(db, public_id)
    if lst.status != "open" and not any(o.vendor_id == vendor.id for o in lst.offers):
        raise not_found("listing")
    return _detail(db, lst, vendor.id)


class OfferIn(BaseModel):
    price_per_unit: float = Field(gt=0, le=10_000_000)  # rupees per the listing's unit
    quantity: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    pickup_on: date | None = None
    message: str | None = Field(default=None, max_length=500)


@router.post("/produce/{public_id}/offers", response_model=MarketDetail, status_code=status.HTTP_201_CREATED)
def make_offer(public_id: str, body: OfferIn, principal: BuyerPrincipal, db: DbSession, request: Request):
    vendor = buying_vendor(db, principal)
    lst = _listing(db, public_id)
    if lst.status != "open":
        raise AppError(409, "listing_not_open", "The farmer isn't selling this any more")
    if any(o.vendor_id == vendor.id and o.status == "pending" for o in lst.offers):
        raise AppError(409, "offer_pending", "You already have an offer waiting; withdraw it to make a new one")
    if body.quantity > lst.quantity:
        raise AppError(422, "quantity_too_high", "More than the farmer is selling")
    o = ProduceOffer(
        listing_id=lst.id, vendor_id=vendor.id, user_id=principal.user.id,
        price_per_unit_paise=round(body.price_per_unit * 100), quantity=body.quantity, pickup_on=body.pickup_on,
        message=(body.message or "").strip() or None,
    )  # fmt: skip
    db.add(o)
    db.flush()
    record(db, "erp.produce.offer", "produce_offer", o.id, actor_id=principal.user.id, request=request,
           listing=lst.public_id, price_per_unit=body.price_per_unit)  # fmt: skip
    db.commit()
    db.refresh(lst)
    return _detail(db, lst, vendor.id)


@router.post("/produce/offers/{public_id}/withdraw", response_model=MarketDetail)
def withdraw_offer(public_id: str, principal: BuyerPrincipal, db: DbSession, request: Request):
    vendor = buying_vendor(db, principal)
    o = db.scalar(select(ProduceOffer).where(ProduceOffer.public_id == public_id))
    if o is None or o.vendor_id != vendor.id:
        raise not_found("offer")
    if o.status != "pending":
        raise AppError(409, "offer_not_open", "Only a waiting offer can be withdrawn")
    o.status, o.responded_at = "withdrawn", utcnow()
    record(db, "erp.produce.offer_withdraw", "produce_offer", o.id, actor_id=principal.user.id, request=request)
    db.commit()
    return _detail(db, o.listing, vendor.id)


# ---------- Annadata staff: the market ----------


class AdminListing(MarketListing):
    farmer_id: int
    offers_total: int
    accepted_buyer: str | None


@router.get("/admin/produce", response_model=list[AdminListing])
def admin_market(
    _: MarketViewer,
    db: DbSession,
    status_: Annotated[Literal["open", "agreed", "closed", "all"], Query(alias="status")] = "all",
    limit: Annotated[int, Query(ge=1, le=500)] = 200,
):
    q = select(ProduceListing)
    if status_ != "all":
        q = q.where(ProduceListing.status == status_)
    book = RuleBook.load(db)
    out = []
    for lst in db.scalars(q.order_by(ProduceListing.id.desc()).limit(limit)):
        base = _market_listing(db, lst, None, book)
        acc = next((o for o in lst.offers if o.status == "accepted"), None)
        v = db.get(Vendor, acc.vendor_id) if acc else None
        out.append(AdminListing(**base.model_dump(), farmer_id=lst.farmer_id, offers_total=len(lst.offers),
                                accepted_buyer=v.trade_name if v else None))  # fmt: skip
    return out


@router.get("/admin/produce/{public_id}", response_model=MarketDetail)
def admin_listing(public_id: str, _: MarketViewer, db: DbSession):
    return _detail(db, _listing(db, public_id), None)


# ---------- Annadata staff: the rule book ----------


class UseIO(BaseModel):
    crop_code: str
    target: str = Field(default="", max_length=160)
    dose: str | None = Field(default=None, max_length=160)
    waiting_days: int | None = Field(default=None, ge=0, le=365)


class RuleProductIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    kind: Literal[PRODUCT_KINDS]  # type: ignore[valid-type]
    active_ingredient: str | None = Field(default=None, max_length=160)
    brands: str | None = Field(default=None, max_length=1000)
    status: Literal[PRODUCT_STATUSES] = "approved"  # type: ignore[valid-type]
    status_note: str | None = Field(default=None, max_length=1000)
    source: str | None = Field(default=None, max_length=300)
    uses: list[UseIO] = []


class RuleProductOut(RuleProductIn):
    id: int
    reviewed_at: str | None
    reviewed_by: str | None
    updated_at: str | None


class RuleSummary(BaseModel):
    products: int
    products_unreviewed: int
    banned: int
    tips: int
    tips_unreviewed: int


def _user_email(db, user_id):
    from app.modules.iam.models import ErpUser

    u = db.get(ErpUser, user_id) if user_id else None
    return u.email if u else None


def _product_out(db, p: AgroProduct) -> RuleProductOut:
    return RuleProductOut(
        id=p.id, name=p.name, kind=p.kind, active_ingredient=p.active_ingredient, brands=p.brands, status=p.status,
        status_note=p.status_note, source=p.source,
        uses=[UseIO(crop_code=u.crop_code, target=u.target, dose=u.dose, waiting_days=u.waiting_days) for u in p.uses],
        reviewed_at=p.reviewed_at.isoformat() if p.reviewed_at else None,
        reviewed_by=_user_email(db, p.reviewed_by_id),
        updated_at=p.updated_at.isoformat() if p.updated_at else None,
    )  # fmt: skip


@router.get("/admin/rules/summary", response_model=RuleSummary)
def rules_summary(_: RuleEditor, db: DbSession):
    prods = list(db.scalars(select(AgroProduct)))
    tips = list(db.scalars(select(CropTip)))
    return RuleSummary(
        products=len(prods),
        products_unreviewed=sum(1 for p in prods if p.reviewed_at is None),
        banned=sum(1 for p in prods if p.status == "banned"),
        tips=len(tips),
        tips_unreviewed=sum(1 for t in tips if t.reviewed_at is None),
    )


@router.get("/admin/rules/products", response_model=list[RuleProductOut])
def rule_products(
    _: RuleEditor,
    db: DbSession,
    q: str | None = None,
    kind: str | None = None,
    status_: Annotated[str | None, Query(alias="status")] = None,
    crop: str | None = None,
    unreviewed: bool = False,
):
    rows = list(db.scalars(select(AgroProduct).order_by(AgroProduct.name)))
    if q:
        n = q.lower()
        rows = [p for p in rows if n in f"{p.name} {p.brands or ''} {p.active_ingredient or ''}".lower()]
    if kind:
        rows = [p for p in rows if p.kind == kind]
    if status_:
        rows = [p for p in rows if p.status == status_]
    if crop:
        rows = [p for p in rows if any(u.crop_code == crop for u in p.uses)]
    if unreviewed:
        rows = [p for p in rows if p.reviewed_at is None]
    return [_product_out(db, p) for p in rows]


def _apply_product(db, p: AgroProduct, body: RuleProductIn) -> None:
    for c in {u.crop_code for u in body.uses}:
        from app.api.deps import ensure_crop_exists

        ensure_crop_exists(db, c)
    keys = [(u.crop_code, u.target) for u in body.uses]
    if len(keys) != len(set(keys)):
        raise AppError(422, "duplicate_use", "The same crop and target is listed twice")
    p.name, p.kind, p.active_ingredient = body.name.strip(), body.kind, body.active_ingredient
    p.brands, p.status, p.status_note, p.source = body.brands, body.status, body.status_note, body.source
    p.uses.clear()
    db.flush()
    p.uses.extend(ProductCropUse(crop_code=u.crop_code, target=u.target, dose=u.dose, waiting_days=u.waiting_days)
                  for u in body.uses)  # fmt: skip
    p.reviewed_at = p.reviewed_by_id = None  # any change needs a fresh review


def _name_free(db, name: str, own_id: int | None = None) -> None:
    other = db.scalar(select(AgroProduct).where(AgroProduct.name == name.strip()))
    if other is not None and other.id != own_id:
        raise AppError(409, "name_taken", "A product with this name is already in the rule book")


@router.post("/admin/rules/products", response_model=RuleProductOut, status_code=status.HTTP_201_CREATED)
def add_product(body: RuleProductIn, principal: RuleEditor, db: DbSession, request: Request):
    _name_free(db, body.name)
    p = AgroProduct(name=body.name.strip(), kind=body.kind)
    db.add(p)
    _apply_product(db, p, body)
    db.flush()
    record(db, "erp.rules.product_add", "agro_product", p.id, actor_id=principal.user.id, request=request, name=p.name)
    db.commit()
    return _product_out(db, p)


def _product(db, product_id: int) -> AgroProduct:
    p = db.get(AgroProduct, product_id)
    if p is None:
        raise not_found("product")
    return p


@router.put("/admin/rules/products/{product_id}", response_model=RuleProductOut)
def edit_product(product_id: int, body: RuleProductIn, principal: RuleEditor, db: DbSession, request: Request):
    p = _product(db, product_id)
    _name_free(db, body.name, p.id)
    _apply_product(db, p, body)
    record(db, "erp.rules.product_edit", "agro_product", p.id, actor_id=principal.user.id, request=request,
           name=p.name, status=p.status)  # fmt: skip
    db.commit()
    db.refresh(p)
    return _product_out(db, p)


@router.post("/admin/rules/products/{product_id}/review", response_model=RuleProductOut)
def review_product(product_id: int, principal: RuleEditor, db: DbSession, request: Request):
    """'An agronomist checked this against the label claim / government order.'"""
    p = _product(db, product_id)
    p.reviewed_at, p.reviewed_by_id = utcnow(), principal.user.id
    record(db, "erp.rules.product_review", "agro_product", p.id, actor_id=principal.user.id, request=request)
    db.commit()
    return _product_out(db, p)


@router.delete("/admin/rules/products/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_product(product_id: int, principal: RuleEditor, db: DbSession, request: Request):
    p = _product(db, product_id)
    record(db, "erp.rules.product_delete", "agro_product", p.id, actor_id=principal.user.id, request=request,
           name=p.name)  # fmt: skip
    db.delete(p)
    db.commit()


class TipIn(BaseModel):
    crop_code: str
    from_day: int = Field(ge=0, le=400)
    to_day: int = Field(ge=0, le=400)
    topic: Literal[TIP_TOPICS]  # type: ignore[valid-type]
    title_en: str = Field(min_length=2, max_length=160)
    title_te: str = Field(min_length=2, max_length=300)
    body_en: str = Field(min_length=2, max_length=2000)
    body_te: str = Field(min_length=2, max_length=4000)
    source: str | None = Field(default=None, max_length=300)


class TipAdminOut(TipIn):
    id: int
    reviewed_at: str | None
    reviewed_by: str | None


def _tip_out(db, t: CropTip) -> TipAdminOut:
    return TipAdminOut(
        id=t.id, crop_code=t.crop_code, from_day=t.from_day, to_day=t.to_day, topic=t.topic, title_en=t.title_en,
        title_te=t.title_te, body_en=t.body_en, body_te=t.body_te, source=t.source,
        reviewed_at=t.reviewed_at.isoformat() if t.reviewed_at else None, reviewed_by=_user_email(db, t.reviewed_by_id),
    )  # fmt: skip


@router.get("/admin/rules/tips", response_model=list[TipAdminOut])
def rule_tips(_: RuleEditor, db: DbSession, crop: str | None = None):
    q = select(CropTip).order_by(CropTip.crop_code, CropTip.from_day)
    if crop:
        q = q.where(CropTip.crop_code == crop)
    return [_tip_out(db, t) for t in db.scalars(q)]


def _apply_tip(db, t: CropTip, body: TipIn) -> None:
    from app.api.deps import ensure_crop_exists

    ensure_crop_exists(db, body.crop_code)
    if body.to_day < body.from_day:
        raise AppError(422, "bad_days", "'To day' must be after 'from day'")
    for k, v in body.model_dump().items():
        setattr(t, k, v.strip() if isinstance(v, str) else v)
    t.reviewed_at = t.reviewed_by_id = None


@router.post("/admin/rules/tips", response_model=TipAdminOut, status_code=status.HTTP_201_CREATED)
def add_tip(body: TipIn, principal: RuleEditor, db: DbSession, request: Request):
    t = CropTip()
    _apply_tip(db, t, body)
    db.add(t)
    db.flush()
    record(db, "erp.rules.tip_add", "crop_tip", t.id, actor_id=principal.user.id, request=request)
    db.commit()
    return _tip_out(db, t)


def _tip(db, tip_id: int) -> CropTip:
    t = db.get(CropTip, tip_id)
    if t is None:
        raise not_found("tip")
    return t


@router.put("/admin/rules/tips/{tip_id}", response_model=TipAdminOut)
def edit_tip(tip_id: int, body: TipIn, principal: RuleEditor, db: DbSession, request: Request):
    t = _tip(db, tip_id)
    _apply_tip(db, t, body)
    record(db, "erp.rules.tip_edit", "crop_tip", t.id, actor_id=principal.user.id, request=request)
    db.commit()
    return _tip_out(db, t)


@router.post("/admin/rules/tips/{tip_id}/review", response_model=TipAdminOut)
def review_tip(tip_id: int, principal: RuleEditor, db: DbSession, request: Request):
    t = _tip(db, tip_id)
    t.reviewed_at, t.reviewed_by_id = utcnow(), principal.user.id
    record(db, "erp.rules.tip_review", "crop_tip", t.id, actor_id=principal.user.id, request=request)
    db.commit()
    return _tip_out(db, t)


@router.delete("/admin/rules/tips/{tip_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_tip(tip_id: int, principal: RuleEditor, db: DbSession, request: Request):
    t = _tip(db, tip_id)
    record(db, "erp.rules.tip_delete", "crop_tip", t.id, actor_id=principal.user.id, request=request)
    db.delete(t)
    db.commit()
