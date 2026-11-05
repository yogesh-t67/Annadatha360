"""Reads the FRONT of an Aadhaar card with OCR (same on-server engine as PAN, no AI): the full 12-digit number,
name, date of birth and gender.

The QR on the back carries only the last 4 digits, so the full number has to come from the printed front. OCR can
misread a digit, so every number is checked with Aadhaar's own check digit (Verhoeff) and, when the QR was scanned
too, against the QR's last 4 digits. The first 8 digits can't be proven genuine offline — only checked for typos.

Verify only: the full number is returned to the admin's screen and never saved; the audit log keeps the last 4.
"""

import re
from dataclasses import dataclass, field

from app.modules.idverify.pan import LOW_CONFIDENCE, TO_DIGIT, OcrLine, PanField, find_dob

# --- Verhoeff check digit (the last digit of every Aadhaar number) ------------------------------------------------

_D = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
    [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
    [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
    [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
]  # fmt: skip
_P = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
    [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
    [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
]  # fmt: skip


def verhoeff_ok(digits: str) -> bool:
    c = 0
    for i, ch in enumerate(reversed(digits)):
        c = _D[c][_P[i % 8][int(ch)]]
    return c == 0


def check_number(number: str, qr_last4: str | None = None) -> tuple[bool, list[str]]:
    """(valid, warnings) for a full Aadhaar number, typed or read."""
    digits = re.sub(r"\D", "", number)
    if len(digits) != 12:
        return False, ["An Aadhaar number has 12 digits."]
    if digits[0] in "01":
        return False, ["An Aadhaar number never starts with 0 or 1."]
    if not verhoeff_ok(digits):
        return False, ["This is not a valid Aadhaar number (its check digit is wrong). A digit is misread or mistyped."]
    if qr_last4 and digits[-4:] != qr_last4:
        return False, [f"The last 4 digits don't match the QR code (QR says {qr_last4}). Different card, or a misread."]
    return True, []


def fmt(digits: str) -> str:
    return f"{digits[:4]} {digits[4:8]} {digits[8:]}"


# --- Reading the card ---------------------------------------------------------------------------------------------

_DIGITISH = "0-9ODQILSZBGT"
_NUMBER_RE = re.compile(
    rf"(?<![{_DIGITISH}])([{_DIGITISH}]{{4}})\s*([{_DIGITISH}]{{4}})\s*([{_DIGITISH}]{{4}})(?![\s{_DIGITISH}]*\d)"
)
_MASKED_RE = re.compile(r"[X×*]{4}\s*[X×*]{4}\s*(\d{4})")
NOT_NAME = {
    "GOVERNMENT", "GOVT", "OF", "INDIA", "UNIQUE", "IDENTIFICATION", "AUTHORITY", "AADHAAR", "AADHAR", "DOB", "YEAR",
    "BIRTH", "DATE", "ISSUE", "DOWNLOAD", "PRINT", "MALE", "FEMALE", "TRANSGENDER", "VID", "MERA", "MERI", "PEHCHAN",
    "PEHACHAN", "ENROLMENT", "ENROLLMENT", "NO", "HELP", "ADDRESS", "TO", "S/O", "D/O", "W/O", "C/O",
}  # fmt: skip
GENDERS = [("TRANSGENDER", "Transgender"), ("FEMALE", "Female"), ("MALE", "Male"), ("महिला", "Female"), ("पुरुष", "Male")]


@dataclass
class AadhaarFront:
    number: PanField  # full number "1234 5678 9012", or None
    number_valid: bool
    masked: bool  # the card itself prints XXXX XXXX 1234
    last4: str | None
    name: PanField
    dob: PanField
    gender: PanField
    warnings: list[str]
    lines: list[str]
    father_name: PanField = field(default_factory=lambda: PanField(None, 0.0, True))
    # Where the printed card and its own QR disagree: a sign the card was made up (a real QR pasted onto fake text).
    qr_mismatch: list[str] = field(default_factory=list)


def _fix(s: str) -> str:
    return "".join(TO_DIGIT.get(ch, ch) for ch in s)


def find_number(lines: list[OcrLine], qr_last4: str | None = None) -> tuple[PanField, bool, str | None]:
    """(number, masked, last4). Skips the 16-digit VID that newer cards print under the number.

    The Aadhaar letter prints the number several times (letter, card front, card back): a number read more than once,
    and one whose last 4 digits match the QR, is the one to trust.
    """
    best: tuple[float, PanField, bool] | None = None
    seen: dict[str, int] = {}
    for line in lines:
        for m in _NUMBER_RE.finditer(line.text.upper()):
            digits = _fix("".join(m.groups()))
            seen[digits] = seen.get(digits, 0) + 1
    for line in lines:
        text = line.text.upper()
        if "VID" in text:
            continue
        masked = _MASKED_RE.search(text)
        if masked:
            field = PanField(f"XXXX XXXX {masked.group(1)}", round(line.score, 2), line.score < LOW_CONFIDENCE)
            if best is None:
                best = (line.score * 0.5, field, True)
            continue
        for m in _NUMBER_RE.finditer(text):
            raw = "".join(m.groups())
            digits = _fix(raw)
            before = text[: m.start()].rstrip()
            # Mostly real digits (not a word like "SOLO BOLD"), and not the tail end of a 16-digit VID.
            if not digits.isdigit() or sum(ch.isdigit() for ch in raw) < 9 or re.search(r"\d$", before):
                continue
            valid = verhoeff_ok(digits) and digits[0] not in "01"
            corrected = digits != raw
            score = line.score * (1.0 if valid else 0.4) * (0.9 if corrected else 1.0)
            score *= 1 + 0.1 * (seen.get(digits, 1) - 1)
            if qr_last4:
                score *= 1.5 if digits[-4:] == qr_last4 else 0.3
            note = None
            if not valid:
                note = "Check digit doesn't match: a digit is probably misread. Compare with the card."
            elif corrected:
                note = "Some characters were corrected (e.g. O→0); check against the card."
            field = PanField(fmt(digits), round(score, 2), not valid or corrected or line.score < LOW_CONFIDENCE, note)
            if best is None or score > best[0]:
                best = (score, field, False)
    if best is None:
        return PanField(None, 0.0, True, "Aadhaar number not found. Type it from the card."), False, None
    _, field, masked = best
    return field, masked, field.value[-4:] if field.value else None


def find_gender(lines: list[OcrLine]) -> PanField:
    for line in lines:
        text = line.text.upper()
        for word, label in GENDERS:
            if re.search(rf"(?<![A-Z]){word}(?![A-Z])", text):
                return PanField(label, round(line.score, 2), line.score < LOW_CONFIDENCE)
    return PanField(None, 0.0, True, "Gender not found.")


def find_birth(lines: list[OcrLine]) -> PanField:
    # Ignore "Issue Date" / "Download Date" printed on the card edge.
    usable = [ln for ln in lines if not re.search(r"ISSUE|DOWNLOAD|PRINT", ln.text.upper())]
    labelled = [ln for ln in usable if re.search(r"DOB|BIRTH|जन्म", ln.text.upper())]
    dob = find_dob(labelled) if labelled else PanField(None, 0.0, True)
    if dob.value is None:
        dob = find_dob(usable)
    if dob.value is None:  # older cards: "Year of Birth : 1987"
        for ln in labelled:
            m = re.search(r"(19|20)\d{2}", _fix(ln.text.upper()))
            if m:
                return PanField(m.group(0), round(ln.score, 2), True, "Only the year of birth is printed.")
        return PanField(None, 0.0, True, "Date of birth not found.")
    return dob


def _name_like(text: str) -> bool:
    t = re.sub(r"\s+", " ", text).strip(" :.-|")
    if not re.fullmatch(r"[A-Za-z][A-Za-z .']{1,60}", t):
        return False
    words = {w.replace("'", "").strip(".").upper() for w in t.split()}
    return not (words & NOT_NAME)


def _same_column(a: OcrLine, b: OcrLine) -> bool:
    if not (a.right and b.right):  # positions unknown: assume one column
        return True
    return min(a.right, b.right) - max(a.left, b.left) > 0  # the two lines overlap horizontally


def find_name(lines: list[OcrLine]) -> PanField:
    # The English name is printed just above the date of birth, in the same column. On the big Aadhaar letter the
    # card front and back sit side by side, so a line in the other column at the same height is not the name.
    birth = next((ln for ln in lines if re.search(r"DOB|BIRTH|जन्म", ln.text.upper())), None)
    candidates = [ln for ln in lines if _name_like(ln.text)]
    if birth is not None:
        above = [ln for ln in candidates if ln.top < birth.top and _same_column(ln, birth)]
        if above:
            candidates = [max(above, key=lambda ln: ln.top)]  # the nearest one above
    if not candidates:
        return PanField(None, 0.0, True, "Name not found. Type it from the card.")
    line = candidates[0]
    name = re.sub(r"\s+", " ", line.text).strip(" :.-|")
    return PanField(name, round(line.score, 2), line.score < LOW_CONFIDENCE)


_RELATION_RE = re.compile(
    r"^\s*(FATHER|HUSBAND|GUARDIAN|S\s*/\s*O|D\s*/\s*O|W\s*/\s*O|C\s*/\s*O)\s*[:.\-]?\s*(.+)$", re.I
)


def find_father(lines: list[OcrLine]) -> PanField:
    """Newer cards print "Father : Name" (or S/O, D/O, W/O, C/O) under the holder's name. "C/O" (care of) comes last:
    on the Aadhaar letter it also heads the postal address."""
    matches = [(m, line) for line in lines if (m := _RELATION_RE.match(line.text))]
    matches.sort(key=lambda ml: ml[0].group(1).upper().replace(" ", "") == "C/O")
    for m, line in matches:
        value = re.sub(r"\s+", " ", m.group(2)).strip(" ,.:;-|")
        if re.fullmatch(r"[A-Za-z][A-Za-z .']{1,60}", value):
            return PanField(value, round(line.score, 2), line.score < LOW_CONFIDENCE)
    return PanField(None, 0.0, True)


def _name_words(name: str) -> set[str]:
    return {w for w in re.findall(r"[A-Z]+", name.upper()) if len(w) > 1}


def compare_with_qr(front: AadhaarFront, qr) -> list[str]:
    """What the printed card says vs. what its own QR says. Real cards agree; a mismatch means a forged print."""
    problems = []
    if front.name.value and qr.name:
        a, b = _name_words(front.name.value), _name_words(qr.name)
        if a and b and not (a & b):
            problems.append(f'Name: the card says "{front.name.value}", its QR says "{qr.name}".')
    if front.dob.value and qr.dob and front.dob.value not in qr.dob and qr.dob not in front.dob.value:
        problems.append(f"Date of birth: the card says {front.dob.value}, its QR says {qr.dob}.")
    if front.gender.value and qr.gender and front.gender.value != qr.gender:
        problems.append(f"Gender: the card says {front.gender.value}, its QR says {qr.gender}.")
    if front.last4 and qr.last4 and not front.masked and front.last4 != qr.last4:
        problems.append(f"Number: the card's number ends {front.last4}, its QR says {qr.last4}.")
    return problems


def read_front(lines: list[OcrLine], qr_last4: str | None = None) -> AadhaarFront:
    lines = sorted(lines, key=lambda ln: (round(ln.top / 12), ln.left))
    number, masked, last4 = find_number(lines, qr_last4)
    warnings: list[str] = []
    valid = False
    if masked:
        warnings.append(
            "This is a masked Aadhaar: the card only shows the last 4 digits. Type the full number if needed."
        )
    elif number.value:
        valid, problems = check_number(number.value, qr_last4)
        warnings += problems
    if not lines:
        warnings.append("No text could be read. Take the photo again in good light, flat and in focus.")
    return AadhaarFront(
        number, valid, masked, last4, find_name(lines), find_birth(lines), find_gender(lines), warnings,
        [ln.text for ln in lines], find_father(lines),
    )  # fmt: skip
