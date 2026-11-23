"""Annadata admins and farmers (docs/api/erp-farmers.md): who uses the app, their farms and history, and the few
things an admin may need to do for a farmer — fix their details, move them to a new phone number, sign them out of
every phone, block them.

Farmers log in with a one-time code to their phone, so there is no password to reset: a farmer who lost their SIM
gets their account moved to the new number. Phone numbers are masked unless the admin may see them, and every look at
a full number and every change is in the audit log.
"""

from datetime import datetime, timedelta
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import AfterValidator, BaseModel, Field
from sqlalchemy import func, or_, select, update

from app.api.deps import DbSession
from app.core.errors import AppError, not_found
from app.core.i18n import resolve
from app.core.security import utcnow
from app.models import ChatThread, Crop, Diagnosis, Farmer, Order, RefreshToken
from app.models import Field as FarmField
from app.models.crop_history import CropRecord, FarmerPhoto
from app.modules.audit.service import record
from app.modules.documents.storage import DocumentStorage, get_document_storage
from app.modules.iam.deps import Principal, require
from app.modules.iam.permissions import P
from app.schemas.common import normalize_indian_mobile
from app.schemas.crop_history import CropRecordOut
from app.services import crop_history

router = APIRouter(prefix="/erp/admin/farmers", tags=["erp-admin-farmers"])

Viewer = Annotated[Principal, Depends(require(P.FARMERS_VIEW))]
Contact = Annotated[Principal, Depends(require(P.FARMERS_VIEW, P.FARMERS_CONTACT))]
Editor = Annotated[Principal, Depends(require(P.FARMERS_VIEW, P.FARMERS_EDIT))]

GUEST_PREFIX = "+0"  # placeholder numbers of closed-beta guest accounts (services/auth.create_guest)


def mask(phone: str) -> str:
    """+919876543210 → 98xxxxx210. Guests have no real number."""
    if phone.startswith(GUEST_PREFIX):
        return "Guest (no phone)"
    digits = phone[-10:]
    return f"{digits[:2]}xxxxx{digits[-3:]}"


def _crop_names(db, codes) -> dict[str, str]:
    codes = {c for c in codes if c}
    if not codes:
        return {}
    return {c.code: resolve(c.name, "en") for c in db.scalars(select(Crop).where(Crop.code.in_(codes)))}


def _last_seen(db, farmer_ids: list[int]) -> dict[int, datetime]:
    """The app renews its login token whenever it's used, so the newest token is when the farmer was last active."""
    if not farmer_ids:
        return {}
    rows = db.execute(
        select(RefreshToken.farmer_id, func.max(RefreshToken.created_at))
        .where(RefreshToken.farmer_id.in_(farmer_ids))
        .group_by(RefreshToken.farmer_id)
    )
    return dict(rows.all())


def _owned(db, farmer_id: int) -> Farmer:
    f = db.get(Farmer, farmer_id)
    if f is None:
        raise not_found("farmer")
    return f


# ---------- overview ----------


class Count(BaseModel):
    key: str
    label: str
    count: int


class FarmerStats(BaseModel):
    total: int
    new_7d: int
    active_30d: int
    blocked: int
    guests: int
    by_district: list[Count]
    by_crop: list[Count]
    by_language: list[Count]


@router.get("/stats", response_model=FarmerStats)
def stats(_: Viewer, db: DbSession):
    now = utcnow()
    real = ~Farmer.phone.startswith(GUEST_PREFIX)
    total = db.scalar(select(func.count()).select_from(Farmer).where(real)) or 0
    new_7d = db.scalar(select(func.count()).where(real, Farmer.created_at >= now - timedelta(days=7))) or 0
    active = db.scalar(
        select(func.count(func.distinct(RefreshToken.farmer_id))).where(
            RefreshToken.created_at >= now - timedelta(days=30)
        )
    )
    blocked = db.scalar(select(func.count()).where(Farmer.blocked_at.is_not(None))) or 0
    guests = db.scalar(select(func.count()).where(Farmer.phone.startswith(GUEST_PREFIX))) or 0
    by_district = db.execute(
        select(Farmer.district, func.count())
        .where(real, Farmer.district.is_not(None))
        .group_by(Farmer.district)
        .order_by(func.count().desc())
        .limit(15)
    ).all()
    by_crop = db.execute(
        select(FarmField.crop_code, func.count(func.distinct(FarmField.farmer_id)))
        .where(FarmField.crop_code.is_not(None))
        .group_by(FarmField.crop_code)
        .order_by(func.count(func.distinct(FarmField.farmer_id)).desc())
        .limit(15)
    ).all()
    names = _crop_names(db, [c for c, _ in by_crop])
    by_lang = db.execute(
        select(Farmer.preferred_language, func.count()).where(real).group_by(Farmer.preferred_language)
    ).all()
    return FarmerStats(
        total=total,
        new_7d=new_7d,
        active_30d=active or 0,
        blocked=blocked,
        guests=guests,
        by_district=[Count(key=d, label=d, count=n) for d, n in by_district],
        by_crop=[Count(key=c, label=names.get(c, c), count=n) for c, n in by_crop],
        by_language=[
            Count(key=lang, label={"te": "Telugu", "en": "English"}.get(lang, lang), count=n) for lang, n in by_lang
        ],
    )


# ---------- list ----------


class FarmerRow(BaseModel):
    id: int
    name: str | None
    phone: str  # masked
    state: str | None
    district: str | None
    mandal: str | None
    village: str | None
    crops: list[str]
    language: str
    joined: datetime
    last_seen: datetime | None
    blocked: bool
    guest: bool


class FarmerPage(BaseModel):
    total: int
    items: list[FarmerRow]


@router.get("", response_model=FarmerPage)
def list_farmers(
    _: Viewer,
    db: DbSession,
    q: Annotated[str | None, Query(max_length=100, description="Name, phone (any part), village or mandal")] = None,
    district: Annotated[str | None, Query(max_length=80)] = None,
    crop: Annotated[str | None, Query(max_length=40)] = None,
    status: Literal["all", "active", "blocked", "guest"] = "all",
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
):
    """Newest first."""
    query = select(Farmer)
    if q and q.strip():
        term = q.strip()
        like = f"%{term}%"
        digits = "".join(ch for ch in term if ch.isdigit())
        conditions = [Farmer.name.ilike(like), Farmer.village.ilike(like), Farmer.mandal.ilike(like)]
        if len(digits) >= 3:
            conditions.append(Farmer.phone.like(f"%{digits}%"))
        query = query.where(or_(*conditions))
    if district:
        query = query.where(Farmer.district == district)
    if crop:
        query = query.where(
            or_(
                Farmer.primary_crop_code == crop,
                Farmer.id.in_(select(FarmField.farmer_id).where(FarmField.crop_code == crop)),
            )
        )
    if status == "blocked":
        query = query.where(Farmer.blocked_at.is_not(None))
    elif status == "guest":
        query = query.where(Farmer.phone.startswith(GUEST_PREFIX))
    elif status == "active":
        query = query.where(Farmer.blocked_at.is_(None), ~Farmer.phone.startswith(GUEST_PREFIX))

    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    farmers = list(db.scalars(query.order_by(Farmer.created_at.desc(), Farmer.id.desc()).offset(offset).limit(limit)))
    ids = [f.id for f in farmers]
    crops_by_farmer: dict[int, list[str]] = {}
    for farmer_id, code in db.execute(
        select(FarmField.farmer_id, FarmField.crop_code).where(
            FarmField.farmer_id.in_(ids), FarmField.crop_code.is_not(None)
        )
    ):
        crops_by_farmer.setdefault(farmer_id, []).append(code)
    names = _crop_names(db, [c for codes in crops_by_farmer.values() for c in codes])
    seen = _last_seen(db, ids)
    return FarmerPage(
        total=total,
        items=[
            FarmerRow(
                id=f.id,
                name=f.name,
                phone=mask(f.phone),
                state=f.state,
                district=f.district,
                mandal=f.mandal,
                village=f.village,
                crops=sorted({names.get(c, c) for c in crops_by_farmer.get(f.id, [])}),
                language=f.preferred_language,
                joined=f.created_at,
                last_seen=seen.get(f.id),
                blocked=f.blocked_at is not None,
                guest=f.phone.startswith(GUEST_PREFIX),
            )
            for f in farmers
        ],
    )


# ---------- one farmer ----------


class FarmOut(BaseModel):
    id: int
    name: str
    crop: str | None
    acres: Decimal
    stage: str | None


class DiagnosisRow(BaseModel):
    id: int
    problem: str
    health: str
    crop: str | None
    at: datetime


class OrderRow(BaseModel):
    id: int
    status: str
    total_rupees: float
    items: int
    at: datetime


class FarmerDetail(BaseModel):
    id: int
    name: str | None
    phone: str  # masked
    guest: bool
    language: str
    state: str | None
    district: str | None
    mandal: str | None
    village: str | None
    primary_crop: str | None
    joined: datetime
    last_seen: datetime | None
    signed_in_phones: int  # logins still valid
    blocked: bool
    blocked_at: datetime | None
    blocked_reason: str | None
    farms: list[FarmOut]
    counts: dict[str, int]
    crop_history: list[CropRecordOut]
    diagnoses: list[DiagnosisRow]
    orders: list[OrderRow]


def _detail(db, f: Farmer) -> FarmerDetail:
    now = utcnow()
    farms = list(db.scalars(select(FarmField).where(FarmField.farmer_id == f.id).order_by(FarmField.id)))
    names = _crop_names(db, [x.crop_code for x in farms] + [f.primary_crop_code])

    def count(model) -> int:
        return db.scalar(select(func.count()).select_from(model).where(model.farmer_id == f.id)) or 0

    records = db.scalars(
        select(CropRecord)
        .where(CropRecord.farmer_id == f.id)
        .order_by(CropRecord.happened_on.desc(), CropRecord.id.desc())
        .limit(30)
    )
    diagnoses = db.scalars(
        select(Diagnosis).where(Diagnosis.farmer_id == f.id).order_by(Diagnosis.created_at.desc()).limit(10)
    )
    orders = db.scalars(select(Order).where(Order.farmer_id == f.id).order_by(Order.created_at.desc()).limit(10))
    live_tokens = db.scalar(
        select(func.count()).where(
            RefreshToken.farmer_id == f.id, RefreshToken.revoked_at.is_(None), RefreshToken.expires_at > now
        )
    )
    return FarmerDetail(
        id=f.id,
        name=f.name,
        phone=mask(f.phone),
        guest=f.phone.startswith(GUEST_PREFIX),
        language=f.preferred_language,
        state=f.state,
        district=f.district,
        mandal=f.mandal,
        village=f.village,
        primary_crop=names.get(f.primary_crop_code) if f.primary_crop_code else None,
        joined=f.created_at,
        last_seen=_last_seen(db, [f.id]).get(f.id),
        signed_in_phones=live_tokens or 0,
        blocked=f.blocked_at is not None,
        blocked_at=f.blocked_at,
        blocked_reason=f.blocked_reason,
        farms=[
            FarmOut(
                id=x.id,
                name=x.name,
                crop=names.get(x.crop_code) if x.crop_code else None,
                acres=x.acreage,
                stage=x.growth_stage,
            )
            for x in farms
        ],
        counts={
            "farms": len(farms),
            "crop_history": count(CropRecord),
            "diagnoses": count(Diagnosis),
            "orders": count(Order),
            "chats": count(ChatThread),
        },
        crop_history=[crop_history.record_out(db, r, "en") for r in records],
        diagnoses=[
            DiagnosisRow(
                id=d.id,
                problem=(d.result or {}).get("issue", {}).get("name") or "—",
                health=(d.result or {}).get("health_status", "uncertain"),
                crop=names.get(d.crop_code) if d.crop_code in names else d.crop_code,
                at=d.created_at,
            )
            for d in diagnoses
        ],
        orders=[
            OrderRow(id=o.id, status=o.status, total_rupees=o.total_paise / 100, items=len(o.items), at=o.created_at)
            for o in orders
        ],
    )


@router.get("/{farmer_id}", response_model=FarmerDetail)
def get_farmer(farmer_id: int, _: Viewer, db: DbSession):
    return _detail(db, _owned(db, farmer_id))


class PhoneOut(BaseModel):
    phone: str


@router.post("/{farmer_id}/phone", response_model=PhoneOut)
def show_phone(farmer_id: int, who: Contact, db: DbSession, request: Request):
    """The full number, to call the farmer. Every look is logged."""
    f = _owned(db, farmer_id)
    if f.phone.startswith(GUEST_PREFIX):
        raise AppError(404, "no_phone", "Guest accounts have no phone number")
    record(db, "farmer.phone_view", "farmer", f.id, actor_id=who.user.id, request=request)
    db.commit()
    return PhoneOut(phone=f.phone)


def _optional_phone(value: str | None) -> str | None:
    return normalize_indian_mobile(value) if value else None


class FarmerEdit(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    language: Literal["te", "en"] | None = None
    state: Literal["AP", "TG"] | None = None
    district: str | None = Field(default=None, max_length=80)
    mandal: str | None = Field(default=None, max_length=80)
    village: str | None = Field(default=None, max_length=120)
    # Moving the account to a new number (lost SIM): the farmer logs in again with a code sent to the new one.
    phone: Annotated[str | None, AfterValidator(_optional_phone)] = None


def _sign_out(db, f: Farmer) -> int:
    now = utcnow()
    f.sessions_revoked_at = now
    result = db.execute(
        update(RefreshToken)
        .where(RefreshToken.farmer_id == f.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    return result.rowcount or 0


@router.patch("/{farmer_id}", response_model=FarmerDetail)
def edit_farmer(farmer_id: int, body: FarmerEdit, who: Editor, db: DbSession, request: Request):
    f = _owned(db, farmer_id)
    changes = body.model_dump(exclude_unset=True)
    changed: list[str] = []
    for key, column in (
        ("name", "name"),
        ("state", "state"),
        ("district", "district"),
        ("mandal", "mandal"),
        ("village", "village"),
    ):
        if key in changes:
            value = (changes[key] or "").strip() or None
            if getattr(f, column) != value:
                setattr(f, column, value)
                changed.append(key)
    if changes.get("language") and changes["language"] != f.preferred_language:
        f.preferred_language = changes["language"]
        changed.append("language")
    detail: dict = {}
    if changes.get("phone") and changes["phone"] != f.phone:
        if db.scalar(select(Farmer.id).where(Farmer.phone == changes["phone"], Farmer.id != f.id)):
            raise AppError(409, "phone_taken", "Another farmer already uses this number")
        detail = {"old_phone": mask(f.phone), "new_phone": mask(changes["phone"])}
        f.phone = changes["phone"]
        _sign_out(db, f)  # the old phone must not stay logged in
        changed.append("phone")
    if changed:
        record(db, "farmer.edit", "farmer", f.id, actor_id=who.user.id, request=request, fields=changed, **detail)
    db.commit()
    db.refresh(f)
    return _detail(db, f)


@router.post("/{farmer_id}/sign-out", response_model=FarmerDetail)
def sign_out_everywhere(farmer_id: int, who: Editor, db: DbSession, request: Request):
    """Lost or stolen phone: every phone logged into this account is logged out at once."""
    f = _owned(db, farmer_id)
    n = _sign_out(db, f)
    record(db, "farmer.sign_out", "farmer", f.id, actor_id=who.user.id, request=request, sessions=n)
    db.commit()
    return _detail(db, f)


class BlockIn(BaseModel):
    reason: str = Field(min_length=3, max_length=300)


@router.post("/{farmer_id}/block", response_model=FarmerDetail)
def block(farmer_id: int, body: BlockIn, who: Editor, db: DbSession, request: Request):
    f = _owned(db, farmer_id)
    if f.blocked_at is None:
        f.blocked_at = utcnow()
        f.blocked_reason = body.reason.strip()
        _sign_out(db, f)
        record(db, "farmer.block", "farmer", f.id, actor_id=who.user.id, request=request, reason=f.blocked_reason)
        db.commit()
    return _detail(db, f)


@router.post("/{farmer_id}/unblock", response_model=FarmerDetail)
def unblock(farmer_id: int, who: Editor, db: DbSession, request: Request):
    f = _owned(db, farmer_id)
    if f.blocked_at is not None:
        f.blocked_at = None
        f.blocked_reason = None
        record(db, "farmer.unblock", "farmer", f.id, actor_id=who.user.id, request=request)
        db.commit()
    return _detail(db, f)


@router.get("/{farmer_id}/photos/{photo_id}", response_class=Response)
def farmer_photo(
    farmer_id: int,
    photo_id: int,
    _: Viewer,
    db: DbSession,
    storage: Annotated[DocumentStorage, Depends(get_document_storage)],
    size: Literal["full", "thumb"] = "thumb",
):
    """A crop-history photo, for the admin pages (the web app passes it through with the admin's login)."""
    p = db.get(FarmerPhoto, photo_id)
    if p is None or p.farmer_id != farmer_id:
        raise not_found("photo")
    data = storage.get(p.thumb_key if size == "thumb" else p.storage_key)
    return Response(data, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=3600"})
