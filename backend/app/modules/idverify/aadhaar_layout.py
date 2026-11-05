"""The Aadhaar card's layout, used to tell which printed line is which detail.

Works on the FLATTENED card (card_geometry.flatten), where every line has a position on the card from 0 to 1:

Front (every Aadhaar format: PVC, the cut-out of the Aadhaar letter, e-Aadhaar):
    ┌───────────────────────────────────────────────┐
    │ emblem   भारत सरकार / GOVERNMENT OF INDIA       │  header band (top ~20%)
    │ ┌──────┐ name in the regional script             │
    │ │photo │ NAME IN ENGLISH                         │  text column, right of the photo
    │ │      │ Father : NAME   (newer cards)           │
    │ └──────┘ जन्म तिथि/DOB: DD/MM/YYYY               │
    │          पुरुष / MALE                            │
    │            1234 5678 9012                       │  the number, big, lower part
    │          VID : 1234 5678 9012 3456               │  (newer cards; never the Aadhaar number)
    │          मेरा आधार, मेरी पहचान                    │
    └───────────────────────────────────────────────┘
Back: the address in the regional script and in English ("Address: S/O: NAME, house, street, …, DIST: …,
STATE - PINCODE"), the number again at the bottom, UIDAI's help line and website.

The name is the English line directly above the father / date-of-birth line, in the same column; the father's name
is the line that starts with Father / S/O / D/O / W/O / C/O / Husband; the number must pass Aadhaar's check digit
and is never the 16-digit VID. Two independent readers (ML Kit on the phone, PaddleOCR on the server) are compared
field by field: where they agree the field is confident, where they differ it's flagged.
"""

import re
from dataclasses import dataclass, field
from datetime import date

from app.modules.idverify.aadhaar_capture import STATES, read_address
from app.modules.idverify.aadhaar_front import (
    _RELATION_RE,
    check_number,
    find_birth,
    find_father,
    find_gender,
    find_number,
)
from app.modules.idverify.pan import LOW_CONFIDENCE, OcrLine, PanField


@dataclass
class CardLine:
    """A line of text on the flattened card. x0, x1, y (centre) and h (height) are 0–1 of the card."""

    text: str
    score: float
    x0: float
    x1: float
    y: float
    h: float = 0.0


def _as_ocr(lines: list[CardLine]) -> list[OcrLine]:
    """The shared field finders work on OcrLine; card positions are scaled to a 1000-wide card for them."""
    ordered = sorted(lines, key=lambda ln: (round(ln.y * 80), ln.x0))
    return [OcrLine(ln.text, ln.score, ln.y * 1000, ln.x0 * 1000, ln.x1 * 1000) for ln in ordered]


# --- Front ------------------------------------------------------------------------------------------------------

HEADER_BOTTOM = 0.2  # government header band
PHOTO_RIGHT = 0.22  # the photo occupies the left of the card; the details are printed right of it
_NAME_WORDS_NOT = {
    "GOVERNMENT", "GOVT", "OF", "INDIA", "UNIQUE", "IDENTIFICATION", "AUTHORITY", "AADHAAR", "AADHAR", "DOB", "YEAR",
    "BIRTH", "DATE", "ISSUE", "ISSUED", "DOWNLOAD", "PRINT", "MALE", "FEMALE", "TRANSGENDER", "VID", "MERA", "MERI",
    "PEHCHAN", "ENROLMENT", "NO", "HELP", "ADDRESS", "TO", "FATHER", "HUSBAND", "PROOF", "IDENTITY", "CITIZENSHIP",
}  # fmt: skip
_DOB_LABEL = re.compile(r"DOB|D\.O\.B|BIRTH|जन्म|YOB", re.I)


def _name_like(text: str) -> bool:
    t = re.sub(r"\s+", " ", text).strip(" :.-|,")
    if not re.fullmatch(r"[A-Za-z][A-Za-z .']{1,60}", t):
        return False
    words = {w.replace("'", "").strip(".").upper() for w in t.split()}
    return bool(words) and not (words & _NAME_WORDS_NOT)


def _clean_name(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip(" :.-|,")


def _edits(a: str, b: str) -> int:
    """How many letters to change, add or drop to turn a into b."""
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


# The gender word in every script Aadhaar prints it in, for when only the regional half of "पुरुष / MALE" was read.
_REGIONAL_GENDER = [
    ("पुरुष|పురుష|ಪುರುಷ|ஆண்|പുരുഷ|পুরুষ|પુરુષ|ପୁରୁଷ|ਪੁਰਸ਼", "Male"),
    ("महिला|स्त्री|స్త్రీ|ಮಹಿಳೆ|பெண்|സ്ത്രീ|মহিলা|સ્ત્રી|ମହିଳା|ਔਰਤ", "Female"),
]


def _gender_near_dob(lines: list[CardLine]) -> PanField:
    """Gender sits on the line just under the date of birth. OCR sometimes misreads it slightly ("MAIE", "NALE",
    "MAL E", "FEMAIE"); a word one or two letters away from MALE / FEMALE on that line is accepted, flagged to check."""
    dob = next((ln for ln in sorted(lines, key=lambda x: x.y) if _DOB_LABEL.search(ln.text)), None)
    near = [
        ln for ln in lines if (dob is None and 0.35 <= ln.y <= 0.8) or (dob is not None and dob.y < ln.y <= dob.y + 0.2)
    ]
    for ln in sorted(near, key=lambda x: x.y):
        for pattern, label in _REGIONAL_GENDER:
            if re.search(pattern, ln.text):
                return PanField(label, round(ln.score, 2), True, "Read from the regional script; check it.")
        letters = re.sub(r"[^A-Z]", "", ln.text.upper())
        words = re.findall(r"[A-Z]+", ln.text.upper()) + ([letters] if len(letters) <= 8 else [])
        for w in words:
            if len(w) >= 5 and _edits(w, "FEMALE") <= 2:
                return PanField("Female", round(ln.score, 2), True, f'Read as "{w}"; check it.')
            if 3 <= len(w) <= 5 and _edits(w, "MALE") <= 1:
                return PanField("Male", round(ln.score, 2), True, f'Read as "{w}"; check it.')
            if len(w) >= 9 and _edits(w, "TRANSGENDER") <= 2:
                return PanField("Transgender", round(ln.score, 2), True, f'Read as "{w}"; check it.')
    return PanField(None, 0.0, True, "Gender not found.")


@dataclass
class FrontFields:
    number: PanField
    number_valid: bool
    masked: bool
    last4: str | None
    name: PanField
    father_name: PanField
    dob: PanField
    gender: PanField


def _line_field(ln: CardLine | None, value: str | None = None) -> PanField:
    if ln is None:
        return PanField(None, 0.0, True)
    return PanField(value or _clean_name(ln.text), round(ln.score, 2), ln.score < LOW_CONFIDENCE)


def read_front_card(lines: list[CardLine]) -> FrontFields:
    body = [ln for ln in lines if ln.y >= HEADER_BOTTOM * 0.7]  # the header band never holds a detail
    # The number: lower part of the card first (the VID and the letter's "Your Aadhaar No." are handled inside).
    lower = [ln for ln in body if ln.y >= 0.5]
    number, masked, last4 = find_number(_as_ocr(lower))
    if not number.value:
        number, masked, last4 = find_number(_as_ocr(body))
    valid = bool(number.value) and not masked and check_number(number.value)[0]

    # Not the "Aadhaar no. issued: DD/MM/YYYY" strip printed sideways along the card's left edge: OCR often loses
    # its label, and its date must never be taken for the date of birth.
    ocr = _as_ocr([ln for ln in body if ln.x0 >= 0.1 or ln.x1 >= 0.3])
    dob = find_birth(ocr)
    gender = find_gender(ocr)
    if not gender.value:
        gender = _gender_near_dob([ln for ln in body if ln.x0 >= 0.1 or ln.x1 >= 0.3])
    father = find_father(ocr)

    # The name: the English line just above the father / date-of-birth line, in the text column.
    anchors = [ln for ln in body if _DOB_LABEL.search(ln.text) or _RELATION_RE.match(ln.text)]
    anchor = min(anchors, key=lambda ln: ln.y) if anchors else None
    column = [ln for ln in body if ln.x0 >= PHOTO_RIGHT * 0.8 and _name_like(ln.text)] or [
        ln for ln in body if _name_like(ln.text)
    ]
    name_line = None
    if anchor is not None:
        above = [ln for ln in column if ln.y < anchor.y - 0.01 and min(ln.x1, anchor.x1) - max(ln.x0, anchor.x0) > 0]
        if above:
            name_line = max(above, key=lambda ln: ln.y)
    if name_line is None and column:
        name_line = min((ln for ln in column if ln.y < 0.75), key=lambda ln: ln.y, default=None)
    name = _line_field(name_line)
    if father.value and name.value and father.value.upper() == name.value.upper():
        father = PanField(None, 0.0, True)  # the same line can't be both
    return FrontFields(number, valid, masked, last4, name, father, dob, gender)


# --- Back -------------------------------------------------------------------------------------------------------


@dataclass
class BackFields:
    address: PanField
    care_of: PanField
    district: str | None
    state: str | None
    pincode: str | None
    number: PanField
    number_valid: bool
    last4: str | None
    warnings: list[str] = field(default_factory=list)


def read_back_card(lines: list[CardLine]) -> BackFields:
    body = [ln for ln in lines if ln.y >= 0.08]
    addr = read_address(_as_ocr(body))
    lower = [ln for ln in body if ln.y >= 0.55]
    number, masked, last4 = find_number(_as_ocr(lower))
    valid = bool(number.value) and not masked and check_number(number.value)[0]
    warnings: list[str] = []  # scan only: the pincode and state are read as printed, not checked against each other
    care_of = (
        PanField(addr.care_of, addr.address.confidence, addr.address.check)
        if addr.care_of
        else PanField(None, 0.0, True)
    )
    return BackFields(addr.address, care_of, addr.district, addr.state, addr.pincode, number, valid, last4, warnings)


# --- Two readers, compared field by field -------------------------------------------------------------------------


def _norm(v: str | None) -> str:
    return re.sub(r"[^A-Z0-9]", "", (v or "").upper())


def agree(a: PanField, b: PanField, valid=lambda v: True) -> tuple[PanField, str]:
    """The better of two readings of one field, and how they compared: both | one | differ | none."""
    va, vb = a.value, b.value
    if not va and not vb:
        return a, "none"
    if not va or not vb:
        return (a if va else b), "one"
    if _norm(va) == _norm(vb):
        best = a if a.confidence >= b.confidence else b
        return PanField(best.value, max(a.confidence, b.confidence), not valid(best.value), best.note), "both"
    ok_a, ok_b = valid(va), valid(vb)
    if ok_a != ok_b:  # only one reading passes the rules (check digit, real date…): it wins, but say so
        best = a if ok_a else b
        return PanField(
            best.value, best.confidence, True, "The two readings differed; the valid one was kept."
        ), "differ"
    best = a if a.confidence >= b.confidence else b
    other = b if best is a else a
    return PanField(best.value, best.confidence, True, f'The two readings differ ("{va}" / "{vb}"): check it.'), (
        "differ" if other.value else "one"
    )


def _valid_number(v: str) -> bool:
    return check_number(v)[0]


def _valid_dob(v: str) -> bool:
    m = re.fullmatch(r"(\d{2})-(\d{2})-(\d{4})", v)
    if re.fullmatch(r"(19|20)\d{2}", v):
        return True
    if not m:
        return False
    try:
        d = date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
    except ValueError:
        return False
    return date(1900, 1, 1) <= d <= date.today()


def _valid_state(v: str) -> bool:
    return v in STATES


def merge_front(a: FrontFields, b: FrontFields | None) -> tuple[FrontFields, dict[str, str]]:
    if b is None:
        return a, {}
    number, n_how = agree(a.number, b.number, _valid_number)
    out = FrontFields(
        number,
        bool(number.value) and _valid_number(number.value),
        a.masked if number.value == a.number.value else b.masked,
        number.value[-4:] if number.value else None,
        *(None, None, None, None),
    )
    how = {"number": n_how}
    for key, rule in (
        ("name", lambda v: True),
        ("father_name", lambda v: True),
        ("dob", _valid_dob),
        ("gender", lambda v: True),
    ):
        value, h = agree(getattr(a, key), getattr(b, key), rule)
        setattr(out, key, value)
        how[key] = h
    return out, how


def merge_back(a: BackFields, b: BackFields | None) -> tuple[BackFields, dict[str, str]]:
    if b is None:
        return a, {}
    address, a_how = agree(a.address, b.address)
    care_of, c_how = agree(a.care_of, b.care_of)
    number, n_how = agree(a.number, b.number, _valid_number)
    pick = a if address.value == a.address.value else b
    state = pick.state or a.state or b.state
    pincode = pick.pincode or a.pincode or b.pincode
    warnings = list(dict.fromkeys(pick.warnings))
    out = BackFields(
        address, care_of, pick.district or a.district or b.district, state, pincode, number,
        bool(number.value) and _valid_number(number.value), number.value[-4:] if number.value else None, warnings,
    )  # fmt: skip
    return out, {"address": a_how, "father_name": c_how, "number": n_how}
