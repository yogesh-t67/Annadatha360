"""ID verification for admins: read an Aadhaar QR or a PAN card photo and show what it says.

Verify only — nothing is stored. Photos are read in memory and dropped; the audit log notes that a check was made,
with masked numbers only (Aadhaar last 4 digits, PAN with the middle hidden). The full Aadhaar number read from
the front of a card is shown to the admin and never saved.
"""

from dataclasses import asdict
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile
from pydantic import BaseModel, Field, TypeAdapter, ValidationError
from starlette.concurrency import run_in_threadpool

from app.api.deps import DbSession
from app.core.errors import AppError
from app.modules.audit.service import record
from app.modules.iam.deps import Principal, require
from app.modules.iam.permissions import P
from app.modules.idverify import aadhaar, aadhaar_front, aadhaar_scan, card_geometry, pan, records
from app.modules.idverify.images import MAX_UPLOAD_BYTES, find_qr_texts, open_image

router = APIRouter(prefix="/erp/admin/id-verify", tags=["erp-admin-id-verify"])

Verifier = Annotated[Principal, Depends(require(P.ID_VERIFY))]


class AadhaarOut(BaseModel):
    format: str  # secure_qr | old_xml
    signature: str  # verified (UIDAI's signature checks out) | not_verified | unsigned (old cards)
    signed_by: str | None
    name: str
    dob: str | None
    gender: str | None
    care_of: str | None
    address: str | None
    district: str | None
    state: str | None
    pincode: str | None
    masked_number: str | None  # "XXXX XXXX 1234": the QR only carries the last 4 digits
    generated_at: datetime | None
    photo: str | None  # data: URL of the photo printed in the QR
    # Signed by the server: what this QR said. Send it back when saving, so "verified by UIDAI" is the server's word.
    receipt: str


class PanFieldOut(BaseModel):
    value: str | None
    confidence: float
    check: bool
    note: str | None


class PanOut(BaseModel):
    pan: PanFieldOut
    name: PanFieldOut
    father_name: PanFieldOut
    dob: PanFieldOut
    holder_type: str | None
    warnings: list[str]
    lines: list[str]


class PanCheckIn(BaseModel):
    pan: str
    name: str | None = None


class PanCheckOut(BaseModel):
    valid_format: bool
    holder_type: str | None
    warnings: list[str]


async def _read(file: UploadFile) -> bytes:
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    await file.close()
    return data


def mask_pan(value: str | None) -> str | None:
    return f"{value[:3]}XXXXX{value[-2:]}" if value and len(value) == 10 else None


@router.post("/aadhaar", response_model=AadhaarOut)
async def verify_aadhaar(
    principal: Verifier,
    db: DbSession,
    request: Request,
    file: Annotated[UploadFile | None, File(description="Photo of the card's QR side, or of the e-Aadhaar")] = None,
    qr_text: Annotated[str | None, Form(description="The QR contents, if already scanned")] = None,
):
    if qr_text:
        texts = [qr_text]
    elif file is not None:
        img = open_image(await _read(file))
        texts = await run_in_threadpool(find_qr_texts, img)
        del img
        if not texts:
            raise AppError(
                422,
                "qr_not_found",
                "No QR code found. Photograph the side with the big QR code: flat, in good light, filling the frame.",
            )
    else:
        raise AppError(422, "nothing_to_read", "Upload a photo of the card or scan its QR code")

    return _aadhaar_result(texts, principal, db, request)


class AadhaarQrIn(BaseModel):
    qr_text: str = Field(min_length=1, max_length=20_000)


@router.post("/aadhaar/qr", response_model=AadhaarOut)
def verify_aadhaar_qr(principal: Verifier, db: DbSession, request: Request, body: AadhaarQrIn):
    """The QR contents as JSON, from a phone that read the QR with its own camera (no photo is sent)."""
    return _aadhaar_result([body.qr_text], principal, db, request)


def _aadhaar_result(texts: list[str], principal: Principal, db, request: Request) -> AadhaarOut:
    # A photo can hold more than one QR (e.g. a small UPI code); use the first that reads as Aadhaar.
    error: AppError | None = None
    for text in texts:
        try:
            details = aadhaar.read_qr_text(text)
            break
        except AppError as e:
            error = e
    else:
        raise error

    record(
        db,
        "erp.idverify.aadhaar",
        "id_check",
        actor_id=principal.user.id,
        request=request,
        format=details.format,
        signature=details.signature,
        last4=details.last4,
    )
    db.commit()
    return _aadhaar_out(details, principal)


def _first_aadhaar(texts: list[str]) -> aadhaar.AadhaarDetails | None:
    for text in texts:
        try:
            return aadhaar.read_qr_text(text)
        except AppError:
            continue
    return None


def _aadhaar_out(details: aadhaar.AadhaarDetails, principal: Principal) -> AadhaarOut:
    return AadhaarOut(
        format=details.format,
        signature=details.signature,
        signed_by=details.signed_by,
        name=details.name,
        dob=details.dob,
        gender=details.gender,
        care_of=details.care_of,
        address=details.address,
        district=details.district,
        state=details.state,
        pincode=details.pincode,
        masked_number=details.masked_number,
        generated_at=details.generated_at,
        photo=details.photo_data_url,
        receipt=records.qr_receipt(details, principal.user),
    )


@router.post("/pan", response_model=PanOut)
async def verify_pan(
    principal: Verifier,
    db: DbSession,
    request: Request,
    file: Annotated[UploadFile, File(description="Photo of the front of the PAN card")],
    ocr=Depends(pan.get_ocr),
):
    img = open_image(await _read(file))
    lines = await run_in_threadpool(ocr, img)  # a few seconds of CPU: keep it off the event loop
    del img
    details = pan.read_pan(lines)
    record(
        db,
        "erp.idverify.pan",
        "id_check",
        actor_id=principal.user.id,
        request=request,
        pan=mask_pan(details.pan.value),
    )
    db.commit()
    return details


@router.post("/pan/check", response_model=PanCheckOut)
def check_pan(_: Verifier, body: PanCheckIn):
    """Re-checks a PAN after the admin has corrected it by hand."""
    value = body.pan.strip().upper().replace(" ", "")
    holder, warnings = pan.check_pan(value, body.name)
    return PanCheckOut(valid_format=bool(pan.PAN_RE.match(value)), holder_type=holder, warnings=warnings)


class AadhaarFrontOut(BaseModel):
    number: PanFieldOut  # the FULL number "1234 5678 9012" (or "XXXX XXXX 1234" on a masked card); never saved
    number_valid: bool  # check digit right, and matches the QR's last 4 digits when given
    masked: bool
    last4: str | None
    name: PanFieldOut
    dob: PanFieldOut
    gender: PanFieldOut
    warnings: list[str]
    lines: list[str]
    father_name: PanFieldOut
    # Printed card vs. its own QR, when they disagree (a real QR pasted onto made-up text): each item says what differs.
    qr_mismatch: list[str]
    # The QR, when it is in the same photo (the big Aadhaar letter has both sides). Its UIDAI-signed details are exact,
    # so the app uses them for everything and the OCR only for the full number.
    qr: AadhaarOut | None = None


@router.post("/aadhaar/front", response_model=AadhaarFrontOut)
async def read_aadhaar_front(
    principal: Verifier,
    db: DbSession,
    request: Request,
    file: Annotated[UploadFile, File(description="Photo of the front of the Aadhaar card")],
    qr_last4: Annotated[
        str | None, Form(pattern=r"^\d{4}$", description="Last 4 digits from the QR, to cross-check")
    ] = None,
    ocr=Depends(pan.get_ocr),
):
    img = open_image(await _read(file))
    qr = _first_aadhaar(await run_in_threadpool(find_qr_texts, img))
    lines = await run_in_threadpool(ocr, img)
    del img
    details = aadhaar_front.read_front(lines, (qr.last4 if qr else None) or qr_last4)
    if qr:
        details.qr_mismatch = aadhaar_front.compare_with_qr(details, qr)
    record(
        db,
        "erp.idverify.aadhaar_front",
        "id_check",
        actor_id=principal.user.id,
        request=request,
        last4=details.last4,
        number_valid=details.number_valid,
        qr_signature=qr.signature if qr else None,
        qr_mismatch=bool(details.qr_mismatch),
    )
    db.commit()
    return AadhaarFrontOut(**asdict(details), qr=_aadhaar_out(qr, principal) if qr else None)


class AadhaarCheckIn(BaseModel):
    number: str = Field(max_length=30)
    qr_last4: str | None = Field(default=None, pattern=r"^\d{4}$")


class AadhaarCheckOut(BaseModel):
    valid: bool
    formatted: str | None
    warnings: list[str]


@router.post("/aadhaar/check", response_model=AadhaarCheckOut)
def check_aadhaar_number(_: Verifier, body: AadhaarCheckIn):
    """Re-checks a full Aadhaar number the admin typed or corrected (nothing is saved or logged)."""
    digits = "".join(ch for ch in body.number if ch.isdigit())
    valid, warnings = aadhaar_front.check_number(digits, body.qr_last4)
    return AadhaarCheckOut(
        valid=valid, formatted=aadhaar_front.fmt(digits) if len(digits) == 12 else None, warnings=warnings
    )


# --- Aadhaar card scan: front and back photos, read like a document scanner (no QR) ----------------------------


class CornersOut(BaseModel):
    corners: list[tuple[float, float]]  # top-left, top-right, bottom-right, bottom-left; 0–1 of the photo
    found: bool  # False: no card outline found, the corners are a guess for the admin to drag into place


@router.post("/aadhaar/corners", response_model=CornersOut)
async def find_card_corners(
    _: Verifier, file: Annotated[UploadFile, File(description="Photo with an Aadhaar card in it")]
):
    """Where the card is in the photo, so the app can show the crop and let the admin adjust it."""
    img = open_image(await _read(file))
    found = await run_in_threadpool(card_geometry.detect_corners, img)
    return CornersOut(corners=found.points, found=found.found)


class CaptureQualityOut(BaseModel):
    brightness: float
    sharpness: float
    glare: float


class AadhaarCaptureOut(BaseModel):
    side: Literal["front", "back"]
    detected_side: str | None  # which side the photo looks like
    ok: bool  # every detail needed from this side was read and checks out; otherwise retake (see problems)
    problems: list[str]
    tips: list[str]  # how to take a better photo
    quality: CaptureQualityOut
    corners: list[tuple[float, float]]
    card_found: bool
    card_image: str  # the flattened card (data: URL), shown to the admin and never stored
    number: PanFieldOut  # the FULL number, shown to the admin and never saved
    number_valid: bool
    masked: bool
    last4: str | None
    name: PanFieldOut | None
    father_name: PanFieldOut | None
    dob: PanFieldOut | None
    gender: PanFieldOut | None
    address: PanFieldOut | None
    district: str | None
    state: str | None
    pincode: str | None
    readers: dict[str, str]  # per detail, how the phone's and the server's readings compared: both|one|differ|none
    lines: list[str]
    not_aadhaar: bool  # another card was photographed: every detail above is empty and no lines are returned
    looks_like: str | None  # what it looks like instead ("PAN card"), when that's clear


class PhoneLineIn(BaseModel):
    """One line of text as the phone's on-device OCR (ML Kit) read it, in pixels of the photo it read."""

    text: str = Field(max_length=300)
    top: float
    left: float = 0.0
    right: float = 0.0
    bottom: float | None = None
    score: float | None = Field(default=None, ge=0, le=1)


_PHONE_LINES = TypeAdapter(list[PhoneLineIn])
_CORNERS = TypeAdapter(list[tuple[float, float]])


def _phone_lines(raw: str) -> list[aadhaar_scan.PhoneLine]:
    try:
        parsed = _PHONE_LINES.validate_json(raw)
    except ValidationError:
        raise AppError(422, "bad_ocr_lines", "ocr_lines must be a JSON list of {text, top, left, right}") from None
    if len(parsed) > 400:
        raise AppError(422, "bad_ocr_lines", "Too many text lines")
    return [aadhaar_scan.PhoneLine(**ln.model_dump()) for ln in parsed]


def _corners(raw: str) -> list[tuple[float, float]]:
    try:
        corners = _CORNERS.validate_json(raw)
    except ValidationError:
        corners = []
    if len(corners) != 4 or not all(-0.05 <= v <= 1.05 for pt in corners for v in pt):
        raise AppError(422, "bad_corners", "corners must be 4 [x, y] points between 0 and 1")
    return [(min(max(x, 0.0), 1.0), min(max(y, 0.0), 1.0)) for x, y in corners]


@router.post("/aadhaar/capture", response_model=AadhaarCaptureOut)
async def capture_aadhaar_side(
    principal: Verifier,
    db: DbSession,
    request: Request,
    file: Annotated[UploadFile, File(description="Photo of one side of the Aadhaar card")],
    side: Annotated[Literal["front", "back"], Form()],
    corners: Annotated[str | None, Form(description="The card's 4 corners as JSON, if the admin adjusted them")] = None,
    ocr_lines: Annotated[
        str | None, Form(max_length=200_000, description="The phone's own reading (ML Kit), as JSON lines")
    ] = None,
    ocr_width: Annotated[int | None, Form(ge=1, le=20_000)] = None,
    ocr_height: Annotated[int | None, Form(ge=1, le=20_000)] = None,
    ocr=Depends(pan.get_ocr),
):
    """One side of the card: cut out and flattened, read (twice, when the phone sends its reading), and each detail
    picked by the Aadhaar layout model. Scan only: nothing is verified; a detail that couldn't be read at all comes
    back as a reason to retake."""
    img = open_image(await _read(file))
    phone = (_phone_lines(ocr_lines), ocr_width or img.width, ocr_height or img.height) if ocr_lines else None
    result = await run_in_threadpool(
        aadhaar_scan.scan_side, side, img, _corners(corners) if corners else None, _upright(ocr), phone
    )
    del img
    record(
        db,
        "erp.idverify.aadhaar_capture",
        "id_check",
        actor_id=principal.user.id,
        request=request,
        side=side,
        ok=result.ok,
        last4=result.last4,
        not_aadhaar=result.not_aadhaar,
    )
    db.commit()
    data = asdict(result)
    data["quality"] = CaptureQualityOut(**data["quality"])
    return AadhaarCaptureOut(**data)


def _upright(ocr):
    """The card is straightened before it's read, so the real OCR can skip its rotation check (about 20% faster)."""
    return (lambda img: ocr(img, upright=True)) if ocr is pan.rapidocr_read else ocr
