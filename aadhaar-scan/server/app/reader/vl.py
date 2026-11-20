"""The accurate reader: PaddleOCR-VL 1.6 (an open-source document-reading model), run by llama.cpp on our own
server (the `reader` service in docker-compose). Free, and nothing leaves the server.

It reads text far better than the fast reader (Telugu and English columns kept apart), but is slower (~10-15 s per
side on 2 CPU cores) and gives no positions: its lines come in reading order. They are laid down the card's text
column, the way the existing rules expect a card to look (checked on real and made-up cards).

One card side at a time (the model has 2 cores); a side waiting longer than the budget is simply not read by it,
and the fast reader's result stands. Any failure → None: this reader can only add, never break a scan.
"""

import base64
import io
import json
import logging
import threading
import time
import urllib.request

from app.reader.card_geometry import FLAT_HEIGHT, FLAT_WIDTH
from app.reader.pan import OcrLine

log = logging.getLogger("aadhaar_scan.vl")

FLAT_PX = 800  # a flattened card is sent this wide (wider is slower and no better)
PHOTO_PX = 1000  # the whole photo, when the card's edges weren't found, needs a little more
BUDGET_S = 60.0  # waiting for a turn + reading; the app gives up after 120 s
MAX_TOKENS = 512

_one_at_a_time = threading.Semaphore(1)


def _resized(img, width: int):
    from PIL import Image

    if not isinstance(img, Image.Image):
        img = Image.fromarray(img)
    img = img.convert("RGB")
    if img.width > width:
        img = img.resize((width, round(img.height * width / img.width)))
    return img


def read_text(url: str, img, width: int, budget_s: float = BUDGET_S) -> str | None:
    """The model's plain-text reading of an image, or None (busy past the budget, timed out, or failed)."""
    start = time.monotonic()
    if not _one_at_a_time.acquire(timeout=budget_s):
        log.warning("accurate reader busy: skipped")
        return None
    try:
        left = budget_s - (time.monotonic() - start)
        if left < 5:
            return None
        buf = io.BytesIO()
        _resized(img, width).save(buf, "JPEG", quality=92)
        body = {
            "temperature": 0,
            "max_tokens": MAX_TOKENS,
            "cache_prompt": False,
            "messages": [{"role": "user", "content": [
                {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()}},
                {"type": "text", "text": "OCR:"},
            ]}],
        }  # fmt: skip
        req = urllib.request.Request(
            url.rstrip("/") + "/v1/chat/completions", json.dumps(body).encode(), {"Content-Type": "application/json"}
        )
        with urllib.request.urlopen(req, timeout=left) as r:
            return json.loads(r.read())["choices"][0]["message"]["content"]
    except Exception as e:  # noqa: BLE001 - never break a scan
        log.warning("accurate reader failed: %s", type(e).__name__)
        return None
    finally:
        _one_at_a_time.release()


def as_lines(text: str) -> list[OcrLine]:
    """Reading-order lines, laid down the card's text column (right of the photo)."""
    texts = [t.strip() for t in text.splitlines() if t.strip()]
    n = max(len(texts) - 1, 1)
    return [
        OcrLine(t, 0.95, FLAT_HEIGHT * (0.12 + 0.83 * i / n), FLAT_WIDTH * 0.35, FLAT_WIDTH * 0.9)
        for i, t in enumerate(texts)
    ]


class Failed(Exception):
    """The accurate reader gave nothing: the scan keeps the fast reader's result."""


def ocr_for(url: str, photo, card_found: bool):
    """A drop-in OCR function (flattened card → lines) for aadhaar_scan.scan_side.

    When the card's edges were found, the flattened card is read. When they weren't, the "flattened" image is the
    whole photo squeezed to card shape, which this model reads badly: the whole photo, as taken, is read instead.
    """

    def read(flat, upright: bool = False) -> list[OcrLine]:
        text = read_text(url, flat, FLAT_PX) if card_found else read_text(url, photo, PHOTO_PX)
        if text is None:
            raise Failed
        return as_lines(text)

    return read
