"""Crop history by photo: the AI looks at what the farmer photographed (a fertiliser bag, a sick plant, anything
else) and names it, and turns a spoken note into text. The farmer only takes the photo."""

import base64
import json
import logging
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.models import Farmer
from app.services.ai.claude import call_claude, response_text

log = logging.getLogger("annadata.ai")

MAX_TOKENS = 2000
MAX_AUDIO_BYTES = 5 * 1024 * 1024

PHOTO_SCHEMA = {
    "type": "object",
    "properties": {
        "kind": {"type": "string", "enum": ["fertilizer", "pesticide", "disease", "other"]},
        "name": {"type": "string"},
    },
    "required": ["kind", "name"],
    "additionalProperties": False,
}

TRANSCRIPT_SCHEMA = {
    "type": "object",
    "properties": {"transcript": {"type": "string"}},
    "required": ["transcript"],
    "additionalProperties": False,
}

LANGUAGE = {"te": "Telugu", "en": "English"}


def _photo_system(lang: str) -> str:
    return f"""\
You label photos an Indian farmer adds to their crop history. Decide what the photo shows:
- "fertilizer": a fertiliser or manure bag or packet. name = the product as printed (e.g. "Urea", "DAP 18-46-0",
  "Coromandel 10-26-26"), brand first if printed. Keep product names and numbers as printed.
- "pesticide": an insecticide, fungicide, herbicide or bio-pesticide bottle or packet. name = brand and the active
  ingredient with its strength as printed (e.g. "Coragen Chlorantraniliprole 18.5% SC").
- "disease": a crop plant with a visible disease, pest or deficiency. name = the most likely problem, short
  (e.g. "Leaf blast", "Pink bollworm", "Nitrogen deficiency").
- "other": anything else (healthy crop, field, harvest, people, unclear photo). name = "".
Write the name in {LANGUAGE.get(lang, "English")} (product names and grades may stay as printed). At most 6 words.
Never guess a product that isn't readable: use "other" when unsure."""


@dataclass
class PhotoLabel:
    kind: str  # fertilizer | pesticide | disease | photo
    name: str


def label_photo(db: Session, client, farmer: Farmer, image: bytes, crop_name: str | None) -> PhotoLabel:
    """One quick AI call. Raises AppError when the AI is unavailable or over its limits (the caller keeps the
    photo unlabelled)."""
    request = "What does this photo show?"
    if crop_name:
        request += f" The farmer grows {crop_name}."
    response = call_claude(
        client,
        db,
        farmer_id=farmer.id,
        feature="crop_photo",
        max_tokens=MAX_TOKENS,
        output_config={"effort": "low", "format": {"type": "json_schema", "schema": PHOTO_SCHEMA}},
        system=[{"type": "text", "text": _photo_system(farmer.preferred_language)}],
        messages=[
            {
                "role": "user",
                "content": [
                    {
                        "type": "image",
                        "source": {
                            "type": "base64",
                            "media_type": "image/jpeg",
                            "data": base64.standard_b64encode(image).decode("ascii"),
                        },
                    },
                    {"type": "text", "text": request},
                ],
            }
        ],
    )
    try:
        data = json.loads(response_text(response))
        kind, name = data["kind"], str(data["name"]).strip()[:120]
    except (ValueError, KeyError, TypeError) as exc:
        log.warning("Crop photo label was not valid JSON: %s", exc)
        raise AppError(503, "ai_unavailable", "Could not read the photo") from exc
    if kind not in ("fertilizer", "pesticide", "disease") or not name:
        return PhotoLabel("photo", "")
    return PhotoLabel(kind, name)


def transcribe(db: Session, client, farmer: Farmer, audio: bytes, media_type: str) -> str:
    """A spoken note → text in the farmer's language (Gemini hears audio; Claude doesn't)."""
    if get_settings().ai_provider not in ("gemini", "fake"):
        raise AppError(422, "voice_not_supported", "Voice notes need AI_PROVIDER=gemini")
    if not audio:
        raise AppError(422, "audio_required", "Attach the recording")
    if len(audio) > MAX_AUDIO_BYTES:
        raise AppError(413, "audio_too_large", "Recording must be 5 MB or smaller")
    lang = LANGUAGE.get(farmer.preferred_language, "English")
    response = call_claude(
        client,
        db,
        farmer_id=farmer.id,
        feature="crop_note",
        max_tokens=MAX_TOKENS,
        output_config={"effort": "low", "format": {"type": "json_schema", "schema": TRANSCRIPT_SCHEMA}},
        system=[
            {
                "type": "text",
                "text": f"Write down exactly what the farmer says, in {lang} script. No answer, no comments. "
                'If nothing is said, transcript = "".',
            }
        ],
        messages=[
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": "The farmer's note about a crop photo:"},
                    {"type": "audio", "source": {"media_type": media_type, "data": base64.b64encode(audio).decode()}},
                ],
            }
        ],
    )
    try:
        text = str(json.loads(response_text(response))["transcript"]).strip()
    except (ValueError, KeyError, TypeError) as exc:
        raise AppError(503, "ai_unavailable", "Could not understand the recording. Try again.") from exc
    if not text:
        raise AppError(422, "no_speech", "No speech was heard in the recording")
    return text[:1000]
