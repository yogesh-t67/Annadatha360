"""The ad's own words in Telugu, so a Telugu farmer sees the whole ad in Telugu.

The vendor types the shop name, brand, pack size and headline in English. For each of them the Telugu comes from,
in order: what the vendor typed in the Telugu boxes, the fixed translation of a suggested headline, or a one-time
AI translation (names written in Telugu letters, words translated). It is saved on the promotion with the English
it was made from; if that English changes later, the field is translated again (or shown in English until it is).

Backfill existing ads:  python -m app.modules.promotions.translate
"""

import json
import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import utcnow
from app.models import AiUsage
from app.modules.catalog.models import CatalogListing
from app.modules.promotions.models import Promotion
from app.modules.vendors.models import Vendor

log = logging.getLogger("annadata.ads")

FIELDS = ("title", "vendor_name", "brand", "unit", "headline")
TYPED_FIELDS = ("vendor_name", "brand", "unit", "headline")  # the product name has its own Telugu box on the listing

# The suggested headlines on the ERP's promote page (keep in sync with HEADLINES there).
HEADLINES_TE = {
    "Kharif special": "ఖరీఫ్ ప్రత్యేకం",
    "Rabi special": "రబీ ప్రత్యేకం",
    "Limited stock": "పరిమిత స్టాక్",
    "Best price in your mandal": "మీ మండలంలో తక్కువ ధర",
    "Fresh stock arrived": "కొత్త స్టాక్ వచ్చింది",
    "Free delivery": "ఉచిత డెలివరీ",
}

SYSTEM = """You write the Telugu words of a small ad that farmers in Andhra Pradesh and Telangana see in a farm app.
You get a JSON object of English fields; return the same fields, each in Telugu script only.
- title: a product or service name. Translate common words (seed, fertilizer, ploughing), write brand and variety
  names in Telugu letters, keep numbers and codes ("BPT 5204", "DAP 18-46-0") as they are.
- vendor_name and brand: names. Write how they sound in Telugu letters, do not translate their meaning:
  "Amrutha Fertilizers" -> "అమృత ఫెర్టిలైజర్స్", "Sri Lakshmi Agro Agencies" -> "శ్రీ లక్ష్మి ఆగ్రో ఏజెన్సీస్".
- unit: a pack size or rate. Translate the words, keep the digits: "10 kg bag" -> "10 కిలోల బస్తా",
  "Per acre" -> "ఎకరానికి", "1 litre bottle" -> "1 లీటర్ సీసా".
- headline: a short offer line. Say the same thing in simple Telugu a farmer uses, about as short as the English.
No quotes, no English words in English letters, nothing added."""


def english_of(p: Promotion, listing: CatalogListing, vendor: Vendor) -> dict[str, str]:
    """The English the farmer would otherwise see, per field. The title only when the listing has no Telugu name."""
    name = listing.name or {}
    out = {
        "title": "" if name.get("te") else (name.get("en") or ""),
        "vendor_name": vendor.trade_name,
        "brand": listing.brand or "",
        "unit": p.pack_label,
        "headline": p.headline or "",
    }
    return {k: v.strip() for k, v in out.items() if v and v.strip()}


def machine_translate(db: Session, texts: dict[str, str]) -> dict[str, str]:
    """One AI call for all the fields; {} when AI isn't set up or fails (the ad then shows those fields in English)."""
    from app.services.ai.claude import active_model, cost_usd, get_ai_client

    settings = get_settings()
    model = "claude-haiku-5-5" if settings.ai_provider == "anthropic" else active_model()
    schema = {
        "type": "object",
        "properties": {k: {"type": "string"} for k in texts},
        "required": list(texts),
        "additionalProperties": False,
    }
    try:
        client = get_ai_client()
        response = client.beta.messages.create(
            model=model,
            max_tokens=600,
            system=[{"type": "text", "text": SYSTEM}],
            messages=[{"role": "user", "content": json.dumps(texts, ensure_ascii=False)}],
            output_config={"format": {"type": "json_schema", "schema": schema}},
        )
        usage = response.usage
        db.add(
            AiUsage(
                farmer_id=None,
                feature="ad_translate",
                model=getattr(response, "model", None) or model,
                input_tokens=usage.input_tokens or 0,
                output_tokens=usage.output_tokens or 0,
                cache_creation_input_tokens=getattr(usage, "cache_creation_input_tokens", 0) or 0,
                cache_read_input_tokens=getattr(usage, "cache_read_input_tokens", 0) or 0,
                cost_usd=cost_usd([model, getattr(response, "model", None) or model], usage),
                request_id=getattr(response, "_request_id", None),
                created_at=utcnow(),
            )
        )
        text = "".join(b.text for b in response.content if getattr(b, "type", None) == "text").strip()
        got = json.loads(text)
    except Exception as exc:  # never block creating or paying for an ad over a translation
        log.warning("Ad translation failed: %s", exc)
        return {}
    if not isinstance(got, dict):
        return {}
    return {k: v.strip() for k, v in got.items() if k in texts and isinstance(v, str) and 0 < len(v.strip()) <= 160}


def fill(db: Session, p: Promotion, english: dict[str, str], typed: dict[str, str | None] | None = None) -> None:
    """Brings p.text_te up to date with the ad's English. `typed`: the vendor's Telugu boxes (an empty box goes
    back to the automatic translation)."""
    old = p.text_te or {}
    te: dict[str, str] = dict(old.get("te") or {})
    src: dict[str, str] = dict(old.get("src") or {})
    by_vendor: set[str] = set(old.get("typed") or [])

    if typed is not None:
        for f in TYPED_FIELDS:
            value = (typed.get(f) or "").strip()
            if value and f in english:
                te[f], src[f] = value, english[f]
                by_vendor.add(f)
            elif f in by_vendor:
                by_vendor.discard(f)
                te.pop(f, None)

    for f in list(te):  # the English is gone (e.g. headline removed)
        if f not in english:
            te.pop(f, None)
            src.pop(f, None)
            by_vendor.discard(f)

    need = {f: e for f, e in english.items() if not (te.get(f) and src.get(f) == e)}
    if need.get("headline") in HEADLINES_TE:
        te["headline"], src["headline"] = HEADLINES_TE[need["headline"]], need.pop("headline")
        by_vendor.discard("headline")
    if need:
        for f, value in machine_translate(db, need).items():
            te[f], src[f] = value, need[f]
            by_vendor.discard(f)

    p.text_te = {"te": te, "src": src, "typed": sorted(by_vendor)} if te else None


def telugu(p: Promotion, english: dict[str, str]) -> dict[str, str]:
    """The Telugu still matching the ad's current English, per field."""
    data = p.text_te or {}
    te, src = data.get("te") or {}, data.get("src") or {}
    return {f: te[f] for f, e in english.items() if te.get(f) and src.get(f) == e}


def shown(p: Promotion, field: str, english: str | None, lang: str) -> str | None:
    """What a farmer reading `lang` sees for one field. In Telugu an English-only custom headline is left out (the
    app shows "x% off" / "New arrival" in Telugu instead); names and packs fall back to English."""
    if lang != "te" or not english:
        return english
    data = p.text_te or {}
    if (data.get("src") or {}).get(field) == english and (data.get("te") or {}).get(field):
        return data["te"][field]
    if field == "headline":
        return HEADLINES_TE.get(english)
    return english


def backfill(db: Session) -> int:
    """Translates every ad not yet cancelled or removed whose Telugu is missing or out of date."""
    done = 0
    rows = db.execute(
        select(Promotion, CatalogListing, Vendor)
        .join(CatalogListing, CatalogListing.id == Promotion.listing_id)
        .join(Vendor, Vendor.id == Promotion.vendor_id)
        .where(Promotion.status != "cancelled", Promotion.removed_at.is_(None))
    ).all()
    for p, listing, vendor in rows:
        english = english_of(p, listing, vendor)
        if telugu(p, english).keys() != english.keys():
            fill(db, p, english)
            db.commit()
            done += 1
    return done


if __name__ == "__main__":
    from app.db.session import SessionLocal

    with SessionLocal() as session:
        print(f"Translated {backfill(session)} ad(s)")
