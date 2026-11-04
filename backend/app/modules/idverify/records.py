"""Saving checked ID details (admins only, with the person's consent).

Everything except the full Aadhaar number: that is never accepted here, and any field that contains a 12-digit
number is refused, so it can't slip in through the address or notes. Only the last 4 digits are kept.

"Verified by UIDAI" can't be claimed by the app: when the server checks a QR it hands back a signed receipt of
exactly what the QR said. A field saved as "aadhaar_qr" matches that receipt; anything the admin changed is
"aadhaar_qr_edited".
"""

import base64
import hashlib
import re
from datetime import datetime, timedelta
from typing import Annotated, Literal

import jwt
from fastapi import APIRouter, Depends, Query, Request, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import or_, select

from app.api.deps import DbSession
from app.core.config import get_settings
from app.core.crypto import decrypt, decrypt_bytes, encrypt, encrypt_bytes
from app.core.errors import AppError, not_found
from app.core.security import utcnow
from app.modules.audit.service import record
from app.modules.iam.deps import Principal, require
from app.modules.iam.models import ErpUser
from app.modules.iam.permissions import P
from app.modules.idverify import pan
from app.modules.idverify.aadhaar import AadhaarDetails
from app.modules.idverify.models import IdRecord

router = APIRouter(prefix="/erp/admin/id-verify/records", tags=["erp-admin-id-verify"])
Verifier = Annotated[Principal, Depends(require(P.ID_VERIFY))]

RECEIPT_TTL = timedelta(hours=2)
AUDIENCE = "id-qr-receipt"
QR_FIELDS = ("name", "dob", "gender", "care_of", "address", "district", "state", "pincode")
CONSENT_TEXT = "The person agreed to their ID details being saved by Annadata 360 for identity verification."
# Four digits, three times, maybe spaced: what a full Aadhaar number looks like anywhere in a text.
_FULL_NUMBER = re.compile(r"\d{4}[\s-]?\d{4}[\s-]?\d{4}")


# --- The signed receipt of a QR check -----------------------------------------------------------------------------


def _photo_hash(png: bytes | None) -> str | None:
    return hashlib.sha256(png).hexdigest() if png else None


def qr_receipt(details: AadhaarDetails, admin: ErpUser) -> str:
    """Signed by the server, for this admin only, for 2 hours: what the QR said and how it checked out."""
    settings = get_settings()
    now = utcnow()
    payload = {
        "aud": AUDIENCE,
        "uid": admin.public_id,
        "iat": now,
        "exp": now + RECEIPT_TTL,
        "check": details.signature,
        "signed_by": details.signed_by,
        "last4": details.last4,
        "photo": _photo_hash(details.photo_png),
        "fields": {k: getattr(details, k) for k in QR_FIELDS},
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def _read_receipt(token: str, admin: ErpUser) -> dict:
    settings = get_settings()
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm], audience=AUDIENCE)
    except jwt.ExpiredSignatureError:
        raise AppError(422, "receipt_expired", "The Aadhaar scan is too old. Scan the QR again, then save.") from None
    except jwt.PyJWTError:
        raise AppError(422, "receipt_invalid", "The Aadhaar scan could not be confirmed. Scan the QR again.") from None
    if payload.get("uid") != admin.public_id:
        raise AppError(422, "receipt_invalid", "The Aadhaar scan could not be confirmed. Scan the QR again.")
    return payload


# --- Save ---------------------------------------------------------------------------------------------------------

Source = Literal["aadhaar_front", "aadhaar_back", "pan", "typed"]


class IdRecordIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    father_name: str | None = Field(default=None, max_length=120)
    dob: str | None = Field(default=None, max_length=10)
    gender: str | None = Field(default=None, max_length=15)
    address: str | None = Field(default=None, max_length=500)
    district: str | None = Field(default=None, max_length=80)
    state: str | None = Field(default=None, max_length=80)
    pincode: str | None = Field(default=None, pattern=r"^\d{6}$")
    aadhaar_last4: str | None = Field(default=None, pattern=r"^\d{4}$")
    pan: str | None = Field(default=None, max_length=10)
    notes: str | None = Field(default=None, max_length=1000)
    # From a QR scan: the server's signed receipt, and the photo it read (a data: URL), if the photo is to be kept.
    qr_receipt: str | None = Field(default=None, max_length=8000)
    photo: str | None = Field(default=None, max_length=200_000)
    qr_mismatch: bool = False
    # Where the app got fields that didn't come from the QR (the QR's own fields are worked out from the receipt).
    sources: dict[str, Source] = Field(default_factory=dict)
    consent: Literal[True] = Field(description="The person agreed to their details being saved")

    @field_validator("full_name", "father_name", "dob", "gender", "address", "district", "state", "notes")
    @classmethod
    def no_aadhaar_number(cls, v: str | None) -> str | None:
        if v and _FULL_NUMBER.search(v):
            raise ValueError("must not contain an Aadhaar number (only the last 4 digits are kept)")
        return v.strip() if v else v

    @field_validator("pan")
    @classmethod
    def pan_format(cls, v: str | None) -> str | None:
        if not v:
            return None
        v = v.strip().upper().replace(" ", "")
        if not pan.PAN_RE.match(v):
            raise ValueError("must be 5 letters, 4 digits and 1 letter (e.g. ABCPK1234F)")
        return v


class IdRecordSummary(BaseModel):
    id: str
    full_name: str
    dob: str | None
    aadhaar_last4: str | None
    aadhaar_check: str | None
    pan_masked: str | None
    qr_mismatch: bool
    created_by: str | None
    created_at: datetime


class IdRecordOut(IdRecordSummary):
    father_name: str | None
    gender: str | None
    address: str | None
    district: str | None
    state: str | None
    pincode: str | None
    aadhaar_signed_by: str | None
    pan: str | None
    photo: str | None
    field_sources: dict[str, str]
    notes: str | None
    consent_at: datetime


def _mask_pan(value: str) -> str:
    return f"{value[:3]}XXXXX{value[-2:]}"


def _photo_bytes(data_url: str) -> bytes:
    prefix = "data:image/png;base64,"
    if not data_url.startswith(prefix):
        raise AppError(422, "bad_photo", "The photo must be the one read from the Aadhaar QR")
    try:
        return base64.b64decode(data_url[len(prefix) :], validate=True)
    except ValueError:
        raise AppError(422, "bad_photo", "The photo must be the one read from the Aadhaar QR") from None


def _summary(r: IdRecord, emails: dict[int, str]) -> dict:
    return {
        "id": r.public_id,
        "full_name": r.full_name,
        "dob": r.dob,
        "aadhaar_last4": r.aadhaar_last4,
        "aadhaar_check": r.aadhaar_check,
        "pan_masked": r.pan_masked,
        "qr_mismatch": r.qr_mismatch,
        "created_by": emails.get(r.created_by_id) if r.created_by_id else None,
        "created_at": r.created_at,
    }


def _out(r: IdRecord, emails: dict[int, str]) -> IdRecordOut:
    photo = None
    if r.photo_encrypted:
        photo = "data:image/png;base64," + base64.b64encode(decrypt_bytes(r.photo_encrypted)).decode()
    return IdRecordOut(
        **_summary(r, emails),
        father_name=r.father_name,
        gender=r.gender,
        address=r.address,
        district=r.district,
        state=r.state,
        pincode=r.pincode,
        aadhaar_signed_by=r.aadhaar_signed_by,
        pan=decrypt(r.pan_encrypted) if r.pan_encrypted else None,
        photo=photo,
        field_sources=r.field_sources or {},
        notes=r.notes,
        consent_at=r.consent_at,
    )


def _emails(db, rows: list[IdRecord]) -> dict[int, str]:
    ids = {r.created_by_id for r in rows if r.created_by_id}
    if not ids:
        return {}
    return dict(db.execute(select(ErpUser.id, ErpUser.email).where(ErpUser.id.in_(ids))).all())


@router.post("", response_model=IdRecordOut, status_code=status.HTTP_201_CREATED)
def save_record(principal: Verifier, db: DbSession, request: Request, body: IdRecordIn):
    sources: dict[str, str] = {}
    for key in ("full_name", "father_name", "dob", "gender", "address", "district", "state", "pincode", "pan"):
        if getattr(body, key):
            sources[key] = body.sources.get(key, "typed")

    check = signed_by = None
    last4 = body.aadhaar_last4
    photo: bytes | None = None
    if body.qr_receipt:
        receipt = _read_receipt(body.qr_receipt, principal.user)
        check, signed_by = receipt["check"], receipt["signed_by"]
        if receipt["last4"]:
            if last4 and last4 != receipt["last4"]:
                raise AppError(422, "last4_mismatch", "The last 4 digits don't match the scanned Aadhaar QR")
            last4 = receipt["last4"]
        qr = receipt["fields"]
        qr["full_name"], qr["father_name"] = qr.get("name"), qr.get("care_of")
        for key in ("full_name", "dob", "gender", "address", "district", "state", "pincode", "father_name"):
            value, original = getattr(body, key), qr.get(key)
            if not value or not original:
                continue
            if key == "father_name":  # the app shows "S/O: Name" from the QR as just "Name"
                original = re.sub(r"^(S|D|W|C)\s*/\s*O\s*[:\s]*", "", original, flags=re.I)
            sources[key] = "aadhaar_qr" if value.strip() == original.strip() else "aadhaar_qr_edited"
        if body.photo:
            photo = _photo_bytes(body.photo)
            if _photo_hash(photo) != receipt["photo"]:
                raise AppError(422, "bad_photo", "The photo must be the one read from the Aadhaar QR")
    elif body.photo:
        raise AppError(422, "bad_photo", "A photo can only be saved together with its Aadhaar QR scan")

    row = IdRecord(
        full_name=body.full_name,
        father_name=body.father_name,
        dob=body.dob,
        gender=body.gender,
        address=body.address,
        district=body.district,
        state=body.state,
        pincode=body.pincode,
        aadhaar_last4=last4,
        aadhaar_check=check,
        aadhaar_signed_by=signed_by,
        qr_mismatch=body.qr_mismatch,
        pan_encrypted=encrypt(body.pan) if body.pan else None,
        pan_masked=_mask_pan(body.pan) if body.pan else None,
        photo_encrypted=encrypt_bytes(photo) if photo else None,
        field_sources=sources,
        notes=body.notes,
        consent_at=utcnow(),
        created_by_id=principal.user.id,
    )
    db.add(row)
    db.flush()
    record(
        db,
        "erp.idrecord.create",
        "id_record",
        row.id,
        actor_id=principal.user.id,
        request=request,
        aadhaar_last4=last4,
        aadhaar_check=check,
        consent=CONSENT_TEXT,
    )
    db.commit()
    return _out(row, {principal.user.id: principal.user.email})


@router.get("", response_model=list[IdRecordSummary])
def list_records(
    _: Verifier,
    db: DbSession,
    q: Annotated[str | None, Query(max_length=60, description="Name, or Aadhaar last 4 digits")] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
):
    stmt = select(IdRecord).order_by(IdRecord.created_at.desc(), IdRecord.id.desc()).limit(limit)
    if q and q.strip():
        term = q.strip()
        stmt = stmt.where(or_(IdRecord.full_name.ilike(f"%{term}%"), IdRecord.aadhaar_last4 == term))
    rows = list(db.scalars(stmt))
    emails = _emails(db, rows)
    return [_summary(r, emails) for r in rows]


def _get(db, public_id: str) -> IdRecord:
    row = db.scalar(select(IdRecord).where(IdRecord.public_id == public_id))
    if row is None:
        raise not_found("id_record")
    return row


@router.get("/{public_id}", response_model=IdRecordOut)
def get_record(principal: Verifier, db: DbSession, request: Request, public_id: str):
    row = _get(db, public_id)
    # Who looked at whose ID, and when (the full record includes the PAN and photo).
    record(db, "erp.idrecord.view", "id_record", row.id, actor_id=principal.user.id, request=request)
    db.commit()
    return _out(row, _emails(db, [row]))


@router.delete("/{public_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_record(principal: Verifier, db: DbSession, request: Request, public_id: str):
    """Erases the record for real (e.g. the person asked to be forgotten). The audit log keeps only that it existed."""
    row = _get(db, public_id)
    record(db, "erp.idrecord.delete", "id_record", row.id, actor_id=principal.user.id, request=request)
    db.delete(row)
    db.commit()
