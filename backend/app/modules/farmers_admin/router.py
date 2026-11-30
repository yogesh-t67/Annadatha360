"""Annadata admins and farmers (docs/api/erp-farmers.md): who uses the app, their farms and history, and the few
things an admin may need to do for a farmer — fix their details, move them to a new phone number, sign them out of
every phone, block them.

Farmers log in with a one-time code to their phone, so there is no password to reset: a farmer who lost their SIM
gets their account moved to the new number. Phone numbers are masked unless the admin may see them, and every look at
a full number and every change is in the audit log.
"""

import secrets
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile
from pydantic import AfterValidator, BaseModel, Field
from sqlalchemy import func, or_, select, update

from app.api.deps import DbSession
from app.core.config import get_settings
from app.core.crypto import decrypt
from app.core.errors import AppError, not_found
from app.core.i18n import resolve
from app.core.security import utcnow
from app.models import (
    ChatMessage,
    ChatThread,
    ConversationDay,
    Crop,
    Diagnosis,
    Farmer,
    FarmerMemory,
    Order,
    RefreshToken,
)
from app.models import Field as FarmField
from app.models.crop_history import CropRecord, FarmerPhoto
from app.modules.audit.service import record
from app.modules.documents.storage import DocumentStorage, get_document_storage
from app.modules.farmers_admin import importer
from app.modules.farmers_admin.models import FarmerImport, VillageContact
from app.modules.iam.deps import Principal, require
from app.modules.iam.permissions import P
from app.modules.iam.service import hash_password
from app.schemas.common import normalize_indian_mobile
from app.schemas.crop_history import CropRecordOut
from app.services import crop_history, password_view
from app.services.auth import NAME_ACCOUNT_PREFIX

router = APIRouter(prefix="/erp/admin/farmers", tags=["erp-admin-farmers"])

# The Super Admin (farmers.contact) sees farmers' full phone and Aadhaar numbers (owner's decision, 2026-11-24);
# Admins see them masked. Aadhaar is stored encrypted and shown only on these admin pages.
Viewer = Annotated[Principal, Depends(require(P.FARMERS_VIEW))]
Contact = Annotated[Principal, Depends(require(P.FARMERS_VIEW, P.FARMERS_CONTACT))]
Editor = Annotated[Principal, Depends(require(P.FARMERS_VIEW, P.FARMERS_EDIT))]

GUEST_PREFIX = "+0"  # placeholder numbers of closed-beta guest accounts (services/auth.create_guest)


def mask(phone: str) -> str:
    """+919876543210 → 98xxxxx210. Guests have no real number."""
    if phone.startswith(GUEST_PREFIX):
        return "Guest (no phone)"
    if phone.startswith(NAME_ACCOUNT_PREFIX):
        return "Test account (name login, no phone)"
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


def phone_of(f: Farmer, full: bool = True) -> str:
    """The number (masked unless `full`); "Guest (no phone)" for guests; "No login: <why>" for farmers imported
    without a phone."""
    if f.phone.startswith(importer.NO_LOGIN_PREFIX):
        return f"No login: {f.phone_note or 'no valid phone'}"
    return f.phone if full and not f.phone.startswith((GUEST_PREFIX, NAME_ACCOUNT_PREFIX)) else mask(f.phone)


def aadhaar_of(f: Farmer, full: bool = True) -> str | None:
    """The Aadhaar number, or only its last 4 digits unless `full`."""
    if not f.aadhaar_enc:
        return None
    try:
        d = decrypt(f.aadhaar_enc)
    except Exception:  # a key change would make old values unreadable: show nothing rather than fail the page
        return None
    return f"{d[:4]} {d[4:8]} {d[8:]}" if full else f"XXXX XXXX {d[8:]}"


def _on_app(db, farmer_ids: list[int]) -> set[int]:
    """Farmers who have logged in to the app at least once (imported farmers haven't, until they do)."""
    if not farmer_ids:
        return set()
    return set(db.scalars(select(RefreshToken.farmer_id).where(RefreshToken.farmer_id.in_(farmer_ids)).distinct()))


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
    imported: int
    not_joined: int  # imported farmers who haven't logged in to the app yet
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
    imported = db.scalar(select(func.count()).where(Farmer.source == "import")) or 0
    not_joined = (
        db.scalar(
            select(func.count()).where(
                Farmer.source == "import", ~Farmer.id.in_(select(RefreshToken.farmer_id).distinct())
            )
        )
        or 0
    )
    by_district = db.execute(
        select(Farmer.district, func.count())
        .where(real, Farmer.district.is_not(None))
        .group_by(Farmer.district)
        .order_by(func.count().desc())
        .limit(15)
    ).all()
    # A farmer's crops: their farms' crops, or the crop on an imported list (no farm added yet).
    crop_pairs = (
        select(FarmField.farmer_id.label("fid"), FarmField.crop_code.label("crop"))
        .where(FarmField.crop_code.is_not(None))
        .union(
            select(Farmer.id.label("fid"), Farmer.primary_crop_code.label("crop")).where(
                Farmer.primary_crop_code.is_not(None)
            )
        )
        .subquery()
    )
    by_crop = db.execute(
        select(crop_pairs.c.crop, func.count(func.distinct(crop_pairs.c.fid)))
        .group_by(crop_pairs.c.crop)
        .order_by(func.count(func.distinct(crop_pairs.c.fid)).desc())
        .limit(30)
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
        imported=imported,
        not_joined=not_joined,
        by_district=[Count(key=d, label=d, count=n) for d, n in by_district],
        by_crop=[Count(key=c, label=names.get(c, c), count=n) for c, n in by_crop],
        by_language=[
            Count(key=lang, label={"te": "Telugu", "en": "English"}.get(lang, lang), count=n) for lang, n in by_lang
        ],
    )


# ---------- district → mandal → village ----------


class PlaceCount(BaseModel):
    name: str
    farmers: int
    on_app: int  # logged in to the app at least once


class VillageCount(PlaceCount):
    coordinator_name: str | None = None
    coordinator_phone: str | None = None


class PlacesOut(BaseModel):
    level: Literal["district", "mandal", "village"]
    district: str | None
    mandal: str | None
    items: list[VillageCount]
    unknown: int  # farmers without a district / mandal / village at this level


@router.get("/places", response_model=PlacesOut)
def places(
    _: Viewer,
    db: DbSession,
    district: Annotated[str | None, Query(max_length=80)] = None,
    mandal: Annotated[str | None, Query(max_length=80)] = None,
):
    """Farmer counts by district; with `district`, by its mandals; with `mandal` too, by its villages."""
    real = ~Farmer.phone.startswith(GUEST_PREFIX)
    joined = Farmer.id.in_(select(RefreshToken.farmer_id).distinct())
    if district and mandal:
        level, col, where = "village", Farmer.village, [Farmer.district == district, Farmer.mandal == mandal]
    elif district:
        level, col, where = "mandal", Farmer.mandal, [Farmer.district == district]
    else:
        level, col, where = "district", Farmer.district, []
    rows = db.execute(
        select(col, func.count(), func.count().filter(joined)).where(real, *where).group_by(col).order_by(col)
    ).all()
    items = [VillageCount(name=n, farmers=c, on_app=j) for n, c, j in rows if n]
    if level == "village":
        contacts = {
            c.village: c
            for c in db.scalars(
                select(VillageContact).where(VillageContact.district == district, VillageContact.mandal == mandal)
            )
        }
        for it in items:
            c = contacts.get(it.name)
            if c:
                it.coordinator_name, it.coordinator_phone = c.name, c.phone
    items.sort(key=lambda i: -i.farmers)
    return PlacesOut(
        level=level, district=district, mandal=mandal, items=items, unknown=sum(c for n, c, _ in rows if not n)
    )


# ---------- import from Excel ----------

# The import file and its preview carry full phone and Aadhaar numbers: Super Admin only (farmers.contact).
Importer = Annotated[Principal, Depends(require(P.FARMERS_VIEW, P.FARMERS_EDIT, P.FARMERS_CONTACT))]
MAX_FILE = 10 * 1024 * 1024


@router.post("/import", response_model=importer.ImportPreview)
def import_farmers(
    who: Importer,
    db: DbSession,
    request: Request,
    file: Annotated[UploadFile, File(description="Excel (.xlsx), ≤ 10 MB")],
    district_code: Annotated[str, Form(description="ERP district code, e.g. ap-kakinada")],
    save: Annotated[bool, Form()] = False,
):
    """Without `save`: a preview of every row (new / update / error / skip, with the reasons); nothing is saved.
    With `save`: the new and update rows are saved (rows with errors are left out)."""
    data = file.file.read(MAX_FILE + 1)
    if len(data) > MAX_FILE:
        raise AppError(413, "file_too_large", "The file is over 10 MB")
    plan = importer.make_plan(db, data, district_code)
    out = importer.preview(plan)
    if save:
        imp = importer.apply(db, plan, file.filename or "farmers.xlsx", who.user.id)
        record(db, "farmer.import", "farmer_import", imp.id, actor_id=who.user.id, request=request,
               file=imp.filename, created=imp.created, updated=imp.updated, skipped=imp.skipped)  # fmt: skip
        db.commit()
        out.import_id = imp.id
    return out


class ImportOut(BaseModel):
    id: int
    filename: str
    district: str
    uploaded_by: str | None
    created_at: datetime
    rows: int
    created: int
    updated: int
    skipped: int


@router.get("/imports", response_model=list[ImportOut])
def imports(_: Viewer, db: DbSession):
    from app.modules.iam.models import ErpUser
    from app.modules.vendors.rules import DISTRICT_CODES

    out = []
    for i in db.scalars(select(FarmerImport).order_by(FarmerImport.id.desc()).limit(50)):
        u = db.get(ErpUser, i.uploaded_by_id) if i.uploaded_by_id else None
        out.append(
            ImportOut(
                id=i.id,
                filename=i.filename,
                district=DISTRICT_CODES.get(i.district_code, (i.district_code,))[0],
                uploaded_by=u.email if u else None,
                created_at=i.created_at,
                rows=i.rows,
                created=i.created,
                updated=i.updated,
                skipped=i.skipped,
            )  # fmt: skip
        )
    return out


# ---------- list ----------


class FarmerRow(BaseModel):
    id: int
    name: str | None
    phone: str  # full number ("Guest (no phone)" for guests)
    aadhaar: str | None  # "1234 5678 9012"
    aadhaar_valid: bool | None
    card_number: str | None
    family_members: int | None
    on_app: bool  # has logged in to the app at least once
    source: str  # app | import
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
    who: Viewer,
    db: DbSession,
    q: Annotated[str | None, Query(max_length=100, description="Name, phone (any part), village or mandal")] = None,
    district: Annotated[str | None, Query(max_length=80)] = None,
    mandal: Annotated[str | None, Query(max_length=80)] = None,
    village: Annotated[str | None, Query(max_length=120)] = None,
    crop: Annotated[str | None, Query(max_length=40)] = None,
    status: Literal["all", "active", "blocked", "guest", "imported", "not_joined", "on_app", "no_login"] = "all",
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
):
    """Newest first."""
    full = who.has(P.FARMERS_CONTACT)  # Super Admin: full phone and Aadhaar; Admin: masked
    query = select(Farmer)
    if q and q.strip():
        term = q.strip()
        like = f"%{term}%"
        digits = "".join(ch for ch in term if ch.isdigit())
        conditions = [
            Farmer.name.ilike(like),
            Farmer.village.ilike(like),
            Farmer.mandal.ilike(like),
            Farmer.card_number.ilike(like),
        ]
        if len(digits) >= 3:
            conditions.append(Farmer.phone.like(f"%{digits}%"))
        query = query.where(or_(*conditions))
    if district:
        query = query.where(Farmer.district == district)
    if mandal:
        query = query.where(Farmer.mandal == mandal)
    if village:
        query = query.where(Farmer.village == village)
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
    elif status == "imported":
        query = query.where(Farmer.source == "import")
    elif status == "no_login":
        query = query.where(Farmer.phone.startswith(importer.NO_LOGIN_PREFIX))
    elif status in ("not_joined", "on_app"):
        joined = Farmer.id.in_(select(RefreshToken.farmer_id).distinct())
        query = query.where(joined if status == "on_app" else ~joined)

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
    for f in farmers:
        if f.primary_crop_code and f.id not in crops_by_farmer:
            crops_by_farmer[f.id] = [f.primary_crop_code]
    names = _crop_names(db, [c for codes in crops_by_farmer.values() for c in codes])
    seen = _last_seen(db, ids)
    joined = _on_app(db, ids)
    return FarmerPage(
        total=total,
        items=[
            FarmerRow(
                id=f.id,
                name=f.name,
                phone=phone_of(f, full),
                aadhaar=aadhaar_of(f, full),
                aadhaar_valid=f.aadhaar_valid,
                card_number=f.card_number,
                family_members=f.family_members,
                on_app=f.id in joined,
                source=f.source,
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
    phone: str  # full number
    aadhaar: str | None
    aadhaar_valid: bool | None
    card_number: str | None
    family_members: int | None
    problems: str | None
    pesticide_company: str | None
    source: str  # app | import
    imported_from: str | None  # file name and date
    on_app: bool
    coordinator_name: str | None
    coordinator_phone: str | None
    primary_crop_code: str | None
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


def _detail(db, f: Farmer, full: bool) -> FarmerDetail:
    """`full`: the viewer may see full phone and Aadhaar numbers (Super Admin)."""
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
    imp = db.get(FarmerImport, f.import_id) if f.import_id else None
    contact = (
        db.scalar(
            select(VillageContact).where(
                VillageContact.district == f.district,
                VillageContact.mandal == f.mandal,
                VillageContact.village == f.village,
            )  # fmt: skip
        )
        if f.district and f.mandal and f.village
        else None
    )
    return FarmerDetail(
        id=f.id,
        name=f.name,
        phone=phone_of(f, full),
        aadhaar=aadhaar_of(f, full),
        aadhaar_valid=f.aadhaar_valid,
        card_number=f.card_number,
        family_members=f.family_members,
        problems=f.problems,
        pesticide_company=f.pesticide_company,
        source=f.source,
        imported_from=f"{imp.filename}, {imp.created_at:%d %b %Y}" if imp else None,
        on_app=bool(_on_app(db, [f.id])),
        coordinator_name=contact.name if contact else None,
        coordinator_phone=contact.phone if contact else None,
        primary_crop_code=f.primary_crop_code,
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
def get_farmer(farmer_id: int, who: Viewer, db: DbSession):
    return _detail(db, _owned(db, farmer_id), who.has(P.FARMERS_CONTACT))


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
    card_number: str | None = Field(default=None, max_length=40)
    family_members: int | None = Field(default=None, ge=1, le=30)
    problems: str | None = Field(default=None, max_length=2000)
    pesticide_company: str | None = Field(default=None, max_length=160)
    aadhaar: str | None = Field(default=None, max_length=20)  # 12 digits; "" removes it
    primary_crop_code: str | None = Field(default=None, max_length=40)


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
        ("problems", "problems"),
        ("pesticide_company", "pesticide_company"),
    ):
        if key in changes:
            value = (changes[key] or "").strip() or None
            if getattr(f, column) != value:
                setattr(f, column, value)
                changed.append(key)
    if "card_number" in changes:
        card = (changes["card_number"] or "").strip() or None
        if card != f.card_number:
            if card and db.scalar(select(Farmer.id).where(Farmer.card_number == card, Farmer.id != f.id)):
                raise AppError(409, "card_taken", "Another farmer has this card number")
            f.card_number = card
            changed.append("card_number")
    if "family_members" in changes and changes["family_members"] != f.family_members:
        f.family_members = changes["family_members"]
        changed.append("family_members")
    if "primary_crop_code" in changes and changes["primary_crop_code"] != f.primary_crop_code:
        code = changes["primary_crop_code"] or None
        if code and db.get(Crop, code) is None:
            raise AppError(422, "unknown_crop", "Unknown crop")
        f.primary_crop_code = code
        changed.append("crop")
    if "aadhaar" in changes:
        digits = "".join(ch for ch in (changes["aadhaar"] or "") if ch.isdigit())
        if digits and len(digits) != 12:
            raise AppError(422, "invalid_aadhaar", "An Aadhaar number has 12 digits")
        from app.core.crypto import encrypt

        f.aadhaar_enc = encrypt(digits) if digits else None
        f.aadhaar_hash = importer.aadhaar_hash(digits) if digits else None
        f.aadhaar_valid = importer.aadhaar_valid(digits) if digits else None
        changed.append("aadhaar")
    if changes.get("language") and changes["language"] != f.preferred_language:
        f.preferred_language = changes["language"]
        changed.append("language")
    detail: dict = {}
    if changes.get("phone") and changes["phone"] != f.phone:
        if db.scalar(select(Farmer.id).where(Farmer.phone == changes["phone"], Farmer.id != f.id)):
            raise AppError(409, "phone_taken", "Another farmer already uses this number")
        detail = {"old_phone": phone_of(f) if f.phone.startswith(importer.NO_LOGIN_PREFIX) else mask(f.phone),
                  "new_phone": mask(changes["phone"])}  # fmt: skip
        f.phone = changes["phone"]
        f.phone_note = None  # imported without a login: the real number is the login now
        _sign_out(db, f)  # the old phone must not stay logged in
        changed.append("phone")
    if changed:
        record(db, "farmer.edit", "farmer", f.id, actor_id=who.user.id, request=request, fields=changed, **detail)
    db.commit()
    db.refresh(f)
    return _detail(db, f, who.has(P.FARMERS_CONTACT))


@router.post("/{farmer_id}/sign-out", response_model=FarmerDetail)
def sign_out_everywhere(farmer_id: int, who: Editor, db: DbSession, request: Request):
    """Lost or stolen phone: every phone logged into this account is logged out at once."""
    f = _owned(db, farmer_id)
    n = _sign_out(db, f)
    record(db, "farmer.sign_out", "farmer", f.id, actor_id=who.user.id, request=request, sessions=n)
    db.commit()
    return _detail(db, f, who.has(P.FARMERS_CONTACT))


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
    return _detail(db, f, who.has(P.FARMERS_CONTACT))


@router.post("/{farmer_id}/unblock", response_model=FarmerDetail)
def unblock(farmer_id: int, who: Editor, db: DbSession, request: Request):
    f = _owned(db, farmer_id)
    if f.blocked_at is not None:
        f.blocked_at = None
        f.blocked_reason = None
        record(db, "farmer.unblock", "farmer", f.id, actor_id=who.user.id, request=request)
        db.commit()
    return _detail(db, f, who.has(P.FARMERS_CONTACT))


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


# ---------- Passwords (Super Admin) ----------

PasswordAdmin = Annotated[Principal, Depends(require(P.FARMERS_VIEW, P.PASSWORDS_MANAGE))]


class FarmerPasswordIn(BaseModel):
    """Empty: the server makes one up (e.g. "kisan4821"). Farmers log in with it while DEMO_PASSWORD_LOGIN is on."""

    password: str | None = Field(default=None, min_length=4, max_length=128)


class FarmerPasswordOut(BaseModel):
    password: str | None
    readable: bool
    note: str | None = None


@router.post("/{farmer_id}/password", response_model=FarmerPasswordOut)
def set_farmer_password(farmer_id: int, body: FarmerPasswordIn, who: PasswordAdmin, db: DbSession, request: Request):
    """Sets the farmer's (demo) password and signs them out of every phone. Shown once in this answer."""
    f = _owned(db, farmer_id)
    password = body.password or f"kisan{secrets.randbelow(9000) + 1000}"
    f.password_hash = hash_password(password)
    password_view.remember(f, password)
    _sign_out(db, f)
    record(db, "farmer.password_set", "farmer", f.id, actor_id=who.user.id, request=request)
    db.commit()
    return FarmerPasswordOut(password=password, readable=True)


@router.get("/{farmer_id}/password", response_model=FarmerPasswordOut)
def view_farmer_password(farmer_id: int, who: PasswordAdmin, db: DbSession, request: Request):
    """DEVELOPMENT ONLY (DEV_SHOW_PASSWORDS): the farmer's demo password. Every look is in the audit log."""
    f = _owned(db, farmer_id)
    if not get_settings().dev_show_passwords:
        return FarmerPasswordOut(
            password=None, readable=False, note="Passwords can't be read (DEV_SHOW_PASSWORDS is off)"
        )
    password = password_view.reveal(f)
    if password is None and f.source == "import" and not f.password_hash:
        password = get_settings().demo_default_password  # imported farmers use the shared demo default
    record(db, "farmer.password_view", "farmer", f.id, actor_id=who.user.id, request=request, found=bool(password))
    db.commit()
    return FarmerPasswordOut(
        password=password,
        readable=True,
        note=None if password else "No password kept for this farmer: set one to see it",
    )


# ---------- What the farmer asked, and their crop check photos (Super Admin, Admins) ----------


class DaySummaryOut(BaseModel):
    day: date
    summary: str
    questions: int


class RecentMessageOut(BaseModel):
    role: str  # user | assistant
    content: str
    created_at: datetime


class DiagnosisPhotoOut(BaseModel):
    diagnosis_id: int
    taken_at: datetime
    crop: str | None
    issue: str | None
    health_status: str | None
    thumb_path: str  # through the ERP's API proxy: /api/erp/admin/farmers/{id}/photos/{photo}?size=thumb
    full_path: str
    kb: int


class ConversationOut(BaseModel):
    memory: str
    memory_updated_at: datetime | None
    days: list[DaySummaryOut]
    recent: list[RecentMessageOut]  # the full text still kept (CHAT_RAW_RETENTION_DAYS), newest first
    diagnosis_photos: list[DiagnosisPhotoOut]


@router.get("/{farmer_id}/conversation", response_model=ConversationOut)
def farmer_conversation(farmer_id: int, _: Viewer, db: DbSession, request: Request):
    """The assistant's memory of this farmer, one line per day they asked something, the recent full questions and
    answers, and every Crop Diagnosis photo (compressed). Not shown to the farmer; buyers only see the photos of a
    crop the farmer sells (Crop Passport). Every look is in the audit log."""
    f = _owned(db, farmer_id)
    memory = db.get(FarmerMemory, f.id)
    days = db.scalars(
        select(ConversationDay).where(ConversationDay.farmer_id == f.id).order_by(ConversationDay.day.desc()).limit(120)
    ).all()
    recent = db.scalars(
        select(ChatMessage)
        .join(ChatThread, ChatThread.id == ChatMessage.thread_id)
        .where(ChatThread.farmer_id == f.id)
        .order_by(ChatMessage.id.desc())
        .limit(60)
    ).all()
    rows = db.execute(
        select(FarmerPhoto, Diagnosis)
        .join(Diagnosis, Diagnosis.id == FarmerPhoto.diagnosis_id)
        .where(FarmerPhoto.farmer_id == f.id)
        .order_by(FarmerPhoto.id.desc())
        .limit(100)
    ).all()
    names = _crop_names(db, {d.crop_code for _, d in rows if d.crop_code})
    base = f"/api/erp/admin/farmers/{f.id}/photos"
    photos = [
        DiagnosisPhotoOut(
            diagnosis_id=d.id,
            taken_at=p.created_at,
            crop=names.get(d.crop_code) if d.crop_code else None,
            issue=((d.result or {}).get("issue") or {}).get("name"),
            health_status=(d.result or {}).get("health_status"),
            thumb_path=f"{base}/{p.id}?size=thumb",
            full_path=f"{base}/{p.id}?size=full",
            kb=round(p.bytes / 1024),
        )
        for p, d in rows
    ]
    return ConversationOut(
        memory=memory.summary if memory else "",
        memory_updated_at=memory.updated_at if memory else None,
        days=[DaySummaryOut(day=d.day, summary=d.summary, questions=d.questions) for d in days],
        recent=[RecentMessageOut(role=m.role, content=m.content, created_at=m.created_at) for m in recent],
        diagnosis_photos=photos,
    )
