"""Reading one side of an Aadhaar card from a photo — no QR, only what's printed — the way a document scanner does:

1. the card's 4 corners (found automatically, or as the admin dragged them),
2. the card cut out and flattened, so each line has a known place on the card,
3. the text read twice — by PaddleOCR here, and by Google ML Kit on the phone when the app sends its reading —
   and each detail picked by the Aadhaar layout model (aadhaar_layout.py), the two readings compared field by field,
4. scan only: nothing is verified; a detail that couldn't be read at all becomes a reason to retake the photo.

A photo of any other card (PAN, voter ID, a bank card…) is turned away with nothing read from it: no details, no
lines. A photo of the wrong side is asked for again.
"""

import base64
import io
from dataclasses import dataclass, field

from app.reader import card_geometry
from app.reader.aadhaar_capture import Quality, detect_side, measure, other_card, tips
from app.reader.aadhaar_layout import (
    BackFields,
    CardLine,
    FrontFields,
    merge_back,
    merge_front,
    read_back_card,
    read_front_card,
)
from app.reader.pan import OcrLine, PanField

FLAT_W, FLAT_H = card_geometry.FLAT_WIDTH, card_geometry.FLAT_HEIGHT


@dataclass
class PhoneLine:
    """A line as ML Kit read it on the phone, in pixels of the photo the phone read."""

    text: str
    top: float
    left: float
    right: float
    bottom: float | None = None
    score: float | None = None


@dataclass
class Scan:
    side: str
    detected_side: str | None
    ok: bool
    problems: list[str]
    tips: list[str]
    quality: Quality
    corners: list[tuple[float, float]]
    card_found: bool
    card_image: str  # the flattened card, as a data: URL (shown to the admin; never stored)
    number: PanField
    number_valid: bool
    masked: bool
    last4: str | None
    name: PanField | None = None
    father_name: PanField | None = None
    dob: PanField | None = None
    gender: PanField | None = None
    address: PanField | None = None
    district: str | None = None
    state: str | None = None
    pincode: str | None = None
    readers: dict[str, str] = field(default_factory=dict)  # per detail: both | one | differ | none
    lines: list[str] = field(default_factory=list)
    card_lines: list = field(default_factory=list)  # the same lines with their place on the card (CardLine)
    not_aadhaar: bool = False  # another card was photographed: nothing read from it is returned
    looks_like: str | None = None  # what it looks like instead ("PAN card"), when that's clear


def _flat_lines(lines: list[OcrLine]) -> list[CardLine]:
    """Server OCR on the flattened card: pixels of the flat image → 0–1 of the card."""
    return [CardLine(ln.text, ln.score, ln.left / FLAT_W, ln.right / FLAT_W, ln.top / FLAT_H) for ln in lines]


def _phone_lines(lines: list[PhoneLine], m, scale_x: float, scale_y: float) -> list[CardLine]:
    """The phone's reading of the whole photo, moved onto the flattened card with the same perspective transform."""
    out = []
    for ln in lines:
        cy = (ln.top + ln.bottom) / 2 if ln.bottom is not None else ln.top
        (x0, y0), (x1, y1) = card_geometry.map_points(
            m, [(ln.left * scale_x, cy * scale_y), (ln.right * scale_x, cy * scale_y)]
        )
        x0, x1, y = x0 / FLAT_W, x1 / FLAT_W, (y0 + y1) / 2 / FLAT_H
        if -0.03 <= y <= 1.03 and x1 > 0 and x0 < 1:  # text outside the card (the table, a sleeve) is ignored
            out.append(CardLine(ln.text, ln.score if ln.score is not None else 0.95, x0, x1, y))
    return out


def _as_ocr(lines: list[CardLine]) -> list[OcrLine]:
    return [
        OcrLine(ln.text, ln.score, ln.y * 1000, ln.x0 * 1000, ln.x1 * 1000)
        for ln in sorted(lines, key=lambda x: (round(x.y * 80), x.x0))
    ]


def _data_url(img) -> str:
    small = img.copy()
    small.thumbnail((1100, 1100))
    buf = io.BytesIO()
    small.save(buf, "JPEG", quality=82)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def scan_side(
    side: str,
    img,
    corners: list[tuple[float, float]] | None,
    read_text,
    phone: tuple[list[PhoneLine], int, int] | None = None,
    judge_card: bool = True,
) -> Scan:
    found = True
    if corners is None:
        detected = card_geometry.detect_corners(img)
        corners, found = detected.points, detected.found
    flat = card_geometry.flatten(img, corners)
    quality = measure(flat)

    server = _flat_lines(read_text(flat))
    phone_lines: list[CardLine] | None = None
    if phone:
        lines, pw, ph = phone
        m = card_geometry.homography(corners, img.width, img.height)
        phone_lines = _phone_lines(lines, m, img.width / pw if pw else 1, img.height / ph if ph else 1)
        if not phone_lines:
            phone_lines = None

    everything = server + (phone_lines or [])
    # Scan only: nothing is verified (no check digit, pincode/state or same-card checks). A retake is asked for
    # only when a detail couldn't be read at all.
    problems: list[str] = []
    detected_side = detect_side(_as_ocr(everything))
    if not everything:
        problems.append("No text could be read. Hold the card flat, in good light, and fill the frame with it.")

    if side == "front":
        f, how = merge_front(read_front_card(server), read_front_card(phone_lines) if phone_lines else None)
        if not problems:
            if not f.number.value:
                problems.append("The Aadhaar number isn't readable.")
            for label, value in (("Name", f.name), ("Date of birth", f.dob), ("Gender", f.gender)):
                if not value.value:
                    problems.append(f"{label} isn't readable.")
        result = _front_scan(side, detected_side, quality, corners, found, flat, f, how)
    else:
        b, how = merge_back(read_back_card(server), read_back_card(phone_lines) if phone_lines else None)
        if not problems:
            if not b.address.value:
                problems.append("The address isn't readable.")
            elif not b.pincode:
                problems.append("The pincode isn't readable.")
        result = _back_scan(side, detected_side, quality, corners, found, flat, b, how)

    # judge_card=False: a second reading of a card already judged (or of only part of it) doesn't judge again.
    other = other_card([ln.text for ln in everything], result.number_valid) if judge_card else None
    if other is not None:
        return _not_aadhaar(result, other)
    if problems and detected_side and detected_side != side:
        problems = [
            "This is the back of the card. Photograph the front, with the photo and the number."
            if side == "front"
            else "This is the front of the card. Turn it over and photograph the back, with the address."
        ]

    result.problems = problems
    result.ok = not problems
    result.tips = tips(quality) if problems else []
    if problems and not found:
        result.tips.insert(0, "The card's edges weren't found: drag the 4 corners onto the card's corners.")
    result.lines = [ln.text for ln in sorted(everything, key=lambda x: (round(x.y * 80), x.x0))]
    result.card_lines = everything
    return result


def _not_aadhaar(scan: Scan, looks_like: str) -> Scan:
    """Another card: only the reason comes back, none of what was read from it."""
    empty = PanField(None, 0.0, False)
    what = f"This is a {looks_like}, not an Aadhaar card." if looks_like else "This isn't an Aadhaar card."
    return Scan(
        scan.side, None, False, [what],
        ["Scan only the Aadhaar card: the front has the photo and the 12-digit number, the back has the address."],
        scan.quality, scan.corners, scan.card_found, scan.card_image, empty, False, False, None,
        not_aadhaar=True, looks_like=looks_like or None,
    )  # fmt: skip


def _front_scan(side, detected, quality, corners, found, flat, f: FrontFields, how) -> Scan:
    return Scan(
        side, detected, False, [], [], quality, corners, found, _data_url(flat), f.number, f.number_valid, f.masked,
        f.last4, name=f.name, father_name=f.father_name, dob=f.dob, gender=f.gender, readers=how,
    )  # fmt: skip


def _back_scan(side, detected, quality, corners, found, flat, b: BackFields, how) -> Scan:
    return Scan(
        side, detected, False, [], [], quality, corners, found, _data_url(flat), b.number, b.number_valid, False,
        b.last4, father_name=b.care_of, address=b.address, district=b.district, state=b.state, pincode=b.pincode,
        readers=how,
    )  # fmt: skip
