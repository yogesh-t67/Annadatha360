"""The accurate reader: PaddleOCR-VL 1.6 (an open-source document-reading model), run by llama.cpp on our own
server (the `reader` service in docker-compose). Free, and nothing leaves the server.

It reads text far better than the fast reader (Telugu and English columns kept apart), but is slower (~10-15 s per
side on 4 CPU cores; the back's address alone ~3-5 s) and gives no positions: its lines come in reading order. They are laid down the card's text
column, the way the existing rules expect a card to look (checked on real and made-up cards).

One card side at a time (the model has 2 cores); a side waiting longer than the budget is simply not read by it,
and the fast reader's result stands. Any failure → None: this reader can only add, never break a scan.
"""

import base64
import io
import json
import logging
import re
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


_PINCODE = re.compile(r"(?<!\d)[1-9]\d{5}(?!\d)")
_NOT_PIN_LINE = re.compile(r"VID|\d{4}\s?\d{4}\s?\d{4}", re.I)


def address_box(card_lines) -> tuple[float, float, float, float] | None:
    """Where the English address sits on the back (x0, y0, x1, y1, 0–1 of the card), from the fast reader's lines.

    Reading only that part is ~2-3x faster: the model no longer writes out the regional-language address (most of its
    output) or the rest of the card. From the English "Address" label down to the pincode line below it; without a
    label, the right-hand pincode line and the few lines above it. None when it can't be placed: read the whole card.
    """
    lines = [ln for ln in card_lines or [] if ln.x1 > ln.x0]
    pins = [ln for ln in lines if _PINCODE.search(ln.text) and not _NOT_PIN_LINE.search(ln.text)]
    if not pins:
        return None
    label = next((ln for ln in lines if re.search(r"ADDRESS", ln.text, re.I) and ln.text.isascii()), None)
    if label is not None:
        below = [p for p in pins if p.y >= label.y - 0.01 and p.x1 > label.x0]
        if not below:
            return None
        pin = min(below, key=lambda p: p.y)
        # The label's left edge marks the column (the pincode row is sometimes read merged with the Telugu one).
        box = (label.x0 - 0.04, label.y - 0.06, 1.0, pin.y + 0.07)
    else:
        pin = max(pins, key=lambda p: (p.x0, p.y))  # the English column is the right-hand one
        box = (pin.x0 - 0.08, pin.y - 0.40, 1.0, pin.y + 0.07)
    x0, y0, x1, y1 = max(0.0, box[0]), max(0.0, box[1]), min(1.0, box[2]), min(1.0, box[3])
    if x1 - x0 < 0.25 or y1 - y0 < 0.08:
        return None
    return x0, y0, x1, y1


def _crop(img, box):
    from PIL import Image

    if not isinstance(img, Image.Image):
        img = Image.fromarray(img)
    w, h = img.size
    part = img.crop((round(box[0] * w), round(box[1] * h), round(box[2] * w), round(box[3] * h)))
    return part, max(1, round(part.width * FLAT_PX / w))  # same text size as a whole card sent FLAT_PX wide


_CUT_DIGITS = re.compile(r"^[^\w]*\d{1,5}(?=[A-Z][a-z])", re.M)


def _trim_cut_edge(text: str) -> str:
    """The part's left edge can slice the end off the regional column's pincode: "002Guntur" → "Guntur". (A house
    number is never stuck to a capitalised word like that: "4-12, Main Road".)"""
    return _CUT_DIGITS.sub("", text)


def ocr_for(url: str, photo, card_found: bool, box=None):
    """A drop-in OCR function (flattened card → lines) for aadhaar_scan.scan_side.

    When the card's edges were found, the flattened card is read; with `box` (the back's English address), only that
    part, falling back to the whole card if the part's reading has no pincode. When the edges weren't found, the
    "flattened" image is the whole photo squeezed to card shape, which this model reads badly: the whole photo, as
    taken, is read instead.
    """

    def read(flat, upright: bool = False) -> list[OcrLine]:
        text = None
        if card_found and box is not None:
            part, width = _crop(flat, box)
            text = read_text(url, part, width)
            if text is not None and not _PINCODE.search(text):
                text = None  # the address wasn't all in the part: read the whole card
            elif text is not None:
                text = _trim_cut_edge(text)
        if text is None:
            text = read_text(url, flat, FLAT_PX) if card_found else read_text(url, photo, PHOTO_PX)
        if text is None:
            raise Failed
        return as_lines(text)

    return read
