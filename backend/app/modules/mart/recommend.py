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
