"""Live answers: the farmer hears and sees the answer piece by piece, while the rest is still being written.

The AI's words stream in and are cut into parts at sentence ends (a short first part, so it is ready fast). Each
part's voice is made while the AI keeps writing, and a part is sent to the app only together with its voice, so
the app can show the words exactly when they are spoken. Events (one JSON object per line):

    {"type": "heard", "text": "..."}                       spoken questions: what the AI heard
    {"type": "part", "text": "...", "audio_url": "..."}    audio_url null: the app uses the phone's voice
    {"type": "done", "thread": {...}, "message": {...}, "reply": {...}}
    {"type": "error", "code": "...", "message": "..."}
"""

import base64
import logging
import queue
import re
import threading
from collections.abc import Iterator
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass

from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import utcnow
from app.models import AiUsage, ChatThread, Farmer, Field
from app.schemas.assistant import AskOut
from app.services.ai.assistant import MAX_AUDIO_BYTES, MAX_TOKENS, _history, _save_turn
from app.services.ai.claude import call_claude, check_budget, response_text
from app.services.ai.context import farmer_context
from app.services.ai.gemini import StreamDone
from app.services.ai.prompts import ASSISTANT_SYSTEM, VOICE_STREAM_INSTRUCTIONS
from app.services.ai.tts import synthesize
from app.services.weather import WeatherProvider

log = logging.getLogger("annadata.ai")

HEARD_MARK = re.compile(r"@{2,}")  # asked for "@@@"; models sometimes write "@@"
SPOKEN_QUESTION = "(spoken question)"  # saved when the AI answered but didn't write down what it heard
VOICE_WORKERS = 2  # voices made at the same time per answer (the free voice service allows a few per minute)


class SpeechParts:
    """Cut streamed text into parts that are spoken one after another. The first part is short (ready to speak
    within a few seconds); later ones are longer (fewer voice requests), always ending at a sentence end."""

    FIRST = 60
    FIRST_MAX = 120  # a longer first sentence is cut at a comma, so the first voice is still quick to make
    TARGET = 300
    MAX = 500  # a run this long without a sentence end is cut at a comma or space
    _END = re.compile(r"[.!?।]+[\"')\]]*\s+|\n+")

    def __init__(self) -> None:
        self.buffer = ""
        self.count = 0

    def _soft_cut(self, longest: int, shortest: int) -> int:
        """Where to cut a run without a sentence end: the last comma, else the last space, else hard."""
        head = self.buffer[:longest]
        for mark in (", ", " "):
            at = head.rfind(mark)
            if at >= shortest:
                return at + len(mark)
        return longest

    def feed(self, text: str) -> list[str]:
        self.buffer += text
        out = []
        while True:
            first = self.count == 0
            limit = self.FIRST if first else self.TARGET
            cut = next((m.end() for m in self._END.finditer(self.buffer) if m.end() >= limit), None)
            longest = self.FIRST_MAX if first else self.MAX
            if cut is not None and cut > longest:
                cut = self._soft_cut(longest, 30 if first else limit)
            elif cut is None and len(self.buffer) > longest:
                cut = self._soft_cut(longest, 30 if first else limit)
            if cut is None:
                return out
            part, self.buffer = self.buffer[:cut].strip(), self.buffer[cut:]
            if part:
                out.append(part)
                self.count += 1

    def flush(self) -> list[str]:
        part, self.buffer = self.buffer.strip(), ""
        if part:
            self.count += 1
            return [part]
        return []


@dataclass
class LiveTurn:
    """Everything the answer needs, gathered while the request's DB session is still open."""

    farmer_id: int
    thread_id: int | None
    field_id: int | None
    system: list[dict]
    messages: list[dict]
    question: str | None  # typed question; None when spoken (the AI writes down what it heard)
    voice: bool  # make the server voice for each part
    sessions: sessionmaker  # the answer is saved after the request's own session has closed


def prepare(
    db: Session,
    farmer: Farmer,
    thread: ChatThread | None,
    field: Field | None,
    weather: WeatherProvider | None,
    *,
    voice: bool,
    question: str | None = None,
    audio: bytes | None = None,
    media_type: str | None = None,
) -> LiveTurn:
    settings = get_settings()
    if audio is not None:
        if settings.ai_provider not in ("gemini", "fake"):
            raise AppError(422, "voice_not_supported", "Spoken questions need AI_PROVIDER=gemini")
        if not audio:
            raise AppError(422, "audio_required", "Attach the recording")
        if len(audio) > MAX_AUDIO_BYTES:
            raise AppError(413, "audio_too_large", "Recording must be 5 MB or smaller")
    check_budget(db, farmer.id)  # before streaming starts, so the app gets a normal error
    if field is None and thread is not None and thread.field_id is not None:  # the farm on screen wins
        field = db.get(Field, thread.field_id)
    system = [{"type": "text", "text": ASSISTANT_SYSTEM}]
    if audio is not None:
        system.append({"type": "text", "text": VOICE_STREAM_INSTRUCTIONS})
    system.append({"type": "text", "text": f"Farmer context:\n{farmer_context(db, farmer, field, weather)}"})
    if audio is not None:
        content = [
            {"type": "text", "text": "The farmer's spoken question:"},
            {"type": "audio", "source": {"media_type": media_type, "data": base64.b64encode(audio).decode()}},
        ]
    else:
        content = question
    return LiveTurn(
        farmer_id=farmer.id,
        thread_id=thread.id if thread else None,
        field_id=field.id if field else None,
        system=system,
        messages=_history(db, thread, settings.ai_chat_history_messages) + [{"role": "user", "content": content}],
        question=question,
        voice=voice,
        sessions=sessionmaker(bind=db.get_bind(), autoflush=False, expire_on_commit=False),
    )


def _text_pieces(client, turn: LiveTurn, done: dict) -> Iterator[str]:
    """The answer's text as it is written. Streams with Gemini; other providers answer in one go (still split
    into parts, so voice and text stay together). Fills done["model"/"input"/"output"] for the usage log."""
    if hasattr(client, "stream"):
        for piece in client.stream(
            system=turn.system, messages=turn.messages, max_tokens=MAX_TOKENS, models=get_settings().gemini_live_models
        ):
            if isinstance(piece, StreamDone):
                done.update(model=piece.model, input=piece.input_tokens, output=piece.output_tokens)
            else:
                yield piece
        return
    with turn.sessions() as db:  # call_claude checks the budget and logs usage itself
        response = call_claude(
            client,
            db,
            farmer_id=turn.farmer_id,
            feature="chat",
            max_tokens=MAX_TOKENS,
            output_config={"effort": get_settings().ai_chat_effort},
            system=turn.system,
            messages=turn.messages,
        )
    done["logged"] = True
    yield response_text(response)


def _voice(text: str) -> str | None:
    try:
        return f"/api/v1/tts/audio/{synthesize(text)}.wav"
    except AppError as exc:
        log.warning("No server voice for a part (%s); the app uses the phone voice", exc.code)
        return None
    except Exception:
        log.exception("Server voice failed; the app uses the phone voice")
        return None


def events(client, turn: LiveTurn) -> Iterator[dict]:
    """The answer as events (see the module docstring). Runs after the request's DB session has closed."""
    items: queue.Queue = queue.Queue()
    pool = ThreadPoolExecutor(max_workers=VOICE_WORKERS)
    done: dict = {}

    def produce() -> None:
        """Background: read the AI's words, cut them into parts and start each part's voice."""
        splitter = SpeechParts()
        heard = turn.question is not None  # typed: nothing to write down
        head = ""

        def emit(parts: list[str]) -> None:
            for part in parts:
                future: Future | None = pool.submit(_voice, part) if turn.voice else None
                items.put(("part", part, future))

        try:
            for piece in _text_pieces(client, turn, done):
                if heard:
                    emit(splitter.feed(piece))
                    continue
                head += piece
                mark = HEARD_MARK.search(head)
                if mark and mark.end() < len(head):  # wait for the text after it: the mark may still be growing
                    heard = True
                    items.put(("heard", head[: mark.start()].strip(), None))
                    emit(splitter.feed(head[mark.end() :].lstrip()))
            if not heard:
                mark = HEARD_MARK.search(head)
                if mark:
                    items.put(("heard", head[: mark.start()].strip(), None))
                    emit(splitter.feed(head[mark.end() :].lstrip()))
                else:  # the AI never wrote the mark: all of it is the answer
                    items.put(("heard", "", None))
                    emit(splitter.feed(head))
            emit(splitter.flush())
            items.put(("end", None, None))
        except AppError as exc:
            items.put(("error", exc, None))
        except Exception:
            log.exception("Live answer failed")
            items.put(("error", AppError(503, "ai_unavailable", "The assistant is unavailable right now"), None))

    threading.Thread(target=produce, daemon=True).start()
    transcript = turn.question or ""
    answer: list[str] = []
    try:
        while True:
            kind, value, future = items.get(timeout=120)
            if kind == "heard":
                transcript = value
                if value:
                    yield {"type": "heard", "text": value}
            elif kind == "part":
                answer.append(value)
                yield {"type": "part", "text": value, "audio_url": future.result() if future else None}
            elif kind == "error":
                yield {"type": "error", "code": value.code, "message": value.message}
                return
            else:
                break
    except queue.Empty:
        yield {"type": "error", "code": "ai_unavailable", "message": "The assistant took too long. Try again."}
        return
    finally:
        pool.shutdown(wait=False, cancel_futures=True)

    reply = " ".join(answer).strip()
    if not reply:
        if turn.question is None and not transcript:
            yield {"type": "error", "code": "no_speech", "message": "No speech was heard in the recording"}
        else:
            yield {"type": "error", "code": "ai_unavailable", "message": "The assistant didn't return an answer."}
        return
    with turn.sessions() as db:
        if not done.get("logged"):
            db.add(
                AiUsage(
                    farmer_id=turn.farmer_id,
                    feature="chat",
                    model=done.get("model", "unknown"),
                    input_tokens=done.get("input", 0),
                    output_tokens=done.get("output", 0),
                    cost_usd=0,  # streaming is the free Gemini tier only (testing)
                    created_at=utcnow(),
                )
            )
        farmer = db.get(Farmer, turn.farmer_id)
        thread = db.get(ChatThread, turn.thread_id) if turn.thread_id else None
        field = db.get(Field, turn.field_id) if turn.field_id else None
        thread, message, saved = _save_turn(db, farmer, thread, field, transcript or SPOKEN_QUESTION, reply)
        yield {"type": "done", **AskOut(thread=thread, message=message, reply=saved).model_dump(mode="json")}
