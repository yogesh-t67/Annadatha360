"""Finding the card in a photo and flattening it, like a document scanner.

detect_corners: the 4 corners of the card (OpenCV edges + contours; the admin can drag them before confirming).
flatten: perspective-corrects the photo to a straight card of ID-1 proportions, so every word on it has a known
position on the card — which is what lets the layout model (aadhaar_layout.py) tell the name from the father's name.
"""

from dataclasses import dataclass

import numpy as np

CARD_RATIO = 85.6 / 54  # ID-1 card
FLAT_WIDTH = 1600
FLAT_HEIGHT = round(FLAT_WIDTH / CARD_RATIO)

Point = tuple[float, float]


@dataclass
class Corners:
    points: list[Point]  # top-left, top-right, bottom-right, bottom-left; 0–1 of the photo's width / height
    found: bool  # False: a card shape wasn't found, these are a guess the admin should drag into place


def _order(pts: np.ndarray) -> np.ndarray:
    """Top-left, top-right, bottom-right, bottom-left."""
    s = pts.sum(axis=1)
    d = np.diff(pts, axis=1).ravel()
    return np.array([pts[np.argmin(s)], pts[np.argmin(d)], pts[np.argmax(s)], pts[np.argmax(d)]], dtype=np.float32)


def _card_like(quad: np.ndarray, area_total: float) -> bool:
    import cv2

    area = cv2.contourArea(quad.astype(np.float32))
    if area < 0.12 * area_total:
        return False
    tl, tr, br, bl = quad
    w = (np.linalg.norm(tr - tl) + np.linalg.norm(br - bl)) / 2
    h = (np.linalg.norm(bl - tl) + np.linalg.norm(br - tr)) / 2
    if min(w, h) == 0:
        return False
    ratio = max(w, h) / min(w, h)
    return 1.2 <= ratio <= 2.1  # a card seen at an angle is still roughly 1.6 : 1


def _refine(quad: np.ndarray, edges: np.ndarray) -> np.ndarray:
    """Exact corners, the way document scanners get them: fit a straight line to the edge pixels along each side
    (ignoring the rounded ends), then intersect neighbouring sides. Follows perspective, and isn't fooled by a card's
    rounded corners the way a rectangle fitted around the outline is. Falls back to the rough quad if unsure."""
    import cv2

    h, w = edges.shape
    ys, xs = np.nonzero(edges)
    pts = np.stack([xs, ys], axis=1).astype(np.float32)
    band = 0.025 * max(h, w)
    sides = []
    for i in range(4):
        a, b = quad[i], quad[(i + 1) % 4]
        length = float(np.linalg.norm(b - a))
        if length < 20:
            return quad
        u = (b - a) / length
        n = np.array([-u[1], u[0]], dtype=np.float32)
        rel = pts - a
        along, across = rel @ u, np.abs(rel @ n)
        near = (along > 0.12 * length) & (along < 0.88 * length) & (across < band)
        if near.sum() < 25:
            return quad
        vx, vy, x0, y0 = cv2.fitLine(pts[near], cv2.DIST_HUBER, 0, 0.01, 0.01).ravel()
        sides.append((np.array([x0, y0], dtype=np.float64), np.array([vx, vy], dtype=np.float64)))
    corners = []
    for i in range(4):  # corner i is where side i-1 ends and side i starts
        (p1, d1), (p2, d2) = sides[i - 1], sides[i]
        m = np.array([d1, -d2]).T
        if abs(np.linalg.det(m)) < 1e-6:
            return quad
        s = np.linalg.solve(m, p2 - p1)
        corners.append(p1 + s[0] * d1)
    refined = np.array(corners, dtype=np.float32)
    if not cv2.isContourConvex(refined.reshape(-1, 1, 2)):
        return quad
    if float(np.max(np.linalg.norm(refined - quad, axis=1))) > 0.08 * max(h, w):
        return quad
    return _order(refined)


def detect_corners(img) -> Corners:
    import cv2

    rgb = np.asarray(img.convert("RGB"))
    h0, w0 = rgb.shape[:2]
    scale = min(1.0, 1200 / max(h0, w0))
    small = cv2.resize(rgb, (int(w0 * scale), int(h0 * scale)), interpolation=cv2.INTER_AREA) if scale < 1 else rgb
    gray = cv2.GaussianBlur(cv2.cvtColor(small, cv2.COLOR_RGB2GRAY), (5, 5), 0)
    total = float(gray.shape[0] * gray.shape[1])

    candidates = []
    median = float(np.median(gray))
    edge_sets = [
        cv2.Canny(gray, max(10, int(0.66 * median)), min(255, int(1.33 * median))),
        cv2.Canny(gray, 30, 100),
    ]
    _, otsu = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    edge_sets.append(cv2.morphologyEx(otsu, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)))
    for edges in edge_sets:
        edges = cv2.dilate(edges, np.ones((3, 3), np.uint8), iterations=2)
        contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for c in sorted(contours, key=cv2.contourArea, reverse=True)[:6]:
            peri = cv2.arcLength(c, True)
            approx = cv2.approxPolyDP(c, 0.02 * peri, True)
            if len(approx) == 4 and cv2.isContourConvex(approx):
                quad = _order(approx.reshape(4, 2).astype(np.float32))
            else:  # rounded card corners: fall back to the tightest rotated rectangle
                quad = _order(cv2.boxPoints(cv2.minAreaRect(c)).astype(np.float32))
            if _card_like(quad, total):
                candidates.append(quad)
    # The card is the biggest card-shaped outline that isn't simply the whole photo.
    candidates = [q for q in candidates if cv2.contourArea(q) < 0.97 * total]
    best = max(candidates, key=lambda q: cv2.contourArea(q)) if candidates else None
    # A photo that already IS the card (cropped, or a scan): the only outlines inside are its photo or text boxes.
    photo_ratio = max(w0, h0) / min(w0, h0)
    if 1.35 <= photo_ratio <= 1.85 and (best is None or cv2.contourArea(best) < 0.45 * total):
        return Corners([(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)], True)
    if best is not None:
        fine = cv2.Canny(gray, max(10, int(0.66 * median)), min(255, int(1.33 * median))) | cv2.Canny(gray, 30, 100)
        best = _refine(best, fine)
        pts = best / np.array([small.shape[1], small.shape[0]], dtype=np.float32)
        return Corners([(float(x), float(y)) for x, y in np.clip(pts, 0, 1)], True)
    m = 0.06
    return Corners([(m, m), (1 - m, m), (1 - m, 1 - m), (m, 1 - m)], False)


def homography(corners: list[Point], width: int, height: int) -> np.ndarray:
    """Photo pixels → flattened-card pixels."""
    import cv2

    src = np.array([(x * width, y * height) for x, y in corners], dtype=np.float32)
    dst = np.array([(0, 0), (FLAT_WIDTH, 0), (FLAT_WIDTH, FLAT_HEIGHT), (0, FLAT_HEIGHT)], dtype=np.float32)
    return cv2.getPerspectiveTransform(src, dst)


def flatten(img, corners: list[Point]):
    """The card cut out of the photo and straightened, FLAT_WIDTH × FLAT_HEIGHT."""
    import cv2
    from PIL import Image

    rgb = np.asarray(img.convert("RGB"))
    m = homography(corners, rgb.shape[1], rgb.shape[0])
    flat = cv2.warpPerspective(
        rgb, m, (FLAT_WIDTH, FLAT_HEIGHT), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE
    )
    return Image.fromarray(flat)


def map_points(m: np.ndarray, points: list[Point]) -> list[Point]:
    """Photo pixel points → flattened-card pixel points."""
    import cv2

    if not points:
        return []
    arr = np.array(points, dtype=np.float32).reshape(-1, 1, 2)
    return [(float(x), float(y)) for x, y in cv2.perspectiveTransform(arr, m).reshape(-1, 2)]
