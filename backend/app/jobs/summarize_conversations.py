"""Nightly: farmers' new questions and answers become short summaries, then old full text is deleted.

    python -m app.jobs.summarize_conversations

For each farmer with new messages: one AI call turns them (with the existing memory) into
- the farmer's memory: a running summary (crops, place, problems, inputs used, advice given, decisions), and
- one short summary per day (what they asked, what they were told).
The assistant reads both with every question (services/ai/context.py), so it carries on from earlier days.
Full message text is then deleted once it is older than CHAT_RAW_RETENTION_DAYS and already in the summary:
about a kilobyte per farmer per day is kept instead of every word. If the AI can't be reached, nothing is
deleted for that farmer; the next run tries again.
"""

import json
import logging
import re
import sys
from collections import defaultdict
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta, timezone

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import utcnow
from app.models import ChatMessage, ChatThread, ConversationDay, FarmerMemory

log = logging.getLogger("annadata.summaries")

IST = timezone(timedelta(hours=5, minutes=30))
MAX_NEW_MESSAGES = 120  # per farmer per run (the rest waits for the next run)
MESSAGE_CHARS = 800  # each message as given to the AI
MEMORY_CHARS = 1500
DAY_CHARS = 400

SYSTEM = f"""You keep short notes about one farmer for an agriculture assistant in Andhra Pradesh / Telangana.
You get the notes so far and the farmer's new conversation. Reply with JSON only, no other text:
{{"memory": "...", "days": {{"YYYY-MM-DD": "..."}}}}
- memory: at most {MEMORY_CHARS} characters, in English. Keep what matters for future advice: crops and acres,
  place, sowing dates, problems faced (pests, diseases, weather), fertilisers / pesticides used with doses and
  dates, advice given and whether they followed it, plans, prices and buyers mentioned, preferences.
  Merge with the existing memory; drop what is no longer true; no greetings or small talk.
- days: for each day in the new conversation, at most {DAY_CHARS} characters, in English: what the farmer asked
  and the key advice. If a day already has a summary, return the merged summary for that day.
Facts only. Never invent anything that was not said."""


Summarizer = Callable[[str, str], str]  # (system, user text) -> the AI's reply text


def ai_summarizer(db: Session, farmer_id: int) -> Summarizer:
    """The configured AI (Gemini / Claude / fake), counted in the AI usage log as feature "summary"."""
    from app.services.ai.claude import call_claude, get_ai_client, response_text

    client = get_ai_client()

    def run(system: str, user: str) -> str:
        response = call_claude(
            client,
            db,
            farmer_id=farmer_id,
            feature="summary",
            system=[{"type": "text", "text": system}],
            messages=[{"role": "user", "content": user}],
            max_tokens=1500,
        )
        return response_text(response)

    return run


def _parse(text: str) -> dict | None:
    match = re.search(r"\{.*\}", text or "", re.DOTALL)  # tolerate ```json fences or a sentence around it
    if not match:
        return None
    try:
        data = json.loads(match.group(0))
    except ValueError:
        return None
    if not isinstance(data, dict) or not isinstance(data.get("memory", ""), str):
        return None
    days = data.get("days") or {}
    return {"memory": data.get("memory", ""), "days": days if isinstance(days, dict) else {}}


def _ist_day(ts: datetime) -> date:
    if ts.tzinfo is None:  # SQLite (tests) gives back naive UTC
        ts = ts.replace(tzinfo=UTC)
    return ts.astimezone(IST).date()


def summarize_farmer(db: Session, farmer_id: int, summarizer: Summarizer | None = None) -> bool:
    """Folds the farmer's new messages into their memory and day summaries. True when something was summarised."""
    memory = db.get(FarmerMemory, farmer_id) or FarmerMemory(farmer_id=farmer_id, summary="", summarized_upto_id=0)
    rows = list(
        db.scalars(
            select(ChatMessage)
            .join(ChatThread, ChatThread.id == ChatMessage.thread_id)
            .where(ChatThread.farmer_id == farmer_id, ChatMessage.id > memory.summarized_upto_id)
            .order_by(ChatMessage.id)
            .limit(MAX_NEW_MESSAGES)
        )
    )
    if not rows:
        return False
    by_day: dict[date, list[ChatMessage]] = defaultdict(list)
    for m in rows:
        by_day[_ist_day(m.created_at)].append(m)
    existing = {
        d.day: d
        for d in db.scalars(
            select(ConversationDay).where(ConversationDay.farmer_id == farmer_id, ConversationDay.day.in_(by_day))
        )
    }
    parts = [f"Notes so far (memory):\n{memory.summary or '(none yet)'}"]
    for day, d in sorted(existing.items()):
        parts.append(f"Existing summary for {day.isoformat()}: {d.summary}")
    parts.append("New conversation:")
    for m in rows:
        who = "Farmer" if m.role == "user" else "Assistant"
        stamp = m.created_at.replace(tzinfo=m.created_at.tzinfo or UTC).astimezone(IST)
        parts.append(f"[{stamp:%Y-%m-%d %H:%M}] {who}: {m.content[:MESSAGE_CHARS]}")

    summarizer = summarizer or ai_summarizer(db, farmer_id)
    try:
        out = _parse(summarizer(SYSTEM, "\n".join(parts)))
    except Exception:
        log.exception("Summary failed for farmer %s; trying again next run", farmer_id)
        db.rollback()
        return False
    if out is None:
        log.warning("Summary for farmer %s wasn't usable JSON; trying again next run", farmer_id)
        return False

    memory.summary = out["memory"].strip()[:MEMORY_CHARS]
    memory.summarized_upto_id = rows[-1].id
    memory.updated_at = utcnow()
    db.merge(memory)
    for day, messages in by_day.items():
        text = str(out["days"].get(day.isoformat()) or "").strip()[:DAY_CHARS]
        asked = sum(1 for m in messages if m.role == "user")
        row = existing.get(day)
        if row is None:
            if not text:
                text = "; ".join(m.content[:120] for m in messages if m.role == "user")[:DAY_CHARS]
            db.add(ConversationDay(farmer_id=farmer_id, day=day, summary=text, questions=asked, updated_at=utcnow()))
        else:
            row.summary = text or row.summary
            row.questions += asked
            row.updated_at = utcnow()
    db.commit()
    return True


def prune_old_messages(db: Session, retention_days: int) -> int:
    """Deletes full message text older than `retention_days` that is already in the farmer's summary."""
    cutoff = utcnow() - timedelta(days=retention_days)
    summarized = (
        select(ChatMessage.id)
        .join(ChatThread, ChatThread.id == ChatMessage.thread_id)
        .join(FarmerMemory, FarmerMemory.farmer_id == ChatThread.farmer_id)
        .where(ChatMessage.created_at < cutoff, ChatMessage.id <= FarmerMemory.summarized_upto_id)
    )
    ids = list(db.scalars(summarized))
    if ids:
        db.execute(delete(ChatMessage).where(ChatMessage.id.in_(ids)))
        db.commit()
    return len(ids)


def run(db: Session, summarizer_for: Callable[[Session, int], Summarizer] | None = None) -> dict:
    """Every farmer with new messages, then the clean-up. Returns counts for the log."""
    pending = list(
        db.scalars(
            select(ChatThread.farmer_id)
            .join(ChatMessage, ChatMessage.thread_id == ChatThread.id)
            .outerjoin(FarmerMemory, FarmerMemory.farmer_id == ChatThread.farmer_id)
            .where(ChatMessage.id > func.coalesce(FarmerMemory.summarized_upto_id, 0))
            .distinct()
        )
    )
    done = 0
    for farmer_id in pending:
        summarizer = summarizer_for(db, farmer_id) if summarizer_for else None
        done += summarize_farmer(db, farmer_id, summarizer)
    deleted = prune_old_messages(db, get_settings().chat_raw_retention_days)
    stats = {"farmers": len(pending), "summarised": done, "messages_deleted": deleted}
    log.info("Conversation summaries: %s", stats)
    return stats


def main() -> int:
    from app.db.session import SessionLocal

    logging.basicConfig(level=logging.INFO)
    with SessionLocal() as db:
        print(run(db))
    return 0


if __name__ == "__main__":
    sys.exit(main())
