"""AgriMart products that may help with what a photo diagnosis found.

The diagnosis says what kind of problem it is (pest, disease, nutrient deficiency…) and, in English, the problem's
name and the products its advice names (`product_search`: "stem borer", "chlorantraniliprole", "zinc sulphate").
Products are picked from the right categories, for the diagnosed crop, sold in the farmer's district, and ranked by
how many of those words their name, technical name or target pests contain. Never a pesticide the rule book marks
banned or restricted. When none match a word, the category's best products for the crop are offered instead, and
the app says so ("Products for pests", not "Products for stem borer").
"""

import re
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Diagnosis, Farmer
from app.modules.catalog.models import CatalogListing
from app.modules.croprules.models import AgroProduct
from app.modules.mart import rank, service
from app.modules.vendors.models import Vendor

# Diagnosis issue category → AgriMart category filter (service._categories adds the organic ones).
CATEGORIES: dict[str, tuple[str, ...]] = {
    "pest": ("pesticides",),
    "disease": ("pesticides",),
    "weed": ("pesticides",),
    "nutrient_deficiency": ("fertilizers",),
}
# Details that say what a product is and what it's for (catalog.rules.ATTRIBUTES).
STRONG_KEYS = ("technical_name", "target_pests", "grade", "ingredients", "composition", "product_type")
MAX = 6


@dataclass
class Suggestions:
    category: str | None  # the diagnosis issue category the products are for
    matched: bool  # true: they match the problem or the advised products by name; false: the category's best
    products: list[tuple[CatalogListing, Vendor, list[str]]]  # with the words each one matched


def _words(terms: list[str]) -> list[str]:
    """The search words, lower case; a long phrase is also tried word by word ("brown planthopper" → "planthopper")."""
    out: list[str] = []
    for term in terms:
        t = re.sub(r"\s+", " ", term.lower()).strip()
        if len(t) < 3:
            continue
        out.append(t)
        out += [w for w in re.split(r"[^a-z0-9]+", t) if len(w) >= 5 and w != t]
    return list(dict.fromkeys(out))


def _blocked_names(db: Session) -> list[str]:
    """Rule-book chemicals a farmer must not be sold here: banned, or restricted to licensed use / some crops."""
    rows = db.execute(
        select(AgroProduct.name, AgroProduct.active_ingredient).where(AgroProduct.status.in_(("banned", "restricted")))
    )
    return [n.lower() for row in rows for n in row if n and len(n) >= 4]


def _text(listing: CatalogListing) -> tuple[str, str]:
    """(strong: technical name, target pests, grade…; weak: product names and brand), lower case."""
    attrs = listing.attributes or {}
    strong = " ".join(str(attrs.get(k, "")) for k in STRONG_KEYS)
    weak = " ".join([*(listing.name or {}).values(), listing.brand or ""])
    return strong.lower(), weak.lower()


def for_diagnosis(db: Session, farmer: Farmer, diagnosis: Diagnosis) -> Suggestions:
    result = diagnosis.result or {}
    category = (result.get("issue") or {}).get("category")
    if result.get("health_status") == "healthy" or category not in CATEGORIES:
        return Suggestions(category, False, [])
    district = service.district_of(farmer)
    crop = diagnosis.crop_code
    rows = [
        r
        for cat in CATEGORIES[category]
        for r in service.browse(db, category=cat, crop=crop, district=district, limit=None)
    ]
    blocked = _blocked_names(db)
    rows = [(lst, v) for lst, v in rows if not any(b in _text(lst)[0] for b in blocked)]
    if not rows:
        return Suggestions(category, False, [])

    words = _words(list(result.get("product_search") or []))
    scored = []
    for lst, v in rows:
        strong, weak = _text(lst)
        hits = [w for w in words if w in strong or w in weak]
        score = sum(3 if w in strong else 1 for w in hits)
        scored.append((score, lst, v, hits))
    ranks = rank.rank_all(db, [lst for _, lst, _, _ in scored], crop=crop)
    # Organic first among equals when the advice itself starts with organic steps.
    organic_first = any(a.get("type") == "organic" for a in (result.get("actions") or [])[:2])

    def key(row):
        score, lst, _, _ = row
        return (-score, -(organic_first and lst.category.endswith("_organic")), -ranks[lst.id].score)

    scored.sort(key=key)
    matched = [r for r in scored if r[0] > 0]
    chosen = matched or scored
    return Suggestions(category, bool(matched), [(lst, v, hits) for _, lst, v, hits in chosen[:MAX]])


# ---------- Products named in advice text (Ask answers, crop guide steps) ----------

# Crop-guide topic → AgriMart categories to look in (service._categories adds the organic ones).
TOPIC_CATEGORIES: dict[str, tuple[str, ...]] = {
    "fertilizer": ("fertilizers",),
    "pest": ("pesticides",),
    "irrigation": ("irrigation",),
}
# Words in a product's name that say nothing about what it is for: "Neem Coated Urea" must not show for neem-oil
# advice, nor "Bt Cotton Hybrid Seed" for every answer that says "cotton".
GENERIC = {
    "seed", "seeds", "hybrid", "fertiliser", "fertilizer", "coated", "neem", "paddy", "cotton", "chilli", "maize",
    "kit", "acre", "acres", "pack", "packet", "spraying", "spray", "organic", "for", "and", "with", "the", "litre",
    "battery", "complex", "straight", "crop", "crops", "plant", "plants",
    "విత్తనం", "ఎరువు", "వరి", "పత్తి", "పూత", "వేప", "కిట్", "ఎకరం", "పిచికారీ",
}  # fmt: skip
# Advice often names the nutrient, not the product: "nitrogen" means urea, "phosphorus" DAP.
HINTS = {
    "nitrogen": "urea", "నత్రజని": "urea", "యూరియా": "urea",
    "phosphorus": "dap", "phosphate": "dap", "భాస్వరం": "dap",
    "potash": "potash", "potassium": "potash", "పొటాష్": "potash",
    "zinc": "zinc", "జింక్": "zinc",
    "drip": "drip", "డ్రిప్": "drip",
}  # fmt: skip
TEXT_MAX = 3


def _terms(listing: CatalogListing) -> tuple[set[str], set[str]]:
    """(strong terms: technical name, grade, target pests…; name terms), lower case, generic words left out."""
    attrs = listing.attributes or {}
    phrases = [
        p.strip()
        for k in STRONG_KEYS
        for p in re.split(r"[,;/()]+", str(attrs.get(k, "")).lower())
        if len(p.strip()) >= 4 and not re.fullmatch(r"[\d\s.:%n]+", p.strip())
    ]
    # "Chlorantraniliprole 18.5% SC" is said as just "chlorantraniliprole": its long words count on their own.
    strong = set(phrases) | {w for p in phrases for w in re.findall(r"[a-z]{5,}", p) if w not in GENERIC}
    names = " ".join([*(listing.name or {}).values()]).lower()
    # Split on spaces and punctuation only: Telugu vowel signs aren't "word" characters to a regex.
    words = {w for w in re.split(r"[\s,()/·+&-]+", names) if len(w) >= 3 and w not in GENERIC and not w.isdigit()}
    # A fertiliser grade like 18:46:0 is a strong name for it.
    words |= {g for g in re.findall(r"\d+:\d+:\d+", names)}
    return strong, words


def _says(text: str, term: str) -> bool:
    if re.search(r"[a-z]", term):
        return re.search(rf"(?<![a-z]){re.escape(term)}(?![a-z])", text) is not None
    return term in text  # Telugu words take endings (యూరియాను), so a plain substring


def for_text(
    db: Session, farmer: Farmer, text: str, *, crop: str | None = None, topic: str | None = None
) -> Suggestions:
    """Products the advice names, for the crop, sold in the farmer's district: "top-dress with urea" → urea.
    With a guide `topic` (fertilizer, pest, irrigation) only that kind of product, and when the step names none,
    the kind's best for the crop (`matched` false). Without a topic only products the text names, never a guess.
    Never a banned or restricted pesticide."""
    said = text.lower()
    said += " " + " ".join(hint for word, hint in HINTS.items() if word in said)
    district = service.district_of(farmer)
    cats = TOPIC_CATEGORIES.get(topic or "")
    if topic and not cats:
        return Suggestions(topic, False, [])  # harvest, general: nothing to buy
    rows = (
        [r for cat in cats for r in service.browse(db, category=cat, crop=crop, district=district, limit=None)]
        if cats
        else service.browse(db, crop=crop, district=district, limit=None)
    )
    blocked = _blocked_names(db)
    rows = [(lst, v) for lst, v in rows if not any(b in _text(lst)[0] for b in blocked)]
    if not rows:
        return Suggestions(topic, False, [])
    scored = []
    for lst, v in rows:
        strong, names = _terms(lst)
        hits = [w for w in strong if _says(said, w)] + [w for w in names if _says(said, w)]
        score = sum(3 if w in strong else 1 for w in hits)
        scored.append((score, lst, v, hits))
    ranks = rank.rank_all(db, [lst for _, lst, _, _ in scored], crop=crop)
    scored.sort(key=lambda r: (-r[0], -ranks[r[1].id].score))
    matched = [r for r in scored if r[0] > 0]
    if not matched and not cats:
        return Suggestions(topic, False, [])
    chosen = matched or scored
    return Suggestions(topic, bool(matched), [(lst, v, hits) for _, lst, v, hits in chosen[:TEXT_MAX]])
