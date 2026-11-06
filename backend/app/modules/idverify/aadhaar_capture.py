"""Pieces for reading a photographed Aadhaar side: photo quality (why a detail couldn't be read), which side the
photo shows, and the printed address on the back. The reading pipeline itself is aadhaar_scan.py.
"""

import re
from dataclasses import dataclass

from app.modules.idverify.pan import LOW_CONFIDENCE, OcrLine, PanField

# --- Photo quality (explains WHY a field couldn't be read) ------------------------------------------------------


@dataclass
class Quality:
    brightness: float  # 0 (black) – 255 (white), mean of the photo
    sharpness: float  # variance of the Laplacian on a 1200 px copy: low = blurry
    glare: float  # share of burnt-out (pure white) pixels


DARK = 75
BLURRY = 45
GLARE = 0.04


def measure(img) -> Quality:
    import cv2
    import numpy as np

    gray = np.asarray(img.convert("L"))
    h, w = gray.shape
    scale = 1200 / max(h, w)
    if scale < 1:
        gray = cv2.resize(gray, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    return Quality(
        brightness=float(gray.mean()),
        sharpness=float(cv2.Laplacian(gray, cv2.CV_64F).var()),
        glare=float((gray >= 252).mean()),
    )


def tips(q: Quality) -> list[str]:
    out = []
    if q.brightness < DARK:
        out.append("Too dark: move to brighter light, or turn on the flash.")
    if q.sharpness < BLURRY:
        out.append("The photo is blurry: hold the phone still and let it focus before capturing.")
    if q.glare > GLARE and q.brightness < 225:  # a white printout is bright everywhere; glare is bright patches
        out.append("Glare on the card: tilt it slightly away from the light.")
    if not out:
        out.append("Fill the frame with the card, keep it flat, and make sure all four corners are inside.")
    return out


# --- Which side is this? ----------------------------------------------------------------------------------------

_FRONT_SIGNS = re.compile(r"DOB|BIRTH|जन्म|\bMALE\b|FEMALE|TRANSGENDER|YEAR OF BIRTH")
_BACK_SIGNS = re.compile(r"ADDRESS|पता|UIDAI\.GOV|HELP@|1947|P\.?O\.? BOX|WWW\.")


def detect_side(lines: list[OcrLine]) -> str | None:
    text = "\n".join(ln.text.upper() for ln in lines)
    front = len(_FRONT_SIGNS.findall(text))
    back = len(_BACK_SIGNS.findall(text))
    if front == back:
        return None
    return "front" if front > back else "back"


# --- Is this an Aadhaar card at all? ----------------------------------------------------------------------------

# Printed only on Aadhaar (either side); OCR often drops or doubles a letter of "Aadhaar".
_AADHAAR_SIGNS = re.compile(
    r"A{1,2}D{1,2}H{1,2}A{1,2}R|आधार|UIDAI|UNIQUE\s*IDENTIFICATION|विशिष्ट\s*पहचान|\bVID\b|HELP@|\b1947\b|"
    r"[X*]{4}\s?[X*]{4}\s?\d{4}"  # a masked Aadhaar number
)
_GOVT_OF_INDIA = re.compile(r"GOVERNMENT\s*OF\s*INDIA|भारत\s*सरकार")
# Other cards people tend to hand over instead, by what's printed on them.
_OTHER_CARDS: list[tuple[str, re.Pattern]] = [
    ("PAN card", re.compile(r"INCOME\s*TAX|PERMANENT\s*ACCOUNT|आयकर")),
    ("voter ID", re.compile(r"ELECTION\s*COMMISSION|ELECTOR|\bEPIC\b|निर्वाचन")),
    ("driving licence", re.compile(r"DRIVING\s*LICEN|TRANSPORT\s*DEP|LICENCE\s*NO|\bDL\s*NO")),
    ("passport", re.compile(r"PASSPORT|REPUBLIC\s*OF\s*INDIA|P<IND")),
    ("ration card", re.compile(r"RATION|CIVIL\s*SUPPLIES")),
    ("bank card", re.compile(r"DEBIT|CREDIT\s*CARD|VALID\s*THRU|RUPAY|MASTERCARD|\bVISA\b")),
]
MIN_LINES_TO_JUDGE = 4  # with less text than this the photo is just unreadable, not the wrong card


def other_card(lines: list[str], number_valid: bool) -> str | None:
    """None when this can be an Aadhaar card; otherwise what it looks like instead ("PAN card"), or "" when it's
    simply not an Aadhaar card. A blurry Aadhaar is never called the wrong card: that's left to the retake reasons."""
    text = "\n".join(ln.upper() for ln in lines)
    if number_valid or _AADHAAR_SIGNS.search(text):
        return None
    kind = next((name for name, signs in _OTHER_CARDS if signs.search(text)), None)
    if kind:
        return kind
    if _GOVT_OF_INDIA.search(text) or len([ln for ln in lines if ln.strip()]) < MIN_LINES_TO_JUDGE:
        return None
    return ""


# --- The back: printed address ----------------------------------------------------------------------------------

_PINCODE = re.compile(r"(?<!\d)([1-9]\d{5})(?!\d)")
_NOT_ADDRESS = re.compile(
    r"UIDAI|HELP|1947|WWW|@|VID|AADHAAR|AADHAR|UNIQUE IDENTIFICATION|GOVERNMENT|\d{4}\s?\d{4}\s?\d{4}"
)


def _latin(text: str) -> bool:
    letters = re.findall(r"[A-Za-z]", text)
    return len(letters) >= 3 and len(letters) >= 0.5 * len(re.sub(r"[\s\d,.:/\-]", "", text))


@dataclass
class BackAddress:
    address: PanField
    pincode: str | None
    care_of: str | None
    district: str | None = None
    state: str | None = None


# "S/O", "D/O", "W/O", "C/O" as OCR tends to read them: S/0, SIO, S1O, 5/O, S|O, S/O:, "S /O"
_RELATION = r"(?<![A-Za-z])(?:S|D|W|C|5)\s*[/|I1l]\s*[O0](?![A-Za-z])\s*[:.\-]?"
_RELATION_ONLY = re.compile(rf"^\s*{_RELATION}\s*$", re.I)
_CARE_OF = re.compile(rf"^\s*{_RELATION}\s*([A-Za-z][A-Za-z .']+?)\s*(?:,|$)", re.I)
STATES = [
    "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
    "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
    "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
    "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands", "Chandigarh",
    "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
]  # fmt: skip


def read_address(lines: list[OcrLine]) -> BackAddress:
    """The English address block: from the "Address" label down to the line with the pincode.

    It starts with the relation ("S/O: Father's Name,"), which goes into the father's name, not the address.
    """
    start = next((i for i, ln in enumerate(lines) if re.search(r"ADDRESS", ln.text.upper())), None)
    pin_at = next((i for i, ln in enumerate(lines) if (start is None or i >= start) and _PINCODE.search(ln.text)), None)
    if pin_at is None:
        return BackAddress(PanField(None, 0.0, True, "Address not found."), None, None)
    first = start if start is not None else max(0, pin_at - 5)
    block = [
        ln
        for ln in lines[first : pin_at + 1]
        # A lone "S/O:" is too short to look like text but starts the address: keep it.
        if (_latin(ln.text) or _RELATION_ONLY.match(re.sub(r"(?i)^\s*address\s*[:\-]?", "", ln.text)))
        and not _NOT_ADDRESS.search(ln.text.upper())
    ] or [lines[pin_at]]
    # The label line may carry the first part of the address: "Address: S/O Ravi, 4-12 ..."
    parts = [re.sub(r"^\s*ADDRESS\s*[:\-]?\s*", "", ln.text, flags=re.I).strip(" ,") for ln in block]
    # A line break is just where the card ran out of width: the address carries its own commas.
    joined = " ".join(p for p in parts if p)
    text = re.sub(r"\s*,\s*", ", ", joined)
    text = re.sub(r",\s*,", ",", text).strip(" ,")
    care_of = None
    m = _CARE_OF.match(text)
    if m:
        care_of = re.sub(r"\s+", " ", m.group(1)).strip(" .")
        text = text[m.end() :].strip(" ,")  # the address itself, without "S/O: Name,"
    upper = text.upper()
    state = next((s for s in STATES if s.upper() in upper), None)
    dist = re.search(r"\bDIST(?:RICT)?\s*[:.\-]?\s*([A-Za-z][A-Za-z .]+?)\s*(?:,|-|$)", text, re.I)
    score = min(ln.score for ln in block)
    return BackAddress(
        PanField(text or None, round(score, 2), score < LOW_CONFIDENCE), _PINCODE.search(lines[pin_at].text).group(1),
        care_of, dist.group(1).strip().title() if dist else None, state,
    )  # fmt: skip
