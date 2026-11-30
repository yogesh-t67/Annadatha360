"""Crop Passport: one season of one crop on one farm, from sowing to harvest, checked against the rule book.

The farmer sees it in the app; buyers see it with a crop for sale, or through a link the farmer shared. Buyers never
see the farmer's phone number, exact location or private notes.
"""

import secrets
from datetime import date

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import CropPlan, Diagnosis, Farmer, Field
from app.models.crop_history import CropRecord, FarmerPhoto
from app.modules.croprules.service import AdviceOut, RuleBook, SeasonSafety, season_records, season_safety
from app.schemas.farmer import CropRef
from app.services.crop_history import photo_url, season_of, today_ist
from app.services.serializers import crop_ref

DISCLAIMER = (
    "Entered by the farmer in the Annadata app and checked against government rules (CIB&RC label claims, "
    "Govt of India pesticide orders). Entries marked verified come from Annadata shop purchases or Crop Doctor."
)


class PassportPhoto(BaseModel):
    url: str
    thumb_url: str


class PassportCheck(BaseModel):
    """A Crop Diagnosis photo of this crop this season (healthy ones too): what the crop looked like, and when."""

    taken_on: date
    health_status: str | None  # healthy | problem | unclear (from the AI's check)
    issue: str | None
    photo: PassportPhoto


class PassportEntry(BaseModel):
    id: int
    kind: str
    happened_on: date
    day: int | None  # days after sowing
    name: str
    quantity: float | None
    unit: str | None
    treatment: str | None
    notes: str | None  # the farmer's own view only
    source: str
    verified: bool
    edited: bool
    product: str | None  # rule-book product it was matched to
    product_status: str | None  # approved | restricted | banned
    check: str  # ok | banned | not_for_crop | unknown | n/a
    advice: list[AdviceOut]
    photos: list[PassportPhoto]


class PassportPlace(BaseModel):
    state: str | None
    district: str | None
    mandal: str | None
    village: str | None


class PassportOut(BaseModel):
    plan_id: int
    crop: CropRef | None
    season: str
    year: int
    status: str  # active | harvested
    sowing_date: date | None
    acres: float | None
    farmer_name: str  # first name only
    place: PassportPlace
    safety: SeasonSafety
    entries: list[PassportEntry]
    crop_checks: list[PassportCheck] = []  # Crop Diagnosis photos of this crop this season
    share_url: str | None  # owner only
    disclaimer: str


def first_name(name: str | None) -> str:
    return (name or "").strip().split(" ")[0] or "Farmer"


def share_url(plan: CropPlan) -> str | None:
    if not plan.share_token:
        return None
    return f"{get_settings().erp_web_base_url.rstrip('/')}/passport/{plan.share_token}"


def new_share_token() -> str:
    return secrets.token_urlsafe(18)[:24]


def crop_checks(db: Session, plan: CropPlan) -> list[PassportCheck]:
    """Crop Diagnosis photos of this crop in this season that aren't already on an entry (healthy checks, mostly).
    Photos that weren't of a plant, or were too unclear, are left out."""
    rows = db.execute(
        select(FarmerPhoto, Diagnosis)
        .join(Diagnosis, Diagnosis.id == FarmerPhoto.diagnosis_id)
        .where(
            FarmerPhoto.farmer_id == plan.farmer_id,
            FarmerPhoto.record_id.is_(None),
            Diagnosis.crop_code == plan.crop_code,
        )
        .order_by(FarmerPhoto.id)
    ).all()
    out = []
    for photo, d in rows:
        if d.field_id is not None and d.field_id != plan.field_id:
            continue
        result = d.result or {}
        if result.get("is_plant_image") is False or result.get("image_quality") == "poor":
            continue
        taken = (photo.created_at or d.created_at).date()
        if season_of(taken) != (plan.season, plan.year):
            continue
        out.append(
            PassportCheck(
                taken_on=taken,
                health_status=result.get("health_status"),
                issue=(result.get("issue") or {}).get("name"),
                photo=PassportPhoto(url=photo_url(photo.id), thumb_url=photo_url(photo.id, "thumb")),
            )
        )
    return out


def build(db: Session, plan: CropPlan, lang: str, owner: bool = False, book: RuleBook | None = None) -> PassportOut:
    farmer = db.get(Farmer, plan.farmer_id)
    field = db.get(Field, plan.field_id)
    records = season_records(db, plan)
    crop = crop_ref(db, plan.crop_code, lang)
    today = today_ist()
    safety, checks = season_safety(book or RuleBook.load(db), plan, records, crop.name if crop else None, lang, today)
    entries = []
    for r in records:
        c = checks[r.id]
        entries.append(
            PassportEntry(
                id=r.id,
                kind=r.kind,
                happened_on=r.happened_on,
                day=(r.happened_on - plan.sowing_date).days if plan.sowing_date else None,
                name=r.name,
                quantity=float(r.quantity) if r.quantity is not None else None,
                unit=r.unit,
                treatment=r.treatment,
                notes=r.notes if owner else None,
                source=r.source,
                verified=r.source in ("shop", "diagnosis"),
                edited=bool(r.updated_at and r.created_at and (r.updated_at - r.created_at).total_seconds() > 86400),
                product=c.product.name if c.product else None,
                product_status=c.product.status if c.product else None,
                check=c.status,
                advice=c.advice,
                photos=[PassportPhoto(url=photo_url(p.id), thumb_url=photo_url(p.id, "thumb")) for p in r.photos],
            )
        )
    return PassportOut(
        plan_id=plan.id,
        crop=crop,
        season=plan.season,
        year=plan.year,
        status="harvested" if plan.status == "harvested" else "active",
        sowing_date=plan.sowing_date,
        acres=float(field.acreage) if field and field.acreage is not None else None,
        farmer_name=first_name(farmer.name if farmer else None),
        place=PassportPlace(
            state=farmer.state if farmer else None,
            district=farmer.district if farmer else None,
            mandal=farmer.mandal if farmer else None,
            village=farmer.village if farmer else None,
        ),
        safety=safety,
        entries=entries,
        crop_checks=crop_checks(db, plan),
        share_url=share_url(plan) if owner else None,
        disclaimer=DISCLAIMER,
    )


# ---------- putting entries into seasons ----------


def attach_season(db: Session, r: CropRecord) -> None:
    """Every entry on a farm belongs to that farm's current season of its crop; a new one starts when needed.
    Sowing sets the season's sowing date. A finished season (harvested) is never added to."""
    if r.field_id is None or r.crop_code is None:
        r.plan_id = None
        return
    plan = db.scalar(
        select(CropPlan)
        .where(
            CropPlan.field_id == r.field_id,
            CropPlan.crop_code == r.crop_code,
            CropPlan.status.in_(("planned", "active")),
        )
        .order_by(CropPlan.id.desc())
        .limit(1)
    )
    if plan is None:
        season, year = season_of(r.happened_on)
        plan = CropPlan(
            farmer_id=r.farmer_id, field_id=r.field_id, crop_code=r.crop_code, season=season, year=year,
            status="active",
        )  # fmt: skip
        db.add(plan)
        db.flush()
    plan.status = "active"
    if r.kind == "sowing":
        plan.sowing_date = r.happened_on
        season, year = season_of(r.happened_on)
        plan.season, plan.year = season, year
    r.plan_id = plan.id


def locked(db: Session, r: CropRecord) -> bool:
    """Entries of a finished season can't change: a buyer may already have seen them."""
    if r.plan_id is None:
        return False
    plan = db.get(CropPlan, r.plan_id)
    return plan is not None and plan.status == "harvested"
