# ruff: noqa: F811  (pytest fixtures imported from test_assistant are reused as test arguments)
"""Live answers: voice + text arrive together, part by part (services/ai/live_answer.py)."""

import json

import httpx
import pytest

from app.core.config import get_settings
from app.main import app
from app.models import AiUsage, ChatMessage
from app.services.ai.claude import get_ai_client
from app.services.ai.gemini import GeminiClient, StreamDone
from app.services.ai.live_answer import SpeechParts
from tests.test_assistant import FakeClaude, _response, claude, farmer  # noqa: F401  (fixtures)

LONG = (
    "వరి పొలంలో నేల స్వభావాన్ని బట్టి నీరు పెట్టాలి. తేలికపాటి నేలల్లో అయితే రెండు, మూడు రోజులకు ఒకసారి నీరు "
    "అందించాలి. బరువైన నల్లరేగడి నేలల్లో అయితే అయిదు నుంచి ఏడు రోజులకు ఒకసారి సరిపోతుంది. ఈనిక దశలో పొలం "
    "ఎండిపోకుండా చూడండి. ఎకరాకు యాభై కిలోల యూరియా మూడు విడతలుగా వేయండి. వర్షం పడే సూచన ఉంటే ఎరువు "
    "వేయడం ఒక రోజు ఆపండి. మందు పిచికారీ చేసేటప్పుడు మాస్క్, చేతి తొడుగులు వేసుకోండి."
)


def _split(text: str, step: int = 7) -> list[str]:
    s = SpeechParts()
    parts = []
    for i in range(0, len(text), step):  # arrives in small pieces, like a stream
        parts += s.feed(text[i : i + step])
    return parts + s.flush()


def test_parts_first_is_short_and_nothing_is_lost():
    parts = _split(LONG)
    assert len(parts) >= 2
    assert len(parts[0]) <= SpeechParts.FIRST_MAX
    assert all(len(p) <= SpeechParts.MAX for p in parts)
    assert " ".join(parts).split() == LONG.split()
    assert all(p.rstrip().endswith((".", ",")) for p in parts[:-1])  # sentence ends (or a comma for the first)


def test_parts_long_run_without_sentence_end_is_cut():
    run = "పదం " * 300
    parts = _split(run)
    assert all(len(p) <= SpeechParts.MAX for p in parts)
    assert " ".join(parts).split() == run.split()


class FakeStreamer:
    """Shaped like GeminiClient.stream()."""

    def __init__(self, *pieces):
        self.pieces = pieces
        self.requests = []

    def stream(self, **kwargs):
        self.requests.append(kwargs)
        yield from self.pieces
        yield StreamDone("gemini-test", 100, 50)


@pytest.fixture
def streamer():
    holder = {}

    def use(*pieces):
        holder["client"] = FakeStreamer(*pieces)
        app.dependency_overrides[get_ai_client] = lambda: holder["client"]
        return holder["client"]

    return use


def _events(res) -> list[dict]:
    assert res.status_code == 200, res.text
    assert res.headers["content-type"].startswith("application/x-ndjson")
    return [json.loads(line) for line in res.text.splitlines() if line]


def test_typed_question_streams_parts_then_saves(client, claude, farmer, streamer, db_session):
    headers, fid = farmer
    fake = streamer(*[LONG[i : i + 11] for i in range(0, len(LONG), 11)])
    res = client.post(
        "/api/v1/assistant/messages/stream", headers=headers, json={"message": "నీరు ఎప్పుడు?", "field_id": fid}
    )
    events = _events(res)
    parts = [e for e in events if e["type"] == "part"]
    assert len(parts) >= 2 and all(p["audio_url"] is None for p in parts)  # voice not asked for
    done = events[-1]
    assert done["type"] == "done"
    assert done["reply"]["content"].split() == LONG.split()
    assert done["message"]["content"] == "నీరు ఎప్పుడు?"
    assert done["thread"]["field_id"] == fid
    assert fake.requests[0]["models"] == get_settings().gemini_live_models
    with db_session() as db:
        assert db.query(ChatMessage).count() == 2
        usage = db.query(AiUsage).one()
        assert (usage.model, usage.input_tokens, usage.output_tokens) == ("gemini-test", 100, 50)


def test_spoken_question_sends_what_was_heard_first(client, claude, farmer, streamer, monkeypatch):
    headers, _ = farmer
    monkeypatch.setattr(get_settings(), "ai_provider", "gemini")
    streamer("వరి పంటకు నీరు ఎప్ప", "ుడు?\n@", "@\nవారానికి ఒకసారి నీరు పెట్టండి.")
    res = client.post(
        "/api/v1/assistant/voice/stream",
        headers=headers,
        files={"audio": ("q.m4a", b"fake-audio", "audio/mp4")},
    )
    events = _events(res)
    assert events[0] == {"type": "heard", "text": "వరి పంటకు నీరు ఎప్పుడు?"}
    assert [e["text"] for e in events if e["type"] == "part"] == ["వారానికి ఒకసారి నీరు పెట్టండి."]
    assert events[-1]["message"]["content"] == "వరి పంటకు నీరు ఎప్పుడు?"


def test_spoken_question_with_no_speech(client, claude, farmer, streamer, monkeypatch):
    headers, _ = farmer
    monkeypatch.setattr(get_settings(), "ai_provider", "gemini")
    streamer("@@@")
    res = client.post("/api/v1/assistant/voice/stream", headers=headers, files={"audio": ("q.m4a", b"x", "audio/mp4")})
    assert _events(res) == [{"type": "error", "code": "no_speech", "message": "No speech was heard in the recording"}]


def test_voice_parts_carry_audio(client, claude, farmer, streamer, monkeypatch):
    headers, _ = farmer
    monkeypatch.setattr("app.services.ai.live_answer.synthesize", lambda text: f"key{len(text)}")
    streamer(LONG)
    res = client.post("/api/v1/assistant/messages/stream?voice=true", headers=headers, json={"message": "నీరు?"})
    parts = [e for e in _events(res) if e["type"] == "part"]
    assert parts and all(p["audio_url"] == f"/api/v1/tts/audio/key{len(p['text'])}.wav" for p in parts)


def test_busy_voice_service_leaves_the_phone_voice(client, claude, farmer, streamer):
    headers, _ = farmer  # test settings: no Gemini key, so the server voice is unavailable
    streamer("ఒక్క వాక్యం.")
    res = client.post("/api/v1/assistant/messages/stream?voice=true", headers=headers, json={"message": "?"})
    assert [e["audio_url"] for e in _events(res) if e["type"] == "part"] == [None]


def test_non_streaming_provider_still_answers_in_parts(client, claude, farmer):
    headers, _ = farmer  # the `claude` fixture: a one-shot client without stream()
    claude.responses = [_response(text=LONG)]
    res = client.post("/api/v1/assistant/messages/stream", headers=headers, json={"message": "నీరు?"})
    events = _events(res)
    assert events[-1]["reply"]["content"].split() == LONG.split()
    assert len([e for e in events if e["type"] == "part"]) >= 2


def test_daily_limit_is_a_normal_error(client, claude, farmer, streamer, monkeypatch):
    headers, _ = farmer
    monkeypatch.setattr(get_settings(), "ai_farmer_daily_request_limit", 0)
    streamer("x.")
    res = client.post("/api/v1/assistant/messages/stream", headers=headers, json={"message": "?"})
    assert res.status_code == 429 and res.json()["error"]["code"] == "ai_daily_limit"


def test_ai_failure_mid_stream_is_an_error_event(client, claude, farmer):
    headers, _ = farmer

    class Broken:
        def stream(self, **_):
            from app.core.errors import AppError

            raise AppError(503, "ai_busy", "busy")
            yield  # pragma: no cover

    app.dependency_overrides[get_ai_client] = lambda: Broken()
    res = client.post("/api/v1/assistant/messages/stream", headers=headers, json={"message": "?"})
    assert _events(res) == [{"type": "error", "code": "ai_busy", "message": "busy"}]


# ---------- GeminiClient.stream ----------


def _sse(*chunks) -> httpx.Response:
    body = "".join(f"data: {json.dumps(c, ensure_ascii=False)}\r\n\r\n" for c in chunks)
    return httpx.Response(200, content=body.encode(), headers={"content-type": "text/event-stream"})


def _chunk(text, finish=None):
    candidate = {"content": {"parts": [{"text": text}]}}
    if finish:
        candidate["finishReason"] = finish
    return {"candidates": [candidate], "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5}}


def _gemini(handler, models=("m1", "m2")) -> GeminiClient:
    http = httpx.Client(transport=httpx.MockTransport(handler))
    return GeminiClient("g-key", list(models), "https://gemini.test/v1beta/openai/", http=http)


def _run(client: GeminiClient) -> tuple[str, StreamDone]:
    out = list(
        client.stream(
            system=[{"type": "text", "text": "S"}], messages=[{"role": "user", "content": "q"}], max_tokens=100
        )
    )
    return "".join(p for p in out if isinstance(p, str)), out[-1]


def test_gemini_stream_skips_busy_model():
    urls = []

    def handler(request):
        urls.append(request.url.path)
        if "m1" in request.url.path:
            return httpx.Response(503, json={"error": {"message": "high demand"}})
        return _sse(_chunk("నమ"), _chunk("స్తే", "STOP"))

    text, done = _run(_gemini(handler))
    assert text == "నమస్తే" and done.model == "m2"
    assert urls[0].endswith("/models/m1:streamGenerateContent") and urls[1].endswith("/models/m2:streamGenerateContent")


def test_gemini_stream_continues_an_answer_that_was_cut_off():
    bodies = []

    def handler(request):
        bodies.append(json.loads(request.content))
        if len(bodies) == 1:
            return _sse(_chunk("మొదటి సగం "))  # no finish reason: cut off
        return _sse(_chunk("రెండో సగం.", "STOP"))

    text, done = _run(_gemini(handler))
    assert text == "మొదటి సగం రెండో సగం."
    follow_up = bodies[1]["contents"]
    assert follow_up[-2] == {"role": "model", "parts": [{"text": "మొదటి సగం "}]}
    assert "cut off" in follow_up[-1]["parts"][0]["text"]
    assert (done.input_tokens, done.output_tokens) == (20, 10)


def test_gemini_stream_all_busy():
    from app.core.errors import AppError

    client = _gemini(lambda request: httpx.Response(429, json={}))
    with pytest.raises(AppError) as err:
        _run(client)
    assert err.value.code == "ai_busy"
