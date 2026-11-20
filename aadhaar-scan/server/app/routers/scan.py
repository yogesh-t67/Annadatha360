"""Scanning: a photo of one side of the card in, everything read from it out. Nothing is saved here.

- Front: the full 12-digit number, name, father's name, date of birth, gender (read from the print).
- Back: the address (read from the print), and the big QR code: UIDAI-signed name, date of birth, gender, address,
  the holder's photo and the number's last 4 digits. The server checks UIDAI's signature itself and returns a
  signed receipt, so a saved card can say "verified by UIDAI" on the server's word, not the app's.
"""

import base64
import hashlib
import logging
import re
import time
from dataclasses import asdict
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

import jwt
from fastapi import APIRouter, Depends, File, Request, UploadFile
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from app import access
from app.access import P
from app.config import get_settings
from app.db import DbSession
from app.deps import Current, audit, require, require_switch
from app.errors import AppError
from app.reader import aadhaar, aadhaar_front, aadhaar_scan, merge, pan, vl
from app.reader.images import MAX_UPLOAD_BYTES, find_qr_texts, open_image

router = APIRouter(
    prefix="/api/scan",
    tags=["scan"],
    dependencies=[require_switch("scanning", "Scanning is switched off by the admin for now.")],
)

Scanner = Annotated[Current, Depends(require(P.SCAN))]
RECEIPT_AUDIENCE = "aadhaar-qr"
RECEIPT_HOURS = 2


class FieldOut(BaseModel):
    value: str | None
    confidence: float
    check: bool  # True: look at this one closely before saving
    note: str | None = None


class QrOut(BaseModel):
    signature: str  # verified (UIDAI's signature checks out) | not_verified | unsigned (cards printed before 2019)
    signed_by: str | None
    name: str
    dob: str | None
    gender: str | None
    care_of: str | None
    address: str | None
    district: str | None
    state: str | None
    pincode: str | None
    last4: str | None
    photo: str | None  # data: URL of the holder's photo in the QR
    receipt: str  # send back when saving the card


class ScanOut(BaseModel):
    side: Literal["front", "back"]
    ok: bool  # everything needed from this side was read; otherwise retake (see problems)
    problems: list[str]
    tips: list[str]
    detected_side: str | None
    card_image: str  # the card, cut out and straightened (data: URL); send back when saving to keep it
    number: FieldOut  # the FULL number "1234 5678 9012" (or "XXXX XXXX 1234" on a masked card)
    number_valid: bool
    masked: bool
    last4: str | None
    name: FieldOut | None
    father_name: FieldOut | None
    dob: FieldOut | None
    gender: FieldOut | None
    address: FieldOut | None
    district: str | None
    state: str | None
    pincode: str | None
    mobile: FieldOut | None  # 10-digit mobile number, when one is printed (newer cards and e-Aadhaar)
    qr: QrOut | None  # the card's QR, when it was in the photo
    qr_mismatch: list[str]  # where the printed card disagrees with its own QR
    not_aadhaar: bool
    looks_like: str | None
    # One plain answer for the app: aadhaar (carry on) | not_aadhaar (another card) | no_card (no card or no text
    # in the photo) | wrong_side (e.g. the back when the front was asked for); with what to tell the staff member.
    verdict: Literal["aadhaar", "not_aadhaar", "no_card", "wrong_side"]
    verdict_message: str | None
    # The details the accurate reader supplied (the fast reader missed or misread them). Optional: older app builds
    # ignore it.
    accurate_reader: list[str] = []


class NumberCheckIn(BaseModel):
    number: str = Field(max_length=30)
    qr_last4: str | None = Field(default=None, pattern=r"^\d{4}$")


class NumberCheckOut(BaseModel):
    valid: bool
    formatted: str | None
    warnings: list[str]


async def _read(file: UploadFile) -> bytes:
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    await file.close()
    return data


def get_ocr():
    """Tests swap in a fake reader."""
    return pan.rapidocr_read


def get_accurate_ocr():
    """(photo, card_found) → an OCR function for the accurate reader, or None when it isn't set up. Tests swap it."""
    url = get_settings().reader_url
    if not url:
        return None
    return lambda photo, card_found, box=None: vl.ocr_for(url, photo, card_found, box)


def _first_aadhaar_qr(texts: list[str]) -> aadhaar.AadhaarDetails | None:
    for text in texts:
        try:
            return aadhaar.read_qr_text(text)
        except AppError:
            continue
    return None


def make_receipt(qr: aadhaar.AadhaarDetails, me: Current) -> str:
    photo_hash = hashlib.sha256(qr.photo_png).hexdigest() if qr.photo_png else None
    payload = {
        "aud": RECEIPT_AUDIENCE,
        "sub": me.user.public_id,
        "exp": datetime.now(UTC) + timedelta(hours=RECEIPT_HOURS),
        "signature": qr.signature,
        "signed_by": qr.signed_by,
        "name": qr.name,
        "dob": qr.dob,
        "gender": qr.gender,
        "last4": qr.last4,
        "photo_sha256": photo_hash,
    }
    return jwt.encode(payload, get_settings().jwt_secret, algorithm="HS256")


def read_receipt(token: str, me: Current) -> dict:
    try:
        claims = jwt.decode(token, get_settings().jwt_secret, algorithms=["HS256"], audience=RECEIPT_AUDIENCE)
    except jwt.ExpiredSignatureError:
        raise AppError(422, "qr_receipt_expired", "The QR scan is too old. Scan the back of the card again.") from None
    except jwt.PyJWTError:
        raise AppError(422, "bad_qr_receipt", "The QR scan couldn't be confirmed. Scan the back again.") from None
    if claims.get("sub") != me.user.public_id:
        raise AppError(422, "bad_qr_receipt", "The QR scan couldn't be confirmed. Scan the back again.")
    return claims


def _qr_out(qr: aadhaar.AadhaarDetails, me: Current) -> QrOut:
    return QrOut(
        signature=qr.signature,
        signed_by=qr.signed_by,
        name=qr.name,
        dob=qr.dob,
        gender=qr.gender,
        care_of=qr.care_of,
        address=qr.address,
        district=qr.district,
        state=qr.state,
        pincode=qr.pincode,
        last4=qr.last4,
        photo=qr.photo_data_url,
        receipt=make_receipt(qr, me),
    )


def _field(f) -> FieldOut | None:
    return FieldOut(**asdict(f)) if f is not None else None


MOBILE_LABEL = re.compile(r"mobile|mob\.?|phone|ph\.?\s*no|मोबाइल|मोबाईल|మొబైల్", re.I)
MOBILE = re.compile(r"(?<![\d])([6-9]\d{4})[\s-]?(\d{5})(?![\d])")
AADHAAR_LIKE = re.compile(r"\d{4}\s\d{4}\s\d{4}")


def find_mobile(lines: list[str]) -> FieldOut | None:
    """The mobile number printed on the card: one next to a "Mobile" label first, else a lone 10-digit number
    starting 6–9 (never part of the Aadhaar number, VID or a date)."""
    labelled, loose = [], []
    for i, line in enumerate(lines):
        if AADHAAR_LIKE.search(line) or re.search(r"\d{4}\s\d{4}\s\d{4}\s\d{4}", line):
            continue  # the Aadhaar number or the 16-digit VID
        for m in MOBILE.finditer(line):
            number = m.group(1) + m.group(2)
            near_label = MOBILE_LABEL.search(line) or (i > 0 and MOBILE_LABEL.search(lines[i - 1]))
            (labelled if near_label else loose).append(number)
    if labelled:
        return FieldOut(value=labelled[0], confidence=0.9, check=False)
    if len(set(loose)) == 1:
        return FieldOut(value=loose[0], confidence=0.6, check=True, note="Check this is the holder's mobile number.")
    return None


MIN_LINES_FOR_A_CARD = 4  # an Aadhaar side prints far more; fewer means no card (or nothing readable) in the photo


def verdict(side: str, result: aadhaar_scan.Scan) -> tuple[str, str | None]:
    if result.not_aadhaar:
        kind = f"a {result.looks_like}" if result.looks_like else "not an Aadhaar card"
        lead = f"This is {kind}, not an Aadhaar card." if result.looks_like else "This isn't an Aadhaar card."
        return "not_aadhaar", f"{lead} Only Aadhaar cards can be scanned."
    if len([ln for ln in result.lines if ln.strip()]) < MIN_LINES_FOR_A_CARD:
        return (
            "no_card",
            "No Aadhaar card was found in the photo. Fill the frame with the card, flat and in good light.",
        )
    if not result.ok and result.detected_side and result.detected_side != side:
        if side == "front":
            return "wrong_side", "This is the back of the card. Photograph the front first: the side with the photo."
        return "wrong_side", "This is the front of the card again. Turn it over and photograph the back."
    return "aadhaar", None


def _upright(ocr):
    """The card is straightened before it is read, so the real OCR can skip its rotation check."""
    return (lambda img: ocr(img, upright=True)) if ocr is pan.rapidocr_read else ocr


def _scan(side: str, img, ocr) -> tuple[aadhaar_scan.Scan, aadhaar.AadhaarDetails | None]:
    qr = _first_aadhaar_qr(find_qr_texts(img))
    result = aadhaar_scan.scan_side(side, img, None, _upright(ocr))
    return result, qr


log = logging.getLogger("aadhaar_scan.scan")


def _read_accurately(side: str, img, fast: aadhaar_scan.Scan, make_ocr) -> aadhaar_scan.Scan | None:
    """The same photo through the accurate reader, on the card the fast reader already found. None if it fails."""
    try:
        # The back: only the English address is read when the fast reader found where it is (much faster).
        box = vl.address_box(fast.card_lines) if side == "back" and fast.card_found else None
        return aadhaar_scan.scan_side(side, img, fast.corners, make_ocr(img, fast.card_found, box), judge_card=False)
    except vl.Failed:
        return None
    except Exception:  # noqa: BLE001 - the fast reading stands
        log.exception("accurate reader: reading failed")
        return None


@router.post("/check-number", response_model=NumberCheckOut)
def check_number(_: Scanner, body: NumberCheckIn):
    """Checks a 12-digit number typed or corrected by hand (its check digit, and the QR's last 4)."""
    digits = "".join(ch for ch in body.number if ch.isdigit())
    valid, warnings = aadhaar_front.check_number(digits, body.qr_last4)
    formatted = aadhaar_front.fmt(digits) if len(digits) == 12 else None
    return NumberCheckOut(valid=valid, formatted=formatted, warnings=warnings)


@router.post("/{side}", response_model=ScanOut)
async def scan_side(
    side: Literal["front", "back"],
    me: Scanner,
    db: DbSession,
    request: Request,
    file: Annotated[UploadFile, File(description="Photo of one side of the Aadhaar card")],
    ocr=Depends(get_ocr),
    accurate_ocr=Depends(get_accurate_ocr),
):
    img = open_image(await _read(file))
    result, qr = await run_in_threadpool(_scan, side, img, ocr)

    # The accurate reader too, unless the photo is clearly not an Aadhaar card (that stays the fast reader's call).
    # Skipped when the fast reader already read everything cleanly (most clear photos): those answer in seconds.
    accurate, used, seconds = None, [], None
    if (
        accurate_ocr is not None
        and access.switch_on(db, "smart_reader")
        and verdict(side, result)[0] in ("aadhaar", "wrong_side")
        and not merge.fast_is_enough(result)
    ):
        t = time.monotonic()
        accurate = await run_in_threadpool(_read_accurately, side, img, result, accurate_ocr)
        seconds = round(time.monotonic() - t, 1)
        result, used = merge.merge(result, accurate)
    del img

    if not result.not_aadhaar and side == "front" and result.number.value and not result.masked:
        valid, warnings = aadhaar_front.check_number(result.number.value, qr.last4 if qr else None)
        result.number_valid = valid
        if warnings and result.number.note is None:
            result.number.note = "; ".join(warnings)

    mismatch = aadhaar_front.compare_with_qr(result, qr) if qr and side == "front" and not result.not_aadhaar else []
    kind, message = verdict(side, result)
    mobile = None if result.not_aadhaar else find_mobile(result.lines)
    if mobile is None and accurate is not None and not result.not_aadhaar:
        mobile = find_mobile(accurate.lines)
        if mobile is not None:
            used.append("mobile")
    audit(
        db, "scan", me.user, request, side=side, ok=result.ok, verdict=kind,
        accurate=None if seconds is None else {"ok": accurate is not None, "seconds": seconds, "used": used},
    )  # fmt: skip
    db.commit()

    return ScanOut(
        side=side,
        ok=result.ok,
        problems=result.problems,
        tips=result.tips,
        detected_side=result.detected_side,
        card_image=result.card_image,
        number=FieldOut(**asdict(result.number)),
        number_valid=result.number_valid,
        masked=result.masked,
        last4=result.last4,
        name=_field(result.name),
        father_name=_field(result.father_name),
        dob=_field(result.dob),
        gender=_field(result.gender),
        address=_field(result.address),
        district=result.district,
        state=result.state,
        pincode=result.pincode,
        mobile=mobile,
        qr=_qr_out(qr, me) if qr and not result.not_aadhaar else None,
        qr_mismatch=mismatch,
        not_aadhaar=result.not_aadhaar,
        looks_like=result.looks_like,
        verdict=kind,
        verdict_message=message,
        accurate_reader=used,
    )


def photo_bytes(data_url: str | None, max_bytes: int, kinds=("image/jpeg", "image/png")) -> bytes | None:
    """A data: URL sent back by the app → bytes, checked to be a small JPEG/PNG."""
    if not data_url:
        return None
    head, _, b64 = data_url.partition(",")
    if not head.startswith("data:") or ";base64" not in head or head[5:].split(";")[0] not in kinds:
        raise AppError(422, "bad_image", "A card photo is not in the expected format")
    try:
        raw = base64.b64decode(b64, validate=True)
    except ValueError:
        raise AppError(422, "bad_image", "A card photo is not in the expected format") from None
    if len(raw) > max_bytes:
        raise AppError(413, "image_too_large", "A card photo is too large")
    if not (raw.startswith(b"\xff\xd8") or raw.startswith(b"\x89PNG")):
        raise AppError(422, "bad_image", "A card photo is not in the expected format")
    return raw
