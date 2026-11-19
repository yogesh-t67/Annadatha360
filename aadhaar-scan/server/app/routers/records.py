"""Saved cards.

Staff save the cards they scan and can open only those (with every detail, the full number included). An admin, or
anyone given "See everyone's scans", can open every card. Every open, change and delete is in the activity log.
"""

from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app import access, crypto
from app.access import P
from app.config import get_settings
from app.db import DbSession
from app.deps import Current, Me, audit, require, require_any, require_switch
from app.errors import AppError, forbidden, not_found
from app.models import Record, User
from app.reader import aadhaar_front
from app.routers.scan import photo_bytes, read_receipt

router = APIRouter(prefix="/api/records", tags=["records"])

GENDERS = ("Male", "Female", "Transgender")
PAGE = 30


# --- Checks shared by new records and corrections -----------------------------------------------------------------


def clean_number(v: str) -> str:
    digits = "".join(ch for ch in v if ch.isdigit())
    if len(digits) != 12:
        raise ValueError("12 digits")
    return digits


def clean_gender(v: str | None) -> str | None:
    if v is not None and v not in GENDERS:
        raise ValueError("Male, Female or Transgender")
    return v


def clean_dob(v: str | None) -> str | None:
    if v is None or v == "":
        return None
    for fmt in ("%d-%m-%Y", "%Y"):
        try:
            datetime.strptime(v, fmt)
            return v
        except ValueError:
            continue
    raise ValueError("DD-MM-YYYY or YYYY")


# --- Shapes -------------------------------------------------------------------------------------------------------


class RecordIn(BaseModel):
    number: str = Field(description="The full 12-digit Aadhaar number")
    name: str = Field(min_length=1, max_length=160)
    care_of: str | None = Field(default=None, max_length=200)  # father / husband / guardian, as printed
    dob: str | None = Field(default=None, max_length=10)  # DD-MM-YYYY, or YYYY when only the year is printed
    gender: str | None = None
    address: str | None = Field(default=None, max_length=600)
    district: str | None = Field(default=None, max_length=80)
    state: str | None = Field(default=None, max_length=80)
    pincode: str | None = Field(default=None, pattern=r"^\d{6}$")
    mobile: str | None = Field(default=None, pattern=r"^[6-9]\d{9}$")
    notes: str | None = Field(default=None, max_length=1000)
    # Where each detail came from: qr | front | back | typed
    sources: dict[str, str] = Field(default_factory=dict)
    qr_receipt: str | None = None  # from the back scan
    photo: str | None = None  # the holder's photo from the QR (data: URL), checked against the receipt
    front_image: str | None = None  # the straightened front from the scan (data: URL)
    back_image: str | None = None
    consent: bool = Field(description="The card holder agreed to their details being saved")
    allow_repeat: bool = False  # save even though this number was saved before

    _number = field_validator("number")(lambda v: clean_number(v))
    _gender = field_validator("gender")(lambda v: clean_gender(v))
    _dob = field_validator("dob")(lambda v: clean_dob(v))

    @field_validator("sources")
    @classmethod
    def _sources(cls, v: dict[str, str]) -> dict[str, str]:
        return {k[:30]: s for k, s in list(v.items())[:20] if s in ("qr", "front", "back", "typed")}


class RecordEdit(BaseModel):
    """Corrections: only what is sent changes."""

    number: str | None = None
    name: str | None = Field(default=None, min_length=1, max_length=160)
    care_of: str | None = Field(default=None, max_length=200)
    dob: str | None = Field(default=None, max_length=10)
    gender: str | None = None
    address: str | None = Field(default=None, max_length=600)
    district: str | None = Field(default=None, max_length=80)
    state: str | None = Field(default=None, max_length=80)
    pincode: str | None = Field(default=None, pattern=r"^\d{6}$")
    mobile: str | None = Field(default=None, pattern=r"^[6-9]\d{9}$")
    notes: str | None = Field(default=None, max_length=1000)

    _number = field_validator("number")(lambda v: None if v is None else clean_number(v))
    _gender = field_validator("gender")(lambda v: clean_gender(v))
    _dob = field_validator("dob")(lambda v: clean_dob(v))


class Person(BaseModel):
    id: str
    name: str


class RecordSummary(BaseModel):
    id: str
    name: str
    masked_number: str
    gender: str | None
    district: str | None
    state: str | None
    qr_check: str
    qr_mismatch: bool
    scanned_by: Person | None
    created_at: datetime


class RecordOut(RecordSummary):
    number: str  # the full number, "1234 5678 9012"
    care_of: str | None
    dob: str | None
    address: str | None
    pincode: str | None
    mobile: str | None
    notes: str | None
    sources: dict[str, str]
    qr_signed_by: str | None
    photo: str | None
    front_image: str | None
    back_image: str | None
    consent_at: datetime
    updated_at: datetime
    can_edit: bool
    can_delete: bool


class RecordPage(BaseModel):
    items: list[RecordSummary]
    total: int
    page: int
    pages: int


class Repeat(BaseModel):
    """Saved before: told without any details of the earlier card (it may be someone else's scan)."""

    scanned_at: datetime
    by_you: bool


# --- Helpers ------------------------------------------------------------------------------------------------------


def _people(db: Session, records: list[Record]) -> dict[int, Person]:
    ids = {r.scanned_by_id for r in records if r.scanned_by_id}
    if not ids:
        return {}
    return {u.id: Person(id=u.public_id, name=u.name) for u in db.scalars(select(User).where(User.id.in_(ids)))}


def summary(r: Record, people: dict[int, Person]) -> RecordSummary:
    return RecordSummary(
        id=r.public_id,
        name=r.name,
        masked_number=f"XXXX XXXX {r.last4}",
        gender=r.gender,
        district=r.district,
        state=r.state,
        qr_check=r.qr_check,
        qr_mismatch=r.qr_mismatch,
        scanned_by=people.get(r.scanned_by_id) if r.scanned_by_id else None,
        created_at=r.created_at,
    )


def _data_url(blob: bytes | None) -> str | None:
    if not blob:
        return None
    import base64

    raw = crypto.open_(blob)
    kind = "image/png" if raw.startswith(b"\x89PNG") else "image/jpeg"
    return f"data:{kind};base64," + base64.b64encode(raw).decode()


def detail(db: Session, r: Record, me: Current) -> RecordOut:
    d = crypto.open_json(r.details_enc)
    own = r.scanned_by_id == me.user.id
    return RecordOut(
        **summary(r, _people(db, [r])).model_dump(),
        number=aadhaar_front.fmt(d["number"]),
        care_of=d.get("care_of"),
        dob=d.get("dob"),
        address=d.get("address"),
        pincode=d.get("pincode"),
        mobile=d.get("mobile"),
        notes=d.get("notes"),
        sources=d.get("sources") or {},
        qr_signed_by=r.qr_signed_by,
        photo=_data_url(r.photo_enc),
        front_image=_data_url(r.front_enc),
        back_image=_data_url(r.back_enc),
        consent_at=r.consent_at,
        updated_at=r.updated_at,
        can_edit=me.can(P.RECORDS_EDIT) or (own and me.can(P.RECORDS_EDIT_OWN)),
        can_delete=me.can(P.RECORDS_DELETE),
    )


def find_record(db: Session, public_id: str) -> Record:
    r = db.scalar(select(Record).where(Record.public_id == public_id))
    if r is None:
        raise not_found("record")
    return r


def can_view(db: Session, me: Current, r: Record) -> bool:
    if me.can(P.RECORDS_VIEW_ALL):
        return True
    own = r.scanned_by_id == me.user.id and me.can(P.RECORDS_VIEW_OWN)
    return own and (me.is_admin or access.switch_on(db, "staff_history"))


def search_filter(q: str):
    """12 digits: the exact number (by its fingerprint). 4 digits: the last 4. Otherwise: part of the name."""
    digits = "".join(ch for ch in q if ch.isdigit())
    if len(digits) == 12 and len(q.replace(" ", "")) == 12:
        return Record.number_fingerprint == crypto.fingerprint(digits)
    if len(digits) == 4 and q.strip().isdigit():
        return Record.last4 == digits
    like = f"%{q.strip()}%"
    return or_(Record.name.ilike(like), Record.district.ilike(like))


def paged(db: Session, stmt, page: int, me: Current) -> RecordPage:
    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    rows = list(
        db.scalars(stmt.order_by(Record.created_at.desc(), Record.id.desc()).limit(PAGE).offset((page - 1) * PAGE))
    )
    people = _people(db, rows)
    return RecordPage(items=[summary(r, people) for r in rows], total=total, page=page, pages=max(1, -(-total // PAGE)))


# --- Routes -------------------------------------------------------------------------------------------------------


@router.post("", response_model=RecordOut, status_code=status.HTTP_201_CREATED)
def save_record(
    body: RecordIn,
    db: DbSession,
    request: Request,
    me: Annotated[Current, Depends(require(P.RECORDS_CREATE))],
    _on=require_switch("saving", "Saving is switched off by the admin for now."),
):
    if not body.consent:
        raise AppError(422, "no_consent", "The card holder has to agree before their details are saved.")

    qr = read_receipt(body.qr_receipt, me) if body.qr_receipt else None
    valid, problems = aadhaar_front.check_number(body.number, qr.get("last4") if qr else None)
    if not valid:
        raise AppError(422, "bad_number", " ".join(problems) or "This is not a valid Aadhaar number.")

    photo = photo_bytes(body.photo, 200_000, kinds=("image/png", "image/jpeg")) if qr else None
    if photo is not None:
        import hashlib

        if hashlib.sha256(photo).hexdigest() != qr.get("photo_sha256"):
            raise AppError(422, "photo_mismatch", "The photo doesn't belong to this QR scan. Scan the back again.")

    fp = crypto.fingerprint(body.number)
    earlier = db.scalar(select(Record).where(Record.number_fingerprint == fp).order_by(Record.created_at.desc()))
    if earlier is not None and not body.allow_repeat:
        repeat = Repeat(scanned_at=earlier.created_at, by_you=earlier.scanned_by_id == me.user.id)
        raise AppError(
            409, "already_saved", "This Aadhaar number has been saved before.", repeat.model_dump(mode="json")
        )

    keep_images = access.switch_on(db, "card_images")
    limit = get_settings().max_image_bytes
    mismatch = bool(qr) and bool(
        aadhaar_front.compare_with_qr(
            SimpleNamespace(
                name=SimpleNamespace(value=body.name),
                dob=SimpleNamespace(value=body.dob),
                gender=SimpleNamespace(value=body.gender),
                last4=body.number[-4:],
                masked=False,
            ),
            SimpleNamespace(name=qr.get("name"), dob=qr.get("dob"), gender=qr.get("gender"), last4=qr.get("last4")),
        )
    )

    details = {
        "number": body.number,
        "care_of": body.care_of,
        "dob": body.dob,
        "address": body.address,
        "pincode": body.pincode,
        "mobile": body.mobile,
        "notes": body.notes,
        "sources": body.sources,
    }
    r = Record(
        name=body.name.strip(),
        last4=body.number[-4:],
        gender=body.gender,
        district=body.district,
        state=body.state,
        number_fingerprint=fp,
        details_enc=crypto.seal_json(details),
        photo_enc=crypto.seal(photo) if photo else None,
        front_enc=crypto.seal(img) if keep_images and (img := photo_bytes(body.front_image, limit)) else None,
        back_enc=crypto.seal(img) if keep_images and (img := photo_bytes(body.back_image, limit)) else None,
        qr_check=qr.get("signature", "none") if qr else "none",
        qr_signed_by=qr.get("signed_by") if qr else None,
        qr_mismatch=mismatch,
        consent_at=datetime.now(UTC),
        scanned_by_id=me.user.id,
    )
    db.add(r)
    db.flush()
    audit(db, "record.create", me.user, request, record_id=r.id, qr=r.qr_check, repeat=earlier is not None)
    db.commit()
    db.refresh(r)
    return detail(db, r, me)


@router.get("/mine", response_model=RecordPage)
def my_records(
    db: DbSession,
    me: Annotated[Current, Depends(require(P.RECORDS_VIEW_OWN))],
    q: Annotated[str | None, Query(max_length=80)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
):
    if not me.is_admin and not access.switch_on(db, "staff_history"):
        raise AppError(503, "staff_history_off", "Past scans are hidden by the admin for now.")
    stmt = select(Record).where(Record.scanned_by_id == me.user.id)
    if q and q.strip():
        stmt = stmt.where(search_filter(q))
    return paged(db, stmt, page, me)


@router.get("/{public_id}", response_model=RecordOut)
def get_record(
    public_id: str,
    db: DbSession,
    request: Request,
    me: Annotated[Current, Depends(require_any(P.RECORDS_VIEW_OWN, P.RECORDS_VIEW_ALL))],
):
    r = find_record(db, public_id)
    if not can_view(db, me, r):
        raise not_found("record")  # someone else's scan: as if it didn't exist
    audit(db, "record.view", me.user, request, record_id=r.id)
    db.commit()
    return detail(db, r, me)


@router.patch("/{public_id}", response_model=RecordOut)
def edit_record(public_id: str, body: RecordEdit, db: DbSession, request: Request, me: Me):
    r = find_record(db, public_id)
    if not can_view(db, me, r):
        raise not_found("record")
    if not (me.can(P.RECORDS_EDIT) or (r.scanned_by_id == me.user.id and me.can(P.RECORDS_EDIT_OWN))):
        raise forbidden("You can't change this record")

    changes = body.model_dump(exclude_unset=True)
    d = crypto.open_json(r.details_enc)
    if "number" in changes:
        number = changes.pop("number")
        valid, problems = aadhaar_front.check_number(number)
        if not valid:
            raise AppError(422, "bad_number", " ".join(problems) or "This is not a valid Aadhaar number.")
        d["number"] = number
        r.last4 = number[-4:]
        r.number_fingerprint = crypto.fingerprint(number)
        changes["number"] = True
    for key in ("name", "gender", "district", "state"):
        if key in changes:
            setattr(r, key, changes[key])
    for key in ("care_of", "dob", "address", "pincode", "mobile", "notes"):
        if key in changes:
            d[key] = changes[key]
            d.setdefault("sources", {})[key] = "typed"
    r.details_enc = crypto.seal_json(d)
    audit(db, "record.edit", me.user, request, record_id=r.id, fields=sorted(changes))
    db.commit()
    db.refresh(r)
    return detail(db, r, me)
