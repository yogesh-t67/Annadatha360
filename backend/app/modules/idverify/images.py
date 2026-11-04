"""Opening uploaded card photos, and finding the QR code in them. Images are only ever held in memory."""

import io

from app.core.errors import AppError

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 40_000_000  # a 12 MP phone photo is ~12 M; anything far bigger is not a card photo


def open_image(data: bytes):
    from PIL import Image, ImageOps

    if not data:
        raise AppError(422, "empty_file", "The file is empty")
    if len(data) > MAX_UPLOAD_BYTES:
        raise AppError(413, "file_too_large", "The photo is larger than 10 MB")
    try:
        img = Image.open(io.BytesIO(data))
        if img.format not in {"JPEG", "PNG", "WEBP"}:
            raise AppError(415, "unsupported_file_type", "Upload a JPG, PNG or WebP photo of the card")
        if img.width * img.height > MAX_PIXELS:
            raise AppError(413, "image_too_large", "The photo is too large. Take it again at a normal size.")
        img.load()
    except AppError:
        raise
    except Exception:
        raise AppError(415, "unsupported_file_type", "Upload a JPG, PNG or WebP photo of the card") from None
    # Phones store photos sideways and record the rotation separately.
    return ImageOps.exif_transpose(img).convert("RGB")


def find_qr_texts(img) -> list[str]:
    """Every QR code found in the photo, trying a few clean-ups if the first look finds none."""
    import zxingcpp
    from PIL import ImageOps

    def scan(image) -> list[str]:
        found = zxingcpp.read_barcodes(image, formats=zxingcpp.BarcodeFormat.QRCode)
        return [r.text for r in found if r.text]

    gray = img.convert("L")
    attempts = [lambda: img, lambda: ImageOps.autocontrast(gray, cutoff=1)]
    if max(img.size) < 1600:  # a small photo of a dense QR: give the reader more pixels per square
        attempts.append(lambda: ImageOps.autocontrast(gray, cutoff=1).resize((img.width * 2, img.height * 2)))
    if max(img.size) > 3000:
        attempts.append(lambda: gray.reduce(2))
    for attempt in attempts:
        texts = scan(attempt())
        if texts:
            return texts
    # Last try: find where the QR is, cut it out, enlarge and sharpen it. A dense Aadhaar QR that fills only a third
    # of a card photo often has too few pixels per square for a first look.
    for region in _qr_regions(gray):
        for prepared in _enhanced(region):
            texts = scan(prepared)
            if texts:
                return texts
    return []


def _qr_regions(gray) -> list:
    """Crops of the photo where a QR seems to be (located on a small copy, cut from the full-size one)."""
    import cv2
    import numpy as np

    full = np.asarray(gray)
    h, w = full.shape
    scale = min(1.0, 1200 / max(h, w))
    small = cv2.resize(full, (int(w * scale), int(h * scale))) if scale < 1 else full
    try:
        found, points = cv2.QRCodeDetector().detect(small)
    except cv2.error:
        found, points = False, None
    boxes = []
    if found and points is not None:
        pts = points.reshape(-1, 2) / scale
        x0, y0 = pts.min(axis=0)
        x1, y1 = pts.max(axis=0)
        boxes.append((x0, y0, x1, y1))
    # Aadhaar backs put the QR on the right; if the detector missed it, try the right half too.
    boxes.append((w * 0.45, 0, w, h))
    crops = []
    for x0, y0, x1, y1 in boxes:
        m = 0.12 * max(x1 - x0, y1 - y0)
        box = (max(0, int(x0 - m)), max(0, int(y0 - m)), min(w, int(x1 + m)), min(h, int(y1 + m)))
        if box[2] - box[0] > 60 and box[3] - box[1] > 60:
            crops.append(gray.crop(box))
    return crops


def _enhanced(region):
    from PIL import Image, ImageFilter, ImageOps

    side = max(region.size)
    if side < 1600:
        f = 1600 / side
        region = region.resize((int(region.width * f), int(region.height * f)), Image.LANCZOS)
    region = ImageOps.autocontrast(region, cutoff=1)
    yield region
    sharp = region.filter(ImageFilter.UnsharpMask(radius=2, percent=160, threshold=2))
    yield sharp
    yield sharp.point(lambda p: 255 if p > 128 else 0)  # black and white only
