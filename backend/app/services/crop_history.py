"""The farmer's crop history: fertilisers used, problems faced, and their photos.

Photos are re-encoded as JPEG (which also drops EXIF: GPS location, phone model), shrunk, and stored encrypted in the
private document storage under keys only the server knows. They are served only to their own farmer for now; the
buyers' view (crop listings) will get short-lived links later.
"""

import hashlib
import hmac
import io
import logging
import time
import uuid
from datetime import date, datetime
from zoneinfo import ZoneInfo

from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.i18n import resolve
from app.models import Diagnosis, Farmer, Order, OrderItem, Product
from app.models.crop_history import CropRecord, FarmerPhoto
from app.modules.documents.storage import DocumentStorage
from app.schemas.crop_history import CropRecordOut, PhotoOut, ShopPurchaseOut
from app.schemas.diagnosis import DiagnosisResult
from app.services.serializers import crop_ref

log = logging.getLogger("annadata.crop_history")

IST = ZoneInfo("Asia/Kolkata")
MAX_PHOTO_BYTES = 10 * 1024 * 1024
MAX_PHOTO_PIXELS = 50_000_000  # refuses "decompression bombs"
MAX_PHOTOS_PER_RECORD = 4
# Stored size: a decent JPEG (about 100-200 KB) and a small thumbnail (about 10-20 KB). Location (EXIF) is never kept.
FULL_PX = 1280
FULL_QUALITY = 72
THUMB_PX = 320
THUMB_QUALITY = 70
# Orders that really went through (cash on delivery counts once confirmed).
BOUGHT = ("paid", "shipped", "delivered", "confirmed")
SHOP_KINDS = ("fertilizers",)


def today_ist() -> date:
    return datetime.now(IST).date()


def season_of(d: date) -> tuple[str, int]:
    """Telugu-states seasons: kharif Jun–Oct, rabi Nov–Feb (counted to the year it started), summer Mar–May."""
    if 6 <= d.month <= 10:
        return "kharif", d.year
    if d.month >= 11:
        return "rabi", d.year
    if d.month <= 2:
        return "rabi", d.year - 1
    return "summer", d.year


# ---------- photos ----------


def _new_key() -> str:
    now = datetime.now(IST)
    return f"{now:%Y/%m}/{uuid.uuid4()}"  # the storage's key format


def _jpeg(img: Image.Image, px: int, quality: int) -> bytes:
    copy = img.copy()
    copy.thumbnail((px, px))
    out = io.BytesIO()
    copy.save(out, "JPEG", quality=quality, optimize=True)
    return out.getvalue()


def save_photo(db: Session, storage: DocumentStorage, farmer: Farmer, data: bytes, record: CropRecord) -> FarmerPhoto:
    """Checks, cleans and stores one photo for `record` (not committed)."""
    if len(record.photos) >= MAX_PHOTOS_PER_RECORD:
        raise AppError(422, "too_many_photos", f"At most {MAX_PHOTOS_PER_RECORD} photos per entry")
    photo = store_photo(db, storage, farmer, data)
    record.photos.append(photo)
    return photo


def store_photo(db: Session, storage: DocumentStorage, farmer: Farmer, data: bytes) -> FarmerPhoto:
    """Checks, compresses (FULL_PX / FULL_QUALITY), strips location and stores one photo, encrypted (not committed)."""
    if not data:
        raise AppError(422, "image_required", "Attach a photo")
    if len(data) > MAX_PHOTO_BYTES:
        raise AppError(413, "image_too_large", "Photo must be 10 MB or smaller")
    try:
        img = Image.open(io.BytesIO(data))
        if img.format not in ("JPEG", "PNG", "WEBP"):
            raise AppError(415, "unsupported_image", "Photo must be JPEG, PNG or WebP")
        if img.width * img.height > MAX_PHOTO_PIXELS:
            raise AppError(413, "image_too_large", "Photo is too large")
        img = ImageOps.exif_transpose(img).convert("RGB")  # upright as taken; EXIF itself is not kept
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise AppError(415, "unsupported_image", "Photo must be JPEG, PNG or WebP") from exc

    full = _jpeg(img, FULL_PX, FULL_QUALITY)
    thumb = _jpeg(img, THUMB_PX, THUMB_QUALITY)
    key, thumb_key = _new_key(), _new_key()
    storage.put(key, full)
    storage.put(thumb_key, thumb)
    w, h = Image.open(io.BytesIO(full)).size
    photo = FarmerPhoto(farmer_id=farmer.id, storage_key=key, thumb_key=thumb_key, width=w, height=h, bytes=len(full))
    db.add(photo)
    return photo


def keep_diagnosis_photo(
    db: Session, storage: DocumentStorage, farmer: Farmer, diagnosis: Diagnosis, image: bytes
) -> FarmerPhoto | None:
    """Every Crop Diagnosis photo is kept, compressed, for the Super Admin / Admins and (for crops the farmer sells)
    buyers. Not shown in the farmer's own history unless a problem was found. Never fails the diagnosis."""
    try:
        photo = store_photo(db, storage, farmer, image)
        photo.diagnosis_id = diagnosis.id
        db.commit()
        return photo
    except Exception:
        db.rollback()
        log.exception("Could not keep the photo of diagnosis %s", diagnosis.id)
        return None


def delete_photo_files(storage: DocumentStorage, photos: list[FarmerPhoto]) -> None:
    for p in photos:
        for key in (p.storage_key, p.thumb_key):
            try:
                storage.delete(key)
            except Exception:  # (the row is gone either way; a leftover file is harmless)
                log.warning("Could not delete photo file %s", key)


# ---------- photo links ----------

DAY = 86_400


def _photo_sig(photo_id: int, size: str, exp: int) -> str:
    key = get_settings().jwt_secret.encode()
    return hmac.new(key, f"crop-photo:{photo_id}:{size}:{exp}".encode(), hashlib.sha256).hexdigest()[:32]


def photo_url(photo_id: int, size: str = "full", now: float | None = None) -> str:
    """A link that works without the login token for 1–2 days (phones load images without our headers). The
    expiry is rounded to a day, so the link stays the same all day and the phone's image cache keeps working."""
    exp = (int(now or time.time()) // DAY + 2) * DAY
    sig = _photo_sig(photo_id, size, exp)
    return f"/api/v1/crop-history/photos/{photo_id}?size={size}&exp={exp}&sig={sig}"


def photo_link_ok(photo_id: int, size: str, exp: int | None, sig: str | None) -> bool:
    if not exp or not sig or exp < time.time():
        return False
    return hmac.compare_digest(sig, _photo_sig(photo_id, size, exp))


# ---------- responses ----------


def record_out(db: Session, r: CropRecord, lang: str, book=None) -> CropRecordOut:
    """`book`: the rule book, when listing many entries (loaded once)."""
    from app.modules.croprules.service import RuleBook, check_record, season_records, season_safety
    from app.modules.produce.passport import locked

    book = book or RuleBook.load(db)
    crop = crop_ref(db, r.crop_code, lang)
    check = check_record(book, r, crop.name if crop else None, lang)
    advice = list(check.advice)
    if r.kind == "harvest" and r.plan_id:
        from app.models import CropPlan

        plan = db.get(CropPlan, r.plan_id)
        if plan is not None:
            safety, _ = season_safety(book, plan, season_records(db, plan), crop.name if crop else None, lang,
                                      today_ist())  # fmt: skip
            advice += [a for a in safety.advice if a.safe_from is None or a.safe_from > r.happened_on]
    season, year = season_of(r.happened_on)
    return CropRecordOut(
        id=r.id,
        kind=r.kind,
        happened_on=r.happened_on,
        season=season,
        season_year=year,
        field_id=r.field_id,
        crop=crop,
        name=r.name,
        quantity=r.quantity,
        unit=r.unit,
        treatment=r.treatment,
        notes=r.notes,
        source=r.source,
        verified=r.source == "shop",
        diagnosis_id=r.diagnosis_id,
        plan_id=r.plan_id,
        product_id=check.product.id if check.product else None,
        product=check.product.name if check.product else None,
        advice=advice,
        safe_from=check.safe_from,
        locked=locked(db, r),
        photos=[
            PhotoOut(
                id=p.id,
                url=photo_url(p.id),
                thumb_url=photo_url(p.id, "thumb"),
                width=p.width,
                height=p.height,
            )
            for p in r.photos
        ],
        created_at=r.created_at,
    )


# ---------- shop purchases ----------


def _purchases_query(farmer: Farmer):
    return (
        select(OrderItem, Order)
        .join(Order, OrderItem.order_id == Order.id)
        .join(Product, OrderItem.product_id == Product.id)
        .where(
            Order.farmer_id == farmer.id,
            Order.status.in_(BOUGHT),
            Product.category_code.in_(SHOP_KINDS),
            ~select(CropRecord.id).where(CropRecord.order_item_id == OrderItem.id).exists(),
        )
    )


def shop_purchases(db: Session, farmer: Farmer) -> list[ShopPurchaseOut]:
    rows = db.execute(_purchases_query(farmer).order_by(Order.created_at.desc(), OrderItem.id).limit(50))
    return [
        ShopPurchaseOut(
            order_item_id=item.id,
            order_id=order.id,
            name=resolve(item.name, farmer.preferred_language),
            pack_size=item.pack_size,
            quantity=item.quantity,
            ordered_on=order.created_at.astimezone(IST).date() if order.created_at.tzinfo else order.created_at.date(),
        )
        for item, order in rows
    ]


def shop_purchase(db: Session, farmer: Farmer, order_item_id: int) -> OrderItem:
    row = db.execute(_purchases_query(farmer).where(OrderItem.id == order_item_id)).first()
    if row is None:
        raise AppError(404, "purchase_not_found", "No such fertiliser purchase (or it is already in your history)")
    return row[0]


# ---------- from Crop Diagnosis ----------


def record_from_diagnosis(
    db: Session,
    storage: DocumentStorage,
    farmer: Farmer,
    diagnosis: Diagnosis,
    image: bytes,
    photo: FarmerPhoto | None = None,
) -> CropRecord | None:
    """When Crop Diagnosis found a problem, it goes into the history with its photo. Healthy crops, unclear photos
    and photos that aren't plants add nothing (and their photo isn't kept). Never fails the diagnosis."""
    result = DiagnosisResult.model_validate(diagnosis.result)
    if (
        not result.is_plant_image
        or result.image_quality == "poor"
        or result.health_status == "healthy"
        or result.issue.category == "none"
    ):
        return None
    record = CropRecord(
        farmer_id=farmer.id,
        field_id=diagnosis.field_id,
        crop_code=diagnosis.crop_code,
        kind="disease",
        happened_on=today_ist(),
        name=result.issue.name[:120],
        notes=result.summary[:1000] or None,
        source="diagnosis",
        diagnosis_id=diagnosis.id,
    )
    try:
        from app.modules.produce.passport import attach_season

        db.add(record)
        attach_season(db, record)
        if photo is not None:  # the photo kept for the diagnosis: linked, not stored twice
            record.photos.append(photo)
        else:
            save_photo(db, storage, farmer, image, record)
        db.commit()
    except Exception:  # (the farmer still gets their diagnosis)
        db.rollback()
        log.exception("Could not save diagnosis %s to the crop history", diagnosis.id)
        return None
    return record
