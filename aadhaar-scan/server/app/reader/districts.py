"""The district in an Aadhaar address.

Most cards don't label it: the address simply ends "…, Village, Mandal, District, State - PIN" (UIDAI's order). So the
district is, in order of trust:
1. after a "District:" / "Dist." label ("Sub District:" is the mandal, not the district);
2. a part of the address that is a known Andhra Pradesh / Telangana district (current names from LGD, and the older
   names still printed on cards made before the 2016 and 2022 splits), allowing a letter or two misread;
3. the part just before the state.
The district is returned as printed on the card (old cards keep old district names): it is what the card says.
"""

import re

# Current districts (LGD, 2026) and older names and spellings still printed on cards.
KNOWN = [
    # Andhra Pradesh
    "Alluri Sitharama Raju", "Anakapalli", "Ananthapuramu", "Anantapur", "Ananthapur", "Annamayya", "Bapatla",
    "Chittoor", "Dr. B.R. Ambedkar Konaseema", "Konaseema", "East Godavari", "Eluru", "Guntur", "Kakinada", "Krishna",
    "Kurnool", "Markapuram", "Nandyal", "NTR", "Palnadu", "Parvathipuram Manyam", "Polavaram", "Prakasam",
    "Sri Potti Sriramulu Nellore", "SPSR Nellore", "Nellore", "Sri Sathya Sai", "Srikakulam", "Tirupati",
    "Visakhapatnam", "Vishakhapatnam", "Vizianagaram", "West Godavari", "YSR Kadapa", "Y.S.R.", "Kadapa", "Cuddapah",
    # Telangana
    "Adilabad", "Bhadradri Kothagudem", "Kothagudem", "Hanumakonda", "Hanamkonda", "Hyderabad", "Jagtial", "Jagitial",
    "Jangaon", "Jayashankar Bhupalpally", "Bhupalpally", "Jogulamba Gadwal", "Gadwal", "Kamareddy", "Karimnagar",
    "Khammam", "Kumuram Bheem Asifabad", "Komaram Bheem", "Asifabad", "Mahabubabad", "Mahabubnagar", "Mahbubnagar",
    "Mancherial", "Medak", "Medchal Malkajgiri", "Medchal", "Mulugu", "Nagarkurnool", "Nalgonda", "Narayanpet",
    "Nirmal", "Nizamabad", "Peddapalli", "Rajanna Sircilla", "Sircilla", "Ranga Reddy", "Rangareddy", "Rangareddi",
    "Sangareddy", "Siddipet", "Suryapet", "Vikarabad", "Wanaparthy", "Warangal", "Warangal Urban", "Warangal Rural",
    "Yadadri Bhuvanagiri", "Bhuvanagiri",
]  # fmt: skip

_LABEL = re.compile(r"(?<![A-Za-z])(?<!SUB )(?<!SUB-)(?<!SUB)DIST(?:RICT)?\s*[:.\-]?\s*([A-Za-z][A-Za-z .]*?)\s*(?:,|-|\d|$)", re.I)
_PREFIX = re.compile(r"^(?:VTC|PO|P\.O\.?|SUB[\s-]?DIST(?:RICT)?|DIST(?:RICT)?|MANDAL|TALUK|TEHSIL)\s*[:.\-]?\s*", re.I)
_SUFFIX = re.compile(r"\s*\(?\s*(?:DIST(?:RICT)?|DT)\.?\s*\)?\s*$", re.I)  # "Guntur Dist", "Guntur (Dt.)"


def _key(s: str) -> str:
    return re.sub(r"[^A-Z]", "", s.upper())


_KNOWN = {_key(name): name for name in KNOWN}


def _edits(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def _known(part: str) -> str | None:
    """The part as a known district, read the way the card spells it (small OCR slips corrected)."""
    k = _key(_SUFFIX.sub("", _PREFIX.sub("", part)))
    if len(k) < 3:
        return None
    if k in _KNOWN:
        return _KNOWN[k]
    if len(k) >= 6:
        best = min(_KNOWN, key=lambda known: _edits(k, known))
        if _edits(k, best) <= (1 if len(k) < 9 else 2):
            return _KNOWN[best]
    return None


def find_district(address: str, state: str | None) -> str | None:
    if not address:
        return None
    m = _LABEL.search(address)
    if m and len(m.group(1).strip()) >= 3:
        return _known(m.group(1)) or m.group(1).strip(" .").title()

    # Only what comes before the state (or the pincode): the district is never after it.
    upper = address.upper()
    end = upper.find(state.upper()) if state and state.upper() in upper else len(address)
    head = re.split(r"(?<!\d)[1-9]\d{5}(?!\d)", address[:end])[0]
    parts = [p.strip(" .-:") for p in re.split(r"[,\n]", head) if p.strip(" .-:")]

    for part in reversed(parts):  # nearest the state first
        found = _known(part)
        if found:
            return found

    if state and parts:
        last = _PREFIX.sub("", parts[-1]).strip(" .-:")
        if re.fullmatch(r"[A-Za-z][A-Za-z .]{2,40}", last):
            return last.title()
    return None
