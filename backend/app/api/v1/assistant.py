import json
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select

from app.api.deps import CurrentFarmer, DbSession
from app.core.errors import not_found
from app.models import ChatThread, Field
from app.schemas.assistant import AskIn, AskOut, ThreadDetailOut, ThreadOut
from app.services.ai import live_answer
from app.services.ai.assistant import MAX_AUDIO_BYTES, ask, ask_by_voice
from app.services.ai.claude import get_ai_client
from app.services.weather import WeatherProvider, get_weather_provider

router = APIRouter(prefix="/assistant", tags=["assistant"])


def _owned_thread(db, farmer, thread_id: int) -> ChatThread:
    thread = db.get(ChatThread, thread_id)
    if thread is None or thread.farmer_id != farmer.id:
        raise not_found("thread")
    return thread


@router.post("/messages", response_model=AskOut)
def send_message(
    body: AskIn,
    farmer: CurrentFarmer,
    db: DbSession,
    client: Annotated[object, Depends(get_ai_client)],
    weather: Annotated[WeatherProvider, Depends(get_weather_provider)],
):
    thread, field = _thread_and_field(db, farmer, body.thread_id, body.field_id)
    thread, user_msg, reply = ask(db, client, farmer, thread, field, body.message.strip(), weather)
    return AskOut(thread=thread, message=user_msg, reply=reply)


AUDIO_TYPES = {"audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac", "audio/mpeg", "audio/mp3", "audio/wav",
               "audio/x-wav", "audio/ogg", "audio/webm", "audio/flac", "audio/3gpp"}  # fmt: skip


@router.post("/voice", response_model=AskOut)
def send_voice_message(
    farmer: CurrentFarmer,
    db: DbSession,
    client: Annotated[object, Depends(get_ai_client)],
    weather: Annotated[WeatherProvider, Depends(get_weather_provider)],
    audio: Annotated[UploadFile, File(description="Recording of the question (M4A/AAC/MP3/WAV/OGG), ≤ 5 MB")],
    thread_id: Annotated[int | None, Form()] = None,
    field_id: Annotated[int | None, Form()] = None,
):
    """Spoken question → the AI hears it directly and returns what was said (message) and the answer (reply)."""
    media_type = (audio.content_type or "").split(";")[0].strip().lower()
    if media_type not in AUDIO_TYPES:
        media_type = "audio/mp4"  # phones send M4A; some clients label it application/octet-stream
    elif media_type in ("audio/m4a", "audio/x-m4a"):
        media_type = "audio/mp4"
    thread, field = _thread_and_field(db, farmer, thread_id, field_id)
    data = audio.file.read(MAX_AUDIO_BYTES + 1)
    thread, user_msg, reply = ask_by_voice(db, client, farmer, thread, field, data, media_type, weather)
    return AskOut(thread=thread, message=user_msg, reply=reply)


# ---------- live answers: voice and text arrive together, piece by piece ----------


def _stream(client, turn) -> StreamingResponse:
    lines = (json.dumps(event, ensure_ascii=False) + "\n" for event in live_answer.events(client, turn))
    # X-Accel-Buffering: nginx would otherwise hold the pieces back until the whole answer is done.
    return StreamingResponse(
        lines, media_type="application/x-ndjson", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}
    )


def _thread_and_field(db, farmer, thread_id: int | None, field_id: int | None):
    """One conversation per farmer: the thread asked for, else the farmer's latest one (so yesterday's questions
    carry on, across app restarts and reinstalls). The farm on screen (field_id) says which farm it's about."""
    if thread_id is not None:
        thread = _owned_thread(db, farmer, thread_id)
    else:
        thread = db.scalar(
            select(ChatThread)
            .where(ChatThread.farmer_id == farmer.id)
            .order_by(ChatThread.updated_at.desc(), ChatThread.id.desc())
            .limit(1)
        )
    field = None
    if field_id is not None:
        field = db.get(Field, field_id)
        if field is None or field.farmer_id != farmer.id:
            raise not_found("field")
    return thread, field


@router.post("/messages/stream")
def stream_message(
    body: AskIn,
    farmer: CurrentFarmer,
    db: DbSession,
    client: Annotated[object, Depends(get_ai_client)],
    weather: Annotated[WeatherProvider, Depends(get_weather_provider)],
    voice: bool = False,
):
    """Typed question, answered live (newline-delimited JSON events; see services/ai/live_answer.py).
    ?voice=true: each part comes with the server's voice (audio_url)."""
    thread, field = _thread_and_field(db, farmer, body.thread_id, body.field_id)
    turn = live_answer.prepare(db, farmer, thread, field, weather, voice=voice, question=body.message.strip())
    return _stream(client, turn)


@router.post("/voice/stream")
def stream_voice_message(
    farmer: CurrentFarmer,
    db: DbSession,
    client: Annotated[object, Depends(get_ai_client)],
    weather: Annotated[WeatherProvider, Depends(get_weather_provider)],
    audio: Annotated[UploadFile, File(description="Recording of the question (M4A/AAC/MP3/WAV/OGG), ≤ 5 MB")],
    thread_id: Annotated[int | None, Form()] = None,
    field_id: Annotated[int | None, Form()] = None,
    voice: Annotated[bool, Form()] = False,
):
    """Spoken question, answered live: first a "heard" event (what the AI heard), then the answer's parts."""
    media_type = (audio.content_type or "").split(";")[0].strip().lower()
    if media_type not in AUDIO_TYPES:
        media_type = "audio/mp4"
    elif media_type in ("audio/m4a", "audio/x-m4a"):
        media_type = "audio/mp4"
    thread, field = _thread_and_field(db, farmer, thread_id, field_id)
    data = audio.file.read(live_answer.MAX_AUDIO_BYTES + 1)
    turn = live_answer.prepare(db, farmer, thread, field, weather, voice=voice, audio=data, media_type=media_type)
    return _stream(client, turn)


@router.get("/threads", response_model=list[ThreadOut])
def list_threads(farmer: CurrentFarmer, db: DbSession):
    return db.scalars(
        select(ChatThread)
        .where(ChatThread.farmer_id == farmer.id)
        .order_by(ChatThread.updated_at.desc(), ChatThread.id.desc())
    ).all()


@router.get("/threads/{thread_id}", response_model=ThreadDetailOut)
def get_thread(thread_id: int, farmer: CurrentFarmer, db: DbSession):
    return _owned_thread(db, farmer, thread_id)


@router.delete("/threads/{thread_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_thread(thread_id: int, farmer: CurrentFarmer, db: DbSession):
    db.delete(_owned_thread(db, farmer, thread_id))
    db.commit()
