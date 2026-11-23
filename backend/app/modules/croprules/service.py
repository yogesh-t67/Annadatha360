# ruff: noqa: E501  (advice text and Telugu read better unwrapped)
"""The advice engine: checks what the farmer logged against the rule book (docs/api/crop-passport.md).

Safety advice comes only from the rule book (government sources, reviewed by an agronomist), never from AI. Every
message ends with "follow the label on the packet": the label is the legal instruction.
"""

import re
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Literal

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import CropPlan
from app.models.crop_history import CropRecord
from app.modules.croprules.models import AgroProduct, CropTip, ProductCropUse

Level = Literal["danger", "warning", "info", "ok"]
CHEMICAL_KINDS = ("insecticide", "fungicide", "herbicide", "bio", "other")

MSG: dict[str, dict[str, str]] = {
    "banned": {
        "en": "{name} is banned in India. Don't use it: it can harm you, and buyers reject crops with it. {note}",
        "te": "{name} భారతదేశంలో నిషేధించబడింది. దీన్ని వాడకండి: ఇది మీకు హాని చేస్తుంది, ఇది వాడిన పంటను కొనుగోలుదారులు తిరస్కరిస్తారు. {note}",
    },
    "restricted": {
        "en": "{name} has restrictions: {note}. Use it only as the label says.",
        "te": "{name} వాడకంపై పరిమితులు ఉన్నాయి: {note}. లేబుల్‌లో చెప్పినట్లే వాడండి.",
    },
    "not_for_crop": {
        "en": "{name} is not approved for {crop}. Ask your Rythu Seva Kendra before using it.{alts}",
        "te": "{name} {crop} పంటకు అనుమతి లేదు. వాడే ముందు రైతు సేవా కేంద్రంలో అడగండి.{alts}",
    },
    "alts": {"en": " Approved for {crop}: {names}.", "te": " {crop}కి అనుమతి ఉన్నవి: {names}."},
    "waiting": {
        "en": "Don't harvest for {days} days after spraying {name}. Safe to harvest from {date}. Always follow the label on the packet.",
        "te": "{name} పిచికారీ చేసిన తర్వాత {days} రోజులు కోత కోయకండి. {date} నుండి కోయవచ్చు. ఎల్లప్పుడూ ప్యాకెట్‌పై లేబుల్ పాటించండి.",
    },
    "approved": {
        "en": "{name} is approved for {crop}. Dose: {dose}. Always follow the label on the packet.",
        "te": "{name} {crop} పంటకు అనుమతి ఉంది. మోతాదు: {dose}. ఎల్లప్పుడూ ప్యాకెట్‌పై లేబుల్ పాటించండి.",
    },
    "unknown": {
        "en": "{name} isn't in our list yet. Follow the waiting period on its label before you harvest.",
        "te": "{name} మా జాబితాలో ఇంకా లేదు. కోసే ముందు దాని లేబుల్‌పై ఉన్న వేచి ఉండే రోజులు పాటించండి.",
    },
    "harvest_too_early": {
        "en": "Harvested {days} days before it was safe after {name} (safe from {date}). Buyers will see this.",
        "te": "{name} తర్వాత సురక్షిత తేదీకి ({date}) {days} రోజుల ముందే కోశారు. ఇది కొనుగోలుదారులకు కనిపిస్తుంది.",
    },
    "harvest_ok": {
        "en": "All spray waiting periods were respected before this harvest.",
        "te": "ఈ కోతకు ముందు అన్ని పిచికారీల వేచి ఉండే రోజులు పాటించారు.",
    },
    "wait_countdown": {
        "en": "{crop}: don't harvest before {date} ({days} days left after {name}).",
        "te": "{crop}: {date} కి ముందు కోయకండి ({name} తర్వాత ఇంకా {days} రోజులు).",
    },
    "no_spray_today": {
        "en": "Not a good day to spray: rain or strong wind is expected. The spray may wash off.",
        "te": "ఈ రోజు పిచికారీకి అనుకూలం కాదు: వర్షం లేదా గాలి ఎక్కువ ఉండొచ్చు. మందు కొట్టుకుపోవచ్చు.",
    },
}


class AdviceOut(BaseModel):
    level: Level
    code: str
    text: str
    safe_from: date | None = None
    reviewed: bool = True  # False: the rule behind it hasn't been checked by our agronomist yet


def _t(code: str, lang: str, **kw) -> str:
    return MSG[code]["te" if lang == "te" else "en"].format(**kw).strip()


def fmt_date(d: date) -> str:
    return d.strftime("%d-%m-%Y")


# ---------- matching what the farmer wrote to the rule book ----------


def _norm(s: str | None) -> str:
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


@dataclass
class RuleBook:
    """The whole rule book, loaded once per request (a few hundred rows)."""

    products: list[AgroProduct]
    by_id: dict[int, AgroProduct] = field(default_factory=dict)

    @classmethod
    def load(cls, db: Session) -> "RuleBook":
        products = list(db.scalars(select(AgroProduct)))
        return cls(products=products, by_id={p.id: p for p in products})

    def match(self, name: str | None) -> AgroProduct | None:
        """The product a farmer's words name: "coragen", "Coragen 60ml", "chlorantraniliprole" → the same product."""
        text = _norm(name)
        if len(text) < 3:
            return None
        best, score = None, 0
        for p in self.products:
            names = [p.name, p.active_ingredient, *(p.brands or "").split(",")]
            for n in names:
                n = _norm(n)
                if len(n) >= 4 and (n in text or text in n) and len(n) > score:
                    best, score = p, len(n)
        return best

    def product_of(self, r: CropRecord) -> AgroProduct | None:
        if r.kind not in ("pesticide", "fertilizer"):
            return None
        if r.product_id and r.product_id in self.by_id:
            return self.by_id[r.product_id]
        return self.match(r.name)


def _use(p: AgroProduct, crop_code: str | None) -> ProductCropUse | None:
    uses = [u for u in p.uses if u.crop_code == crop_code]
    return max(uses, key=lambda u: u.waiting_days or 0) if uses else None


def _alternatives(book: RuleBook, p: AgroProduct, crop_code: str) -> list[str]:
    return [
        o.name
        for o in book.products
        if o.id != p.id and o.kind == p.kind and o.status == "approved" and _use(o, crop_code)
    ][:3]


@dataclass
class Check:
    """What the rule book says about one entry."""

    record: CropRecord
    product: AgroProduct | None
    status: Literal["ok", "banned", "not_for_crop", "unknown", "n/a"]
    safe_from: date | None
    advice: list[AdviceOut]


def check_record(book: RuleBook, r: CropRecord, crop_name: str | None, lang: str) -> Check:
    p = book.product_of(r)
    advice: list[AdviceOut] = []
    if r.kind not in ("pesticide", "fertilizer"):
        return Check(r, None, "n/a", None, advice)
    if p is None:
        if r.kind == "fertilizer":
            return Check(r, None, "n/a", None, advice)
        advice.append(AdviceOut(level="info", code="unknown", text=_t("unknown", lang, name=r.name or "?")))
        return Check(r, None, "unknown", None, advice)

    reviewed = p.reviewed_at is not None
    status: Literal["ok", "banned", "not_for_crop", "unknown", "n/a"] = "ok"
    if p.status == "banned":
        status = "banned"
        advice.append(AdviceOut(level="danger", code="banned", reviewed=reviewed,
                                text=_t("banned", lang, name=p.name, note=p.status_note or "")))  # fmt: skip
    elif p.status == "restricted":
        advice.append(AdviceOut(level="warning", code="restricted", reviewed=reviewed,
                                text=_t("restricted", lang, name=p.name, note=p.status_note or "")))  # fmt: skip

    safe_from = None
    if p.kind in CHEMICAL_KINDS and p.status != "banned":
        use = _use(p, r.crop_code)
        if use is None and p.uses and r.crop_code:
            status = "not_for_crop"
            alts = _alternatives(book, p, r.crop_code)
            alt_text = _t("alts", lang, crop=crop_name, names=", ".join(alts)) if alts else ""
            advice.append(AdviceOut(level="warning", code="not_for_crop", reviewed=reviewed,
                                    text=_t("not_for_crop", lang, name=p.name, crop=crop_name, alts=alt_text)))  # fmt: skip
        elif use is None:
            status = "unknown" if r.crop_code else "ok"
            if r.kind == "pesticide":
                advice.append(AdviceOut(level="info", code="unknown", text=_t("unknown", lang, name=p.name)))
        elif use.waiting_days:
            safe_from = r.happened_on + timedelta(days=use.waiting_days)
            advice.append(AdviceOut(level="info", code="waiting", safe_from=safe_from, reviewed=reviewed,
                                    text=_t("waiting", lang, name=p.name, days=use.waiting_days,
                                            date=fmt_date(safe_from))))  # fmt: skip
        elif use.dose:
            advice.append(AdviceOut(level="ok", code="approved", reviewed=reviewed,
                                    text=_t("approved", lang, name=p.name, crop=crop_name, dose=use.dose)))  # fmt: skip
    return Check(r, p, status, safe_from, advice)


# ---------- a whole season ----------

Badge = Literal["ok", "warn", "fail", "unknown", "pending"]


class SeasonSafety(BaseModel):
    safe_from: date | None  # the last spray's waiting period ends then (None: nothing to wait for now)
    harvested_on: date | None  # first harvest / picking
    no_banned: Badge
    approved_only: Badge
    waiting_respected: Badge
    entries: int
    verified_entries: int  # bought in the Annadata shop, or found by Crop Doctor
    edited_entries: int  # changed more than a day after they were logged
    advice: list[AdviceOut]  # season-level: harvested too early / all respected


def season_records(db: Session, plan: CropPlan) -> list[CropRecord]:
    return list(
        db.scalars(
            select(CropRecord).where(CropRecord.plan_id == plan.id).order_by(CropRecord.happened_on, CropRecord.id)
        )
    )


def harvest_dates(plan: CropPlan, records: list[CropRecord]) -> list[date]:
    return sorted({r.happened_on for r in records if r.kind == "harvest"} | {h.harvest_date for h in plan.harvests})


def season_safety(
    book: RuleBook, plan: CropPlan, records: list[CropRecord], crop_name: str | None, lang: str, today: date
) -> tuple[SeasonSafety, dict[int, Check]]:
    """Chilli, cotton and others are picked many times: every picking is checked against the sprays before it."""
    checks = {r.id: check_record(book, r, crop_name, lang) for r in records}
    chemical = [c for c in checks.values() if c.status != "n/a"]
    harvests = harvest_dates(plan, records)

    advice: list[AdviceOut] = []
    waiting: Badge = "ok"
    for h in harvests:
        waits = [c for c in chemical if c.safe_from and c.record.happened_on <= h and c.safe_from > h]
        if waits:
            worst = max(waits, key=lambda c: c.safe_from)
            waiting = "fail"
            advice.append(AdviceOut(level="danger", code="harvest_too_early", safe_from=worst.safe_from,
                                    text=_t("harvest_too_early", lang, days=(worst.safe_from - h).days,
                                            name=worst.product.name if worst.product else worst.record.name,
                                            date=fmt_date(worst.safe_from))))  # fmt: skip
    if harvests and waiting == "ok" and any(c.record.happened_on <= harvests[-1] for c in chemical):
        advice.append(AdviceOut(level="ok", code="harvest_ok", text=_t("harvest_ok", lang)))

    # Still to wait for: sprays after the last picking.
    last_harvest = harvests[-1] if harvests else None
    pending = [c for c in chemical if c.safe_from and (last_harvest is None or c.record.happened_on > last_harvest)]
    safe_from = max((c.safe_from for c in pending), default=None)
    if waiting == "ok" and safe_from and safe_from > today:
        waiting = "pending"

    statuses = {c.status for c in chemical}
    day = timedelta(days=1)
    return (
        SeasonSafety(
            safe_from=safe_from if safe_from and safe_from > today else None,
            harvested_on=harvests[0] if harvests else None,
            no_banned="fail" if "banned" in statuses else "ok",
            approved_only="fail" if "not_for_crop" in statuses else "unknown" if "unknown" in statuses else "ok",
            waiting_respected=waiting,
            entries=len(records),
            verified_entries=sum(1 for r in records if r.source in ("shop", "diagnosis")),
            edited_entries=sum(
                1 for r in records if r.updated_at and r.created_at and r.updated_at - r.created_at > day
            ),
            advice=advice,
        ),
        checks,
    )


# ---------- stage tips ----------


class TipOut(BaseModel):
    id: int
    plan_id: int
    crop_code: str
    day: int  # days since sowing today
    from_day: int
    to_day: int
    topic: str
    title: str
    body: str
    upcoming: bool  # starts within the next week
    reviewed: bool


def tips_for(db: Session, plan: CropPlan, lang: str, today: date) -> list[TipOut]:
    if plan.sowing_date is None or plan.sowing_date > today:
        return []
    day = (today - plan.sowing_date).days
    rows = db.scalars(
        select(CropTip)
        .where(CropTip.crop_code == plan.crop_code, CropTip.to_day >= day, CropTip.from_day <= day + 7)
        .order_by(CropTip.from_day)
    )
    te = lang == "te"
    return [
        TipOut(
            id=t.id,
            plan_id=plan.id,
            crop_code=plan.crop_code,
            day=day,
            from_day=t.from_day,
            to_day=t.to_day,
            topic=t.topic,
            title=t.title_te if te else t.title_en,
            body=t.body_te if te else t.body_en,
            upcoming=t.from_day > day,
            reviewed=t.reviewed_at is not None,
        )
        for t in rows
    ]


def countdown(plan_crop: str, safe_from: date, last_name: str, lang: str, today: date) -> AdviceOut:
    return AdviceOut(
        level="warning",
        code="wait_countdown",
        safe_from=safe_from,
        text=_t(
            "wait_countdown",
            lang,
            crop=plan_crop,
            date=fmt_date(safe_from),
            days=(safe_from - today).days,
            name=last_name,
        ),  # fmt: skip
    )


def no_spray_today(lang: str) -> AdviceOut:
    return AdviceOut(level="info", code="no_spray_today", text=_t("no_spray_today", lang))
