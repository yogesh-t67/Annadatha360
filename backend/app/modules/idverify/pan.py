"""Reads a PAN card photo with traditional OCR (RapidOCR: PaddleOCR's text-detection and recognition models run on
ONNX Runtime, on our own server — no generative AI, nothing sent anywhere) and pulls out the PAN, names and date of
birth. OCR makes mistakes, so every field comes back with a confidence and the admin checks and corrects them.
"""

import re
import threading
from dataclasses import dataclass
from datetime import date, datetime

# 4th letter of a PAN: who holds it.
HOLDER_TYPES = {
    "P": "Individual",
    "C": "Company",
    "H": "Hindu Undivided Family",
    "F": "Firm / LLP",
    "A": "Association of Persons",
    "T": "Trust",
    "B": "Body of Individuals",
    "L": "Local authority",
    "J": "Artificial juridical person",
    "G": "Government",
}
PAN_RE = re.compile(r"^[A-Z]{5}[0-9]{4}[A-Z]$")
# Characters OCR commonly confuses, fixed by position: where a PAN must have a letter, and where a digit.
TO_LETTER = {"0": "O", "1": "I", "2": "Z", "5": "S", "6": "G", "8": "B"}
TO_DIGIT = {"O": "0", "D": "0", "Q": "0", "I": "1", "L": "1", "Z": "2", "S": "5", "G": "6", "B": "8", "T": "7"}
LOW_CONFIDENCE = 0.90
HEADER_WORDS = {
    "INCOME", "TAX", "DEPARTMENT", "GOVT", "GOVERNMENT", "OF", "INDIA", "PERMANENT", "ACCOUNT", "NUMBER", "CARD",
    "SIGNATURE", "DATE", "BIRTH", "NAME", "FATHER", "FATHERS", "MOTHER", "MOTHERS", "E-PAN", "EPAN",
}  # fmt: skip


@dataclass
class OcrLine:
    text: str
    score: float  # 0–1, how sure the OCR is of this line
    top: float  # vertical position on the card, for reading order
    left: float = 0.0
    right: float = 0.0  # with left: which column of the page the line is in


@dataclass
class PanField:
    value: str | None
    confidence: float  # 0–1
    check: bool  # True: the admin should look at this one closely
    note: str | None = None


@dataclass
class PanDetails:
    pan: PanField
    name: PanField
    father_name: PanField
    dob: PanField
    holder_type: str | None
    warnings: list[str]
    lines: list[str]  # everything the OCR read, so the admin can see what it saw


# --- OCR engine -------------------------------------------------------------------------------------------------

_engine = None
_engine_lock = threading.Lock()
_ocr_slots = threading.BoundedSemaphore(2)  # OCR is CPU-heavy; don't let a burst of uploads swamp the server


def rapidocr_read(img, upright: bool = False) -> list[OcrLine]:
    """upright: the image is known to be the right way up (a straightened card), so the rotation check is skipped."""
    global _engine
    import numpy as np

    with _engine_lock:
        if _engine is None:  # loaded on first use (~1 s, ~150 MB), not when the API starts
            from rapidocr import RapidOCR

            _engine = RapidOCR()
    with _ocr_slots:
        out = _engine(np.asarray(img), use_cls=not upright)
    if out.txts is None:
        return []
    lines = []
    for text, score, box in zip(out.txts, out.scores, out.boxes, strict=False):
        ys = [p[1] for p in box]
        xs = [p[0] for p in box]
        lines.append(OcrLine(str(text), float(score), float(sum(ys) / len(ys)), float(min(xs)), float(max(xs))))
    return lines


def get_ocr():
    """FastAPI dependency (tests swap in a fake): returns a function photo -> OCR lines."""
    return rapidocr_read


# --- Reading the card -------------------------------------------------------------------------------------------


def _clean(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip(" :.-|")


def _latin(s: str) -> bool:
    return bool(re.search(r"[A-Za-z]", s))


def _fix_pan(candidate: str) -> str:
    out = []
    for i, ch in enumerate(candidate):
        digit_slot = 5 <= i <= 8
        out.append(TO_DIGIT.get(ch, ch) if digit_slot else TO_LETTER.get(ch, ch))
    return "".join(out)


def find_pan(lines: list[OcrLine]) -> PanField:
    best: PanField | None = None
    for line in lines:
        compact = re.sub(r"[^A-Z0-9]", "", line.text.upper())
        for i in range(len(compact) - 9):
            raw = compact[i : i + 10]
            fixed = _fix_pan(raw)
            if not PAN_RE.match(fixed):
                continue
            corrected = fixed != raw
            # A clean read on its own line beats one picked out of the middle of other text.
            confidence = line.score * (0.85 if corrected else 1.0) * (1.0 if len(compact) <= 12 else 0.9)
            field = PanField(
                fixed,
                round(confidence, 2),
                corrected or confidence < LOW_CONFIDENCE,
                "Some characters were corrected (e.g. O→0); check against the card." if corrected else None,
            )
            if best is None or field.confidence > best.confidence:
                best = field
    return best or PanField(None, 0.0, True, "PAN number not found. Type it from the card.")


def _fix_digits(s: str) -> str:
    return "".join(TO_DIGIT.get(ch, ch) for ch in s)


def find_dob(lines: list[OcrLine]) -> PanField:
    for line in lines:
        d_ = r"[0-9ODQILSZBGT]"  # a digit, or a letter OCR often reads in place of one
        found = re.search(rf"({d_}{{2}})\s*[/\-.]\s*({d_}{{2}})\s*[/\-.]\s*({d_}{{4}})", line.text.upper())
        if not found:
            continue
        m = re.match(r"(\d+)/(\d+)/(\d+)", "/".join(_fix_digits(g) for g in found.groups()))
        try:
            d = date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
        except ValueError:
            continue
        if not (1900 <= d.year <= datetime.now().year):
            continue
        return PanField(d.strftime("%d-%m-%Y"), round(line.score, 2), line.score < LOW_CONFIDENCE)
    return PanField(None, 0.0, True, "Date of birth not found. Type it from the card.")


def _is_name(text: str) -> bool:
    """A line that could be a person's name: Latin letters (plus spaces, dots), not a printed heading."""
    t = _clean(text)
    if not re.fullmatch(r"[A-Za-z][A-Za-z .']{1,60}", t):
        return False
    words = {w.replace("'", "").strip(".").upper() for w in t.split()}
    return not words <= HEADER_WORDS and not (words & {"INCOME", "DEPARTMENT", "PERMANENT", "GOVT", "SIGNATURE"})


def _value_after(lines: list[OcrLine], label_index: int) -> OcrLine | None:
    for line in lines[label_index + 1 : label_index + 4]:
        if _is_name(line.text):
            return line
    return None


def find_names(lines: list[OcrLine]) -> tuple[PanField, PanField]:
    name = father = None
    # New cards (2017+): "Name" / "Father's Name" labels, each with the value on the line below.
    for i, line in enumerate(lines):
        label = line.text.lower()
        if not _latin(label) or len(label) > 40:
            continue
        if ("father" in label or "पिता" in label) and father is None:
            father = _value_after(lines, i)
        elif re.search(r"\bname\b", label) and "account" not in label and name is None:
            name = _value_after(lines, i)
    # Old cards: no labels. Name, then father's name, are the first name-like lines under the heading.
    if name is None or father is None:
        candidates = [ln for ln in lines if _is_name(ln.text) and ln not in (name, father)]
        if name is None and candidates:
            name = candidates.pop(0)
        if father is None and candidates:
            father = candidates.pop(0)

    def as_field(line: OcrLine | None, what: str) -> PanField:
        if line is None:
            return PanField(None, 0.0, True, f"{what} not found. Type it from the card.")
        return PanField(_clean(line.text).upper(), round(line.score, 2), line.score < LOW_CONFIDENCE)

    return as_field(name, "Name"), as_field(father, "Father's name")


def check_pan(pan: str, name: str | None) -> tuple[str | None, list[str]]:
    """The checks that can be made without asking the Income Tax Department. Returns (holder type, warnings)."""
    warnings = []
    if not PAN_RE.match(pan):
        return None, ["The PAN must be 5 letters, 4 digits and 1 letter (e.g. ABCPK1234F)."]
    holder = HOLDER_TYPES.get(pan[3])
    if holder is None:
        warnings.append(f"The 4th letter '{pan[3]}' is not a valid PAN holder type.")
    elif pan[3] != "P":
        warnings.append(f"This PAN belongs to a {holder}, not an individual person.")
    if name and pan[3] == "P":
        # The 5th letter is the holder's surname initial. Surnames come first or last depending on the region,
        # so accept any word of the name.
        initials = {w[0] for w in re.findall(r"[A-Z]+", name.upper())}
        if pan[4] not in initials:
            warnings.append(f"The 5th letter '{pan[4]}' should be the first letter of the holder's surname.")
    return holder, warnings


def read_pan(lines: list[OcrLine]) -> PanDetails:
    lines = sorted(lines, key=lambda ln: (round(ln.top / 12), ln.left))  # reading order, top to bottom
    pan = find_pan(lines)
    dob = find_dob(lines)
    # The PAN line itself can look like a name to the name finder; leave it out.
    name_lines = [ln for ln in lines if not (pan.value and pan.value in re.sub(r"\W", "", ln.text.upper()))]
    name, father = find_names(name_lines)
    holder, warnings = check_pan(pan.value, name.value) if pan.value else (None, [])
    if not lines:
        warnings.append("No text could be read. Take the photo again in good light, flat and in focus.")
    return PanDetails(pan, name, father, dob, holder, warnings, [ln.text for ln in lines])
