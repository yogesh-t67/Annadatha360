"""Import farmer lists from Excel (Kisan Sabha card lists and similar), with a preview before anything is saved.

The sheet may hold several villages one under the other: a title row ("Viravada Gramam(Nagaapparao)" = village and
its coordinator), a header row (S.NO, Card serial number, Name, Phone number, Aadhar number, ...) and the farmers.
Columns are found by their header words, so their order doesn't matter. Villages are matched to the government list
(LGD) inside the district the admin picked. Farmers already in Annadata (same card number or phone) are updated.
"""

import difflib
import hashlib
import hmac
import io
import re
from collections import Counter
from dataclasses import dataclass, field

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.crypto import encrypt
from app.core.errors import AppError
from app.core.i18n import resolve
from app.models import Crop, Farmer
from app.modules.farmers_admin.models import FarmerImport, VillageContact
from app.modules.places.router import _data as places_data
from app.modules.vendors.rules import DISTRICT_CODES
from app.schemas.common import normalize_indian_mobile

MAX_ROWS = 5000
# Placeholder in farmers.phone for a farmer imported without a usable phone: can never match a login (+91…).
NO_LOGIN_PREFIX = "nl"

# Header words → our field. Checked in this order (so "village name" is the village, not the farmer's name).
COLUMNS: list[tuple[str, tuple[str, ...]]] = [
    ("sno", ("s.no", "sno", "s no", "sl.no", "serial no")),
    ("card", ("card",)),
    ("village", ("village",)),
    ("company", ("pesticide", "company")),
    ("phone", ("phone", "mobile", "cell", "ph number", "ph no", "ph.no", "ph. no", "contact")),
    ("aadhaar", ("aadhar", "aadhaar", "adhar", "uid")),
    ("problems", ("feedback", "problem", "issue", "remarks")),
    ("crop", ("crop",)),
    ("family", ("family",)),
    ("name", ("name",)),
]

# Telugu / English crop words in farmer lists → our crop codes (besides each crop's own names).
CROP_WORDS = {
    "కందులు": "red_gram", "కంది": "red_gram", "పెసలు": "green_gram", "పెసర": "green_gram",
    "మినుములు": "black_gram", "మినుము": "black_gram", "rice": "paddy", "వరి": "paddy",
    "vegetable": "vegetables", "flower": "flowers", "lime": "lemon", "mosambi": "sweet_lime",
    "pepper": "black_pepper", "arecanut": "arecanut", "areca": "arecanut",
}  # fmt: skip

VILLAGE_NOISE = re.compile(r"\b(gramam|grama|village|vill|\(v\)|v)\b")


def _norm(s: str | None) -> str:
    return re.sub(r"[^a-z]", "", VILLAGE_NOISE.sub("", (s or "").lower()))


def _text(v) -> str | None:
    if v is None:
        return None
    s = str(v).strip()
    if isinstance(v, float) and v.is_integer():
        s = str(int(v))
    return None if s in ("", "-", "--", "NA", "N/A", "na", "nil") else s


# ---------- Aadhaar ----------

# Verhoeff tables (multiplication and permutation)
_D = [[int(c) for c in row] for row in (
    "0123456789", "1234067895", "2340178956", "3401289567", "4012395678",
    "5987604321", "6598710432", "7659821043", "8765932104", "9876543210",
)]  # fmt: skip
_P = [[int(c) for c in row] for row in (
    "0123456789", "1576283094", "5803796142", "8916043527", "9458270163", "4289136057", "2793801654", "7046913258",
)]  # fmt: skip


def aadhaar_valid(digits: str) -> bool:
    """Every real Aadhaar number passes this check digit (Verhoeff) and doesn't start with 0 or 1."""
    if len(digits) != 12 or digits[0] in "01":
        return False
    c = 0
    for i, ch in enumerate(reversed(digits)):
        c = _D[c][_P[i % 8][int(ch)]]
    return c == 0


def aadhaar_hash(digits: str) -> str:
    return hmac.new(get_settings().jwt_secret.encode(), f"aadhaar:{digits}".encode(), hashlib.sha256).hexdigest()


# ---------- reading the sheet ----------


@dataclass
class Block:
    title: str | None
    village_hint: str | None  # from the title row
    coordinator_name: str | None
    coordinator_phone: str | None


@dataclass
class RawRow:
    sheet_row: int
    block: Block
    values: dict[str, str | None]


def _parse_title(title: str) -> Block:
    m = re.match(r"^(.*?)\s*\((.*)\)\s*$", title)
    village, who = (m.group(1), m.group(2)) if m else (title, None)
    phone = name = None
    if who:
        digits = re.sub(r"\D", "", who)
        if len(digits) >= 10:
            try:
                phone = normalize_indian_mobile(digits)
            except ValueError:
                phone = None
            rest = re.sub(r"[\d+\-\s]+", " ", who).strip(" ,-")
            name = rest or None
        else:
            name = who.strip() or None
    return Block(title=title.strip(), village_hint=village.strip() or None, coordinator_name=name,
                 coordinator_phone=phone)  # fmt: skip


def _header_map(cells: list) -> dict[int, str] | None:
    found: dict[int, str] = {}
    for i, cell in enumerate(cells):
        text = str(cell).strip().lower() if cell is not None else ""
        if not text:
            continue
        for key, words in COLUMNS:
            if key not in found.values() and any(w in text for w in words):
                found[i] = key
                break
    keys = set(found.values())
    return found if {"name", "phone"} <= keys or len(keys) >= 4 else None


def read_sheet(data: bytes) -> list[RawRow]:
    try:
        import openpyxl

        wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except Exception as exc:
        raise AppError(422, "not_excel", "Upload an Excel file (.xlsx)") from exc
    out: list[RawRow] = []
    for ws in wb.worksheets:
        header: dict[int, str] | None = None
        block = Block(None, None, None, None)
        for n, cells in enumerate(ws.iter_rows(values_only=True), start=1):
            cells = list(cells)
            filled = [c for c in cells if _text(c) is not None]
            if not filled:
                continue
            first = _text(cells[0]) if cells else None
            if len(filled) == 1 and first is not None and header is not None and not first.isdigit():
                block = _parse_title(first)  # a new village block
                continue
            maybe_header = _header_map(cells)
            if maybe_header:
                header = maybe_header
                continue
            if header is None:
                if len(filled) == 1 and first is not None:
                    block = _parse_title(first)
                continue
            values = {key: _text(cells[i]) if i < len(cells) else None for i, key in header.items()}
            out.append(RawRow(sheet_row=n, block=block, values=values))
            if len(out) > MAX_ROWS:
                raise AppError(422, "too_many_rows", f"At most {MAX_ROWS} farmers per file")
    if not out:
        raise AppError(422, "no_rows", "No farmer rows found. The sheet needs a header row with Name and Phone.")
    return out


# ---------- the plan (preview) ----------


class ImportRowOut(BaseModel):
    row: int  # row number in the sheet
    block: str | None
    card_number: str | None
    name: str | None
    phone: str | None
    aadhaar: str | None
    aadhaar_valid: bool | None
    crop: str | None
    crop_code: str | None
    family_members: int | None
    village_input: str | None
    village: str | None
    mandal: str | None
    problems: str | None
    pesticide_company: str | None
    status: str  # new | update | no_login (saved, no app login yet) | error | skip
    phone_note: str | None = None
    messages: list[str]
    farmer_id: int | None


class VillageBlockOut(BaseModel):
    title: str | None
    village: str | None
    mandal: str | None
    coordinator_name: str | None
    coordinator_phone: str | None
    rows: int


class ImportPreview(BaseModel):
    district: str
    rows: list[ImportRowOut]
    villages: list[VillageBlockOut]
    summary: dict[str, int]  # new, update, error, skip, warnings
    import_id: int | None = None  # set once saved


@dataclass
class _Village:
    code: int
    name: str
    mandal: str


@dataclass
class Plan:
    district_code: str
    district: str
    state: str
    rows: list[ImportRowOut]
    blocks: list[tuple[Block, _Village | None, int]]
    extra: dict[int, dict] = field(default_factory=dict)  # row → values only needed when saving


def _villages(district_code: str) -> list[_Village]:
    mandals, villages = places_data()
    return [
        _Village(code=v.code, name=v.name, mandal=m.name)
        for m in mandals.get(district_code, [])
        for v in villages.get(m.code, [])
    ]


def _match_village(text: str | None, options: list[_Village], by_norm: dict[str, list[_Village]]) -> tuple:
    """(village or None, message or None)"""
    key = _norm(text)
    if not key:
        return None, None
    exact = by_norm.get(key, [])
    if len(exact) == 1:
        return exact[0], None
    if len(exact) > 1:
        return None, f"'{text}' is in more than one mandal ({', '.join(v.mandal for v in exact)})"
    close = difflib.get_close_matches(key, list(by_norm), n=2, cutoff=0.85)
    if close and len(by_norm[close[0]]) == 1:
        return by_norm[close[0]][0], None
    return None, f"Village '{text}' not found in this district"


def _crop_lookup(db: Session) -> dict[str, tuple[str, str]]:
    """word → (code, English name)"""
    out: dict[str, tuple[str, str]] = {}
    for c in db.scalars(select(Crop)):
        en = resolve(c.name, "en")
        for word in {c.code, en, resolve(c.name, "te")}:
            out[word.strip().lower()] = (c.code, en)
    names = {code: en for code, en in out.values()}
    for word, code in CROP_WORDS.items():
        if code in names:
            out.setdefault(word.lower(), (code, names[code]))
    return out


def make_plan(db: Session, data: bytes, district_code: str) -> Plan:
    if district_code not in DISTRICT_CODES:
        raise AppError(422, "unknown_district", "Choose the district these farmers are in")
    district, state = DISTRICT_CODES[district_code]
    raw = read_sheet(data)
    options = _villages(district_code)
    by_norm: dict[str, list[_Village]] = {}
    for v in options:
        by_norm.setdefault(_norm(v.name), []).append(v)
    crops = _crop_lookup(db)

    phones_seen: dict[str, int] = {}
    names_by_row: dict[int, str | None] = {}
    cards_seen: dict[str, int] = {}
    aadhaar_seen: dict[str, int] = {}
    rows: list[ImportRowOut] = []
    extra: dict[int, dict] = {}
    block_villages: dict[int, list[_Village]] = {}
    block_list: list[Block] = []

    for r in raw:
        v = r.values
        msgs: list[str] = []
        status = "new"
        if r.block not in block_list:
            block_list.append(r.block)
        bi = block_list.index(r.block)

        name, card = v.get("name"), v.get("card")
        phone_raw, aadhaar_raw = v.get("phone"), v.get("aadhaar")
        if not name and not phone_raw and not aadhaar_raw:
            rows.append(ImportRowOut(row=r.sheet_row, block=r.block.title, card_number=card, name=None, phone=None,
                                     aadhaar=None, aadhaar_valid=None, crop=None, crop_code=None, family_members=None,
                                     village_input=v.get("village"), village=None, mandal=None, problems=None,
                                     pesticide_company=None, status="skip", messages=["Empty card: no details yet"],
                                     farmer_id=None))  # fmt: skip
            continue

        # A phone that can't be this farmer's login: the farmer is still imported, without a login for now.
        phone, phone_note = None, None
        if not phone_raw:
            phone_note = "No phone number in the list"
        else:
            try:
                phone = normalize_indian_mobile(phone_raw)
            except ValueError:
                phone_note = f"Phone '{phone_raw}' in the list is not a valid 10-digit mobile number"
        if phone:
            if phone in phones_seen:
                first = phones_seen[phone]
                phone_note = f"Shares phone {phone} with {names_by_row.get(first) or 'row ' + str(first)} (row {first})"
                phone = None
            else:
                phones_seen[phone] = r.sheet_row
                names_by_row[r.sheet_row] = name
        if phone_note:
            msgs.append(phone_note + ": imported without app login until the number is fixed")
            status = "no_login"
        if card:
            if card in cards_seen:
                msgs.append(f"Same card number as row {cards_seen[card]}")
                status = "error"
            else:
                cards_seen[card] = r.sheet_row
        if not name:
            msgs.append("No name")

        digits = re.sub(r"\D", "", aadhaar_raw or "")
        aadhaar, valid = None, None
        if digits:
            if len(digits) == 12:
                aadhaar, valid = digits, aadhaar_valid(digits)
                if not valid:
                    msgs.append("Aadhaar number fails the check digit (probably mistyped)")
                if digits in aadhaar_seen:
                    msgs.append(f"Same Aadhaar as row {aadhaar_seen[digits]}")
                else:
                    aadhaar_seen[digits] = r.sheet_row
            else:
                msgs.append(f"Aadhaar has {len(digits)} digits, not 12: not saved")

        crop_text = v.get("crop")
        crop_code = crop_name = None
        if crop_text:
            hit = crops.get(crop_text.strip().lower())
            if hit:
                crop_code, crop_name = hit
            else:
                msgs.append(f"Crop '{crop_text}' isn't in the crop list: not saved")

        family = None
        if v.get("family"):
            try:
                family = int(float(v["family"]))
                if not 1 <= family <= 30:
                    msgs.append(f"Family members '{v['family']}' looks wrong: not saved")
                    family = None
            except ValueError:
                msgs.append(f"Family members '{v['family']}' is not a number")

        village_text = v.get("village") or r.block.village_hint
        village, vmsg = _match_village(village_text, options, by_norm)
        if village is None and r.block.village_hint and village_text != r.block.village_hint:
            village, _ = _match_village(r.block.village_hint, options, by_norm)
            if village is not None:  # the row's village is unknown: the list's title says which village it is
                vmsg = f"{vmsg}; used the list's village {village.name}"
        if vmsg:
            msgs.append(vmsg if village else vmsg + " (saved as typed)")
        if village:
            block_villages.setdefault(bi, []).append(village)

        existing = None
        if status == "no_login" and card:
            existing = db.scalar(select(Farmer).where(Farmer.card_number == card))  # imported before
        if status not in ("error", "no_login"):
            by_card = db.scalar(select(Farmer).where(Farmer.card_number == card)) if card else None
            by_phone = db.scalar(select(Farmer).where(Farmer.phone == phone)) if phone else None
            if by_card and by_phone and by_card.id != by_phone.id:
                msgs.append("This card number and this phone belong to two different farmers already")
                status = "error"
            else:
                existing = by_card or by_phone
                if existing is not None:
                    status = "update"

        rows.append(
            ImportRowOut(
                row=r.sheet_row,
                block=r.block.title,
                card_number=card,
                name=name,
                phone=phone or phone_raw,
                phone_note=phone_note,
                aadhaar=aadhaar or (digits or None),
                aadhaar_valid=valid,
                crop=crop_name or crop_text,
                crop_code=crop_code,
                family_members=family,
                village_input=village_text,
                village=village.name if village else village_text,
                mandal=village.mandal if village else None,
                problems=v.get("problems"),
                pesticide_company=v.get("company"),
                status=status,
                messages=msgs,
                farmer_id=existing.id if existing else None,
            )  # fmt: skip
        )
        extra[r.sheet_row] = {"village_code": village.code if village else None, "aadhaar": aadhaar}

    blocks = []
    for bi, b in enumerate(block_list):
        found = block_villages.get(bi, [])
        common = Counter((v.code, v.name, v.mandal) for v in found).most_common(1)
        village = _Village(*common[0][0]) if common else None
        blocks.append((b, village, sum(1 for r in raw if r.block is b)))
    return Plan(district_code, district, state, rows, blocks, extra)


def preview(plan: Plan) -> ImportPreview:
    c = Counter(r.status for r in plan.rows)
    return ImportPreview(
        district=plan.district,
        rows=plan.rows,
        villages=[
            VillageBlockOut(
                title=b.title,
                village=v.name if v else b.village_hint,
                mandal=v.mandal if v else None,
                coordinator_name=b.coordinator_name,
                coordinator_phone=b.coordinator_phone,
                rows=n,
            )  # fmt: skip
            for b, v, n in plan.blocks
        ],
        summary={
            "new": c["new"],
            "update": c["update"],
            "no_login": c["no_login"],
            "error": c["error"],
            "skip": c["skip"],
            "warnings": sum(1 for r in plan.rows if r.status in ("new", "update") and r.messages),
        },
    )


# ---------- saving ----------


def apply(db: Session, plan: Plan, filename: str, user_id: int) -> FarmerImport:
    imp = FarmerImport(filename=filename[:200], district_code=plan.district_code, uploaded_by_id=user_id,
                       rows=len(plan.rows))  # fmt: skip
    db.add(imp)
    db.flush()
    created = updated = 0
    for r in plan.rows:
        if r.status not in ("new", "update", "no_login"):
            continue
        x = plan.extra[r.row]
        f = db.get(Farmer, r.farmer_id) if r.farmer_id else None
        if f is None:
            phone = r.phone if r.status != "no_login" else f"{NO_LOGIN_PREFIX}{imp.id}-{r.row}"
            f = Farmer(phone=phone, preferred_language="te", source="import", import_id=imp.id)
            db.add(f)
            created += 1
        else:
            updated += 1
        if r.status == "no_login" and f.phone.startswith(NO_LOGIN_PREFIX):
            f.phone_note = r.phone_note
        if r.name:
            f.name = r.name[:120]
        f.state, f.district = plan.state, plan.district
        if r.mandal:
            f.mandal = r.mandal
        if r.village:
            f.village = r.village[:120]
        if x["village_code"]:
            f.village_code = x["village_code"]
        if r.crop_code:
            f.primary_crop_code = r.crop_code
        if r.card_number:
            f.card_number = r.card_number[:40]
        if r.family_members:
            f.family_members = r.family_members
        if r.problems:
            f.problems = r.problems
        if r.pesticide_company:
            f.pesticide_company = r.pesticide_company[:160]
        if x["aadhaar"]:
            f.aadhaar_enc = encrypt(x["aadhaar"])
            f.aadhaar_hash = aadhaar_hash(x["aadhaar"])
            f.aadhaar_valid = r.aadhaar_valid
        db.flush()
    for b, v, _ in plan.blocks:
        if v is None or not (b.coordinator_name or b.coordinator_phone):
            continue
        c = db.scalar(
            select(VillageContact).where(
                VillageContact.district == plan.district,
                VillageContact.mandal == v.mandal,
                VillageContact.village == v.name,
            )  # fmt: skip
        )
        if c is None:
            c = VillageContact(district=plan.district, mandal=v.mandal, village=v.name)
            db.add(c)
        c.name = b.coordinator_name or c.name
        c.phone = b.coordinator_phone or c.phone
    imp.created, imp.updated = created, updated
    imp.skipped = sum(1 for r in plan.rows if r.status in ("skip", "error"))
    imp.errors = [{"row": r.row, "messages": r.messages} for r in plan.rows if r.status == "error"]
    return imp
