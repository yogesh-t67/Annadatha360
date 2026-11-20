"""The best of two readings of the same photo, field by field: the fast reader's (RapidOCR) and the accurate
reader's (PaddleOCR-VL). Neither is right every time; together they cover each other's misses.

- Number: the one that passes the Aadhaar check digit (Verhoeff); the fast reader's when both or neither do.
- Name, father's name, date of birth, gender: the fast reader's (it knows where each line sits on the card), unless
  it found nothing or wasn't sure; then the accurate reader's.
- Address: the accurate reader's (cleaner), unless it lacks the pincode or is much shorter; its pincode, district,
  state and "S/O" go with it.
Whether the photo is an Aadhaar card at all, and which side it shows, stay the fast reader's call.
"""

import re

from app.reader.aadhaar_front import check_number
from app.reader.aadhaar_scan import Scan
from app.reader.pan import LOW_CONFIDENCE, PanField

PERSON_FIELDS = ("name", "father_name", "dob", "gender")


def _valid_number(scan: Scan) -> bool:
    digits = re.sub(r"\D", "", scan.number.value or "")
    return not scan.masked and len(digits) == 12 and check_number(digits)[0]


def _better(fast: PanField | None, accurate: PanField | None) -> tuple[PanField | None, bool]:
    if accurate is None or not accurate.value:
        return fast, False
    if fast is None or not fast.value or fast.confidence < LOW_CONFIDENCE:
        return accurate, True
    return fast, False


def _words(scan: Scan) -> int:
    value = scan.address.value if scan.address else None
    return len(re.findall(r"[A-Za-z]{2,}", value or ""))


def _accurate_address_better(fast: Scan, accurate: Scan) -> bool:
    """The accurate reader's address, unless it lacks the pincode the fast one has, or is much shorter.

    Word counts alone mislead: the fast reader often turns the Telugu column into Latin junk ("o)5), 0 5S5") that
    still counts, while the accurate reader keeps the two languages apart.
    """
    if not _words(accurate):
        return False
    if bool(accurate.pincode) != bool(fast.pincode):
        return bool(accurate.pincode)
    return _words(accurate) >= 0.7 * _words(fast)


_UNREADABLE = {
    "The Aadhaar number isn't readable.": lambda s: bool(s.number.value),
    "Name isn't readable.": lambda s: bool(s.name and s.name.value),
    "Date of birth isn't readable.": lambda s: bool(s.dob and s.dob.value),
    "Gender isn't readable.": lambda s: bool(s.gender and s.gender.value),
    "The address isn't readable.": lambda s: bool(s.address and s.address.value),
    "The pincode isn't readable.": lambda s: bool(s.pincode),
}


def merge(fast: Scan, accurate: Scan | None) -> tuple[Scan, list[str]]:
    """The fast reading, improved with the accurate one. Returns it and the details the accurate reader gave."""
    if accurate is None or accurate.not_aadhaar or fast.not_aadhaar:
        return fast, []
    used: list[str] = []

    if not _valid_number(fast) and _valid_number(accurate):
        fast.number, fast.number_valid, fast.masked = accurate.number, True, False
        fast.last4 = accurate.last4 or re.sub(r"\D", "", accurate.number.value or "")[-4:]
        used.append("number")

    if fast.side == "front":
        for key in PERSON_FIELDS:
            value, took = _better(getattr(fast, key), getattr(accurate, key))
            setattr(fast, key, value)
            if took:
                used.append(key)
    elif _accurate_address_better(fast, accurate):
        fast.address, fast.pincode = accurate.address, accurate.pincode
        fast.district, fast.state = accurate.district, accurate.state
        if accurate.father_name and accurate.father_name.value:
            fast.father_name = accurate.father_name
        used += ["address", "pincode"]
    else:
        # Same address: only fill what the fast reader left empty, when both read the same pincode.
        if fast.pincode and fast.pincode == accurate.pincode:
            fast.district = fast.district or accurate.district
            fast.state = fast.state or accurate.state

    # "X isn't readable" no longer holds for what the accurate reader filled in.
    if used and fast.problems:
        fast.problems = [p for p in fast.problems if not (p in _UNREADABLE and _UNREADABLE[p](fast))]
        fast.ok = not fast.problems
        if fast.ok:
            fast.tips = []
    return fast, used


# --- When the fast reading is already enough -------------------------------------------------------------------------

_JUNK = re.compile(r"[^A-Za-z0-9\s,./\-:#&'()]")  # characters an English address doesn't have
_ODD_TOKEN = re.compile(r"^(?=.*[A-Za-z])(?=.*[^A-Za-z.'-]).{1,3}$")  # tiny mixed tokens like "o)5)" or "5S5"


def _sure(field: PanField | None) -> bool:
    return bool(field and field.value) and field.confidence >= LOW_CONFIDENCE and not field.check


def fast_is_enough(scan: Scan) -> bool:
    """True when the fast reader already got everything, cleanly: the accurate (slower) reader is then skipped.

    Strict on purpose: a clear card found in the photo, the number passing its check digit, and on the back an address
    with pincode, district and state and nothing that looks like misread Telugu. Anything doubtful → read accurately.
    """
    if scan.not_aadhaar or not scan.card_found or scan.problems:
        return False
    if scan.side == "front":
        return _valid_number(scan) and all(_sure(getattr(scan, k)) for k in ("name", "dob", "gender"))
    address = scan.address.value if scan.address else None
    if not (address and scan.pincode and scan.district and scan.state) or scan.address.confidence < LOW_CONFIDENCE:
        return False
    tokens = re.findall(r"\S+", address)
    odd = sum(1 for t in tokens if _ODD_TOKEN.match(t.strip(",.")))
    return _words(scan) >= 4 and not _JUNK.search(address) and odd == 0
