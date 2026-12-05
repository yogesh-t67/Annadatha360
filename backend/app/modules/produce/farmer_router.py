"""Farmer app: advice, seasons with their Crop Passport, and selling the crop to buyers (docs/api/crop-passport.md)."""

import logging
from datetime import date, timedelta
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app.api.deps import CurrentFarmer, DbSession, ensure_crop_exists
from app.core.errors import AppError, not_found
from app.core.security import utcnow
from app.models import CropPlan
from app.models import Field as FarmField
from app.modules.croprules.models import AgroProduct, CropTip
from app.modules.croprules.service import (
    AdviceOut,
    RuleBook,
    SeasonSafety,
    TipOut,
    countdown,
    no_spray_today,
    season_records,
    season_safety,
    tips_for,
)
from app.modules.produce import passport as pp
from app.modules.produce.models import ProduceListing, ProduceOffer
from app.modules.vendors.models import Vendor
from app.schemas.farmer import CropRef
from app.services.crop_history import today_ist
from app.services.serializers import crop_ref
from app.services.weather import WeatherProvider, get_forecast, get_weather_provider

router = APIRouter(tags=["crop passport"])
log = logging.getLogger("annadata.produce")


# ---------- rule book (product picker) ----------


class ProductOut(BaseModel):
    id: int
    name: str
    kind: str
    brands: str | None
    status: str  # approved | restricted | banned
    status_note: str | None
    for_crop: bool  # approved on the crop asked for
    target: str | None
    dose: str | None
    waiting_days: int | None
    reviewed: bool


@router.get("/rules/products", response_model=list[ProductOut])
def products(
    _: CurrentFarmer,
    db: DbSession,
    crop: str | None = None,
    q: Annotated[str | None, Query(max_length=60)] = None,
    kind: Literal["pesticide", "fertilizer"] | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
):
    """Products to pick from when logging a spray or fertiliser. With `crop`, the ones approved on it come first;
    banned ones are only returned when searched for by name (so the app can warn)."""
    rows = list(db.scalars(select(AgroProduct).order_by(AgroProduct.name)))
    if kind == "fertilizer":
        rows = [p for p in rows if p.kind == "fertilizer"]
    elif kind == "pesticide":
        rows = [p for p in rows if p.kind != "fertilizer"]
    if q and q.strip():
        book = RuleBook(products=rows)
        needle = q.strip().lower()
        hit = book.match(q)
        rows = [
            p for p in rows if needle in f"{p.name} {p.brands or ''} {p.active_ingredient or ''}".lower() or p is hit
        ]
    else:
        rows = [p for p in rows if p.status != "banned"]
    out = []
    for p in rows:
        uses = [u for u in p.uses if u.crop_code == crop] if crop else []
        use = max(uses, key=lambda u: u.waiting_days or 0) if uses else None
        out.append(
            ProductOut(
                id=p.id,
                name=p.name,
                kind=p.kind,
                brands=p.brands,
                status=p.status,
                status_note=p.status_note,
                for_crop=use is not None,
                target=use.target if use else None,
                dose=use.dose if use else None,
                waiting_days=use.waiting_days if use else None,
                reviewed=p.reviewed_at is not None,
            )  # fmt: skip
        )
    if crop:
        out.sort(key=lambda p: (not p.for_crop, p.name))
    return out[:limit]


# ---------- advice for today ----------


class AdviceToday(BaseModel):
    alerts: list[AdviceOut]  # don't harvest before…, not a spraying day
    tips: list[TipOut]  # crop-stage tips for each growing season


def _active_plans(db, farmer) -> list[CropPlan]:
    return list(
        db.scalars(
            select(CropPlan)
            .where(CropPlan.farmer_id == farmer.id, CropPlan.status.in_(("planned", "active")))
            .order_by(CropPlan.id)
        )
    )


@router.get("/farm/advice", response_model=AdviceToday)
def advice_today(
    farmer: CurrentFarmer, db: DbSession, weather: Annotated[WeatherProvider, Depends(get_weather_provider)]
):
    lang, today = farmer.preferred_language, today_ist()
    book = RuleBook.load(db)
    alerts: list[AdviceOut] = []
    tips: list[TipOut] = []
    for plan in _active_plans(db, farmer):
        crop = crop_ref(db, plan.crop_code, lang)
        records = season_records(db, plan)
        safety, checks = season_safety(book, plan, records, crop.name if crop else None, lang, today)
        if safety.safe_from:
            last = max((c for c in checks.values() if c.safe_from == safety.safe_from), key=lambda c: c.record.id)
            name = last.product.name if last.product else last.record.name
            alerts.append(countdown(crop.name if crop else plan.crop_code, safety.safe_from, name, lang, today))
        tips.extend(tips_for(db, plan, lang, today))
    if farmer.latitude is not None and farmer.longitude is not None and tips:
        try:
            days = get_forecast(weather, farmer.latitude, farmer.longitude).days
            if days and not days[0].good_for_spraying:
                alerts.append(no_spray_today(lang))
        except Exception as exc:  # weather is a bonus here
            log.info("Advice: weather unavailable: %s", exc)
    return AdviceToday(alerts=alerts, tips=tips)


# ---------- crop guide: every step from sowing to harvest ----------


class GuideStep(BaseModel):
    id: int
    from_day: int  # days after sowing
    to_day: int
    start_on: date | None  # the calendar days, once the sowing date is known
    end_on: date | None
    topic: str  # fertilizer | pest | irrigation | harvest | general
    title: str
    body: str
    state: Literal["done", "now", "next", "later"]  # next: starts within NEXT_DAYS
    reviewed: bool  # checked by Annadata's team (Rule book)


class CropGuide(BaseModel):
    plan_id: int
    field_id: int
    field_name: str | None
    crop: CropRef | None
    sowing_date: date | None  # None: the app asks "When did you sow?"
    day: int | None  # days since sowing today (None before sowing or without a date)
    harvest_day: int | None  # the last step's last day: about when the crop is ready
    steps: list[GuideStep]  # [] when there is no guide for this crop yet


NEXT_DAYS = 14


def guide_steps(db, plan: CropPlan, lang: str, today: date) -> tuple[int | None, list[GuideStep]]:
    sown = plan.sowing_date
    day = (today - sown).days if sown and sown <= today else None
    te = lang == "te"
    steps = []
    for t in db.scalars(
        select(CropTip)
        .where(CropTip.crop_code == plan.crop_code)
        .order_by(CropTip.from_day, CropTip.to_day, CropTip.id)
    ):
        if day is None:
            state = "later"
        elif t.to_day < day:
            state = "done"
        elif t.from_day <= day:
            state = "now"
        elif t.from_day <= day + NEXT_DAYS:
            state = "next"
        else:
            state = "later"
        steps.append(
            GuideStep(
                id=t.id,
                from_day=t.from_day,
                to_day=t.to_day,
                start_on=sown + timedelta(days=t.from_day) if sown else None,
                end_on=sown + timedelta(days=t.to_day) if sown else None,
                topic=t.topic,
                title=t.title_te if te else t.title_en,
                body=t.body_te if te else t.body_en,
                state=state,
                reviewed=t.reviewed_at is not None,
            )
        )
    return day, steps


@router.get("/farm/guide", response_model=list[CropGuide])
def crop_guide(farmer: CurrentFarmer, db: DbSession):
    """For each crop now growing: what to do and when, from sowing to harvest, with what's due now and next.
    A season without a sowing date comes back with sowing_date null: record the sowing (crop history, kind
    "sowing") to get the dates."""
    lang, today = farmer.preferred_language, today_ist()
    out = []
    for plan in _active_plans(db, farmer):
        field = db.get(FarmField, plan.field_id)
        day, steps = guide_steps(db, plan, lang, today)
        out.append(
            CropGuide(
                plan_id=plan.id,
                field_id=plan.field_id,
                field_name=field.name if field else None,
                crop=crop_ref(db, plan.crop_code, lang),
                sowing_date=plan.sowing_date,
                day=day,
                harvest_day=max((s.to_day for s in steps), default=None),
                steps=steps,
            )
        )
    return out


# ---------- seasons ----------


class ListingBrief(BaseModel):
    public_id: str
    status: str
    pending_offers: int


class SeasonOut(BaseModel):
    plan_id: int
    field_id: int
    field_name: str | None
    crop: CropRef | None
    season: str
    year: int
    status: str  # active | harvested
    sowing_date: date | None
    day: int | None
    safety: SeasonSafety
    share_url: str | None
    listing: ListingBrief | None


def _owned_plan(db, farmer, plan_id: int) -> CropPlan:
    p = db.get(CropPlan, plan_id)
    if p is None or p.farmer_id != farmer.id:
        raise not_found("season")
    return p


def _listing_brief(db, plan_id: int) -> ListingBrief | None:
    lst = db.scalar(
        select(ProduceListing)
        .where(ProduceListing.plan_id == plan_id, ProduceListing.status != "closed")
        .order_by(ProduceListing.id.desc())
        .limit(1)
    )
    if lst is None:
        return None
    pending = sum(1 for o in lst.offers if o.status == "pending")
    return ListingBrief(public_id=lst.public_id, status=lst.status, pending_offers=pending)


@router.get("/seasons", response_model=list[SeasonOut])
def seasons(farmer: CurrentFarmer, db: DbSession):
    """The farmer's seasons, growing ones first. Only seasons with entries (or a sowing date) are shown."""
    lang, today = farmer.preferred_language, today_ist()
    book = RuleBook.load(db)
    plans = db.scalars(select(CropPlan).where(CropPlan.farmer_id == farmer.id).order_by(CropPlan.id.desc()))
    out = []
    for plan in plans:
        records = season_records(db, plan)
        if not records and plan.sowing_date is None:
            continue
        crop = crop_ref(db, plan.crop_code, lang)
        safety, _ = season_safety(book, plan, records, crop.name if crop else None, lang, today)
        field = db.get(FarmField, plan.field_id)
        out.append(
            SeasonOut(
                plan_id=plan.id,
                field_id=plan.field_id,
                field_name=field.name if field else None,
                crop=crop,
                season=plan.season,
                year=plan.year,
                status="harvested" if plan.status == "harvested" else "active",
                sowing_date=plan.sowing_date,
                day=(today - plan.sowing_date).days if plan.sowing_date and plan.sowing_date <= today else None,
                safety=safety,
                share_url=pp.share_url(plan),
                listing=_listing_brief(db, plan.id),
            )  # fmt: skip
        )
    out.sort(key=lambda s: s.status == "harvested")
    return out


@router.get("/seasons/{plan_id}", response_model=pp.PassportOut)
def season_passport(plan_id: int, farmer: CurrentFarmer, db: DbSession):
    return pp.build(db, _owned_plan(db, farmer, plan_id), farmer.preferred_language, owner=True)


class ShareOut(BaseModel):
    share_url: str


@router.post("/seasons/{plan_id}/share", response_model=ShareOut)
def share(plan_id: int, farmer: CurrentFarmer, db: DbSession):
    """The farmer agrees to share this season's Crop Passport: anyone with the link can see it (no phone number)."""
    plan = _owned_plan(db, farmer, plan_id)
    if not plan.share_token:
        plan.share_token = pp.new_share_token()
        db.commit()
    return ShareOut(share_url=pp.share_url(plan))


@router.delete("/seasons/{plan_id}/share", status_code=status.HTTP_204_NO_CONTENT)
def unshare(plan_id: int, farmer: CurrentFarmer, db: DbSession):
    """Stop sharing: the old link stops working."""
    plan = _owned_plan(db, farmer, plan_id)
    plan.share_token = None
    db.commit()


@router.post("/seasons/{plan_id}/finish", response_model=pp.PassportOut)
def finish(plan_id: int, farmer: CurrentFarmer, db: DbSession):
    """The season is over (last picking done). Its entries are locked: buyers know they weren't changed later."""
    plan = _owned_plan(db, farmer, plan_id)
    plan.status = "harvested"
    db.commit()
    return pp.build(db, plan, farmer.preferred_language, owner=True)


# ---------- the public link ----------


@router.get("/passport/{token}", response_model=pp.PassportOut)
def public_passport(token: str, db: DbSession, lang: Literal["en", "te"] = "en"):
    """No login: the farmer shared this link (or the QR code). Stops working when they stop sharing."""
    plan = db.scalar(select(CropPlan).where(CropPlan.share_token == token)) if len(token) >= 16 else None
    if plan is None:
        raise not_found("passport")
    return pp.build(db, plan, lang)


# ---------- selling ----------


class ListingIn(BaseModel):
    plan_id: int | None = None  # the season to show buyers (strongly recommended)
    crop_code: str | None = None  # taken from the season when it's given
    quantity: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    unit: Literal["quintal", "kg", "tonne"] = "quintal"
    ready_on: date
    asking_price: float | None = Field(default=None, gt=0, le=10_000_000)  # rupees per unit; none: "make an offer"
    notes: str | None = Field(default=None, max_length=500)


class OfferOut(BaseModel):
    public_id: str
    buyer: str  # the buyer's business name
    buyer_district: str | None
    price_per_unit: float
    quantity: float
    pickup_on: date | None
    message: str | None
    status: str
    created_at: str
    contact_phone: str | None  # only once the farmer accepted this offer


class ListingOut(BaseModel):
    public_id: str
    plan_id: int | None
    crop: CropRef | None
    quantity: float
    unit: str
    ready_on: date
    asking_price: float | None
    notes: str | None
    status: str  # open | agreed | closed
    created_at: str
    offers: list[OfferOut]


def _offer_out(db, o: ProduceOffer, farmer_view: bool = True) -> OfferOut:
    v = db.get(Vendor, o.vendor_id)
    return OfferOut(
        public_id=o.public_id,
        buyer=v.trade_name if v else "Buyer",
        buyer_district=v.district_code if v else None,
        price_per_unit=o.price_per_unit_paise / 100,
        quantity=float(o.quantity),
        pickup_on=o.pickup_on,
        message=o.message,
        status=o.status,
        created_at=o.created_at.isoformat() if o.created_at else "",
        contact_phone=(v.contact_phone if v else None) if o.status == "accepted" else None,
    )


def listing_out(db, lst: ProduceListing, lang: str) -> ListingOut:
    return ListingOut(
        public_id=lst.public_id,
        plan_id=lst.plan_id,
        crop=crop_ref(db, lst.crop_code, lang),
        quantity=float(lst.quantity),
        unit=lst.unit,
        ready_on=lst.ready_on,
        asking_price=lst.asking_price_paise / 100 if lst.asking_price_paise else None,
        notes=lst.notes,
        status=lst.status,
        created_at=lst.created_at.isoformat() if lst.created_at else "",
        offers=[_offer_out(db, o) for o in lst.offers if o.status != "withdrawn"],
    )


def _owned_listing(db, farmer, public_id: str) -> ProduceListing:
    lst = db.scalar(select(ProduceListing).where(ProduceListing.public_id == public_id))
    if lst is None or lst.farmer_id != farmer.id:
        raise not_found("listing")
    return lst


def _owned_offer(db, farmer, public_id: str) -> ProduceOffer:
    o = db.scalar(select(ProduceOffer).where(ProduceOffer.public_id == public_id))
    if o is None or o.listing.farmer_id != farmer.id:
        raise not_found("offer")
    return o


@router.post("/produce/listings", response_model=ListingOut, status_code=status.HTTP_201_CREATED)
def create_listing(body: ListingIn, farmer: CurrentFarmer, db: DbSession):
    """'I am selling'. Buyers on Annadata see it with the season's Crop Passport, the farmer's first name and
    village, never the phone number (that comes only with an accepted offer)."""
    plan = _owned_plan(db, farmer, body.plan_id) if body.plan_id is not None else None
    crop_code = plan.crop_code if plan else body.crop_code
    if not crop_code:
        raise AppError(422, "crop_required", "Say which crop you are selling")
    ensure_crop_exists(db, crop_code)
    if body.ready_on < today_ist() - timedelta(days=30):
        raise AppError(422, "ready_on_past", "The ready date is too far in the past")
    if plan is not None and db.scalar(
        select(func.count())
        .select_from(ProduceListing)
        .where(ProduceListing.plan_id == plan.id, ProduceListing.status == "open")  # fmt: skip
    ):
        raise AppError(409, "already_listed", "This crop is already up for sale")
    lst = ProduceListing(
        farmer_id=farmer.id, plan_id=plan.id if plan else None, crop_code=crop_code, quantity=body.quantity,
        unit=body.unit, ready_on=body.ready_on,
        asking_price_paise=round(body.asking_price * 100) if body.asking_price else None,
        state=farmer.state, district=farmer.district, mandal=farmer.mandal, village=farmer.village,
        notes=(body.notes or "").strip() or None,
    )  # fmt: skip
    db.add(lst)
    db.commit()
    db.refresh(lst)
    return listing_out(db, lst, farmer.preferred_language)


@router.get("/produce/listings", response_model=list[ListingOut])
def my_listings(farmer: CurrentFarmer, db: DbSession):
    rows = db.scalars(
        select(ProduceListing).where(ProduceListing.farmer_id == farmer.id).order_by(ProduceListing.id.desc())
    )
    return [listing_out(db, lst, farmer.preferred_language) for lst in rows]


@router.post("/produce/listings/{public_id}/close", response_model=ListingOut)
def close_listing(public_id: str, farmer: CurrentFarmer, db: DbSession):
    """Not selling any more (sold elsewhere, changed mind). Pending offers end."""
    lst = _owned_listing(db, farmer, public_id)
    lst.status, lst.closed_at = "closed", utcnow()
    for o in lst.offers:
        if o.status == "pending":
            o.status, o.responded_at = "declined", utcnow()
    db.commit()
    return listing_out(db, lst, farmer.preferred_language)


@router.post("/produce/offers/{public_id}/accept", response_model=ListingOut)
def accept_offer(public_id: str, farmer: CurrentFarmer, db: DbSession):
    """Deal: the farmer and this buyer get each other's phone numbers; the other offers end."""
    o = _owned_offer(db, farmer, public_id)
    lst = o.listing
    if lst.status != "open" or o.status != "pending":
        raise AppError(409, "offer_not_open", "This offer can't be accepted any more")
    now = utcnow()
    o.status, o.responded_at = "accepted", now
    for other in lst.offers:
        if other.id != o.id and other.status == "pending":
            other.status, other.responded_at = "lost", now
    lst.status = "agreed"
    db.commit()
    return listing_out(db, lst, farmer.preferred_language)


@router.post("/produce/offers/{public_id}/decline", response_model=ListingOut)
def decline_offer(public_id: str, farmer: CurrentFarmer, db: DbSession):
    o = _owned_offer(db, farmer, public_id)
    if o.status != "pending":
        raise AppError(409, "offer_not_open", "This offer was already answered")
    o.status, o.responded_at = "declined", utcnow()
    db.commit()
    return listing_out(db, o.listing, farmer.preferred_language)
