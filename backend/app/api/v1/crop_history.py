"""The farmer's crop history (docs/api/crop-history.md): fertilisers used, problems faced, their photos."""

import logging
from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile, status
from pydantic import TypeAdapter, ValidationError
from sqlalchemy import select

from app.api.deps import CurrentFarmer, DbSession, OptionalFarmer, ensure_crop_exists
from app.core.errors import AppError, not_found
from app.core.i18n import resolve
from app.models import Field
from app.models.crop_history import CropRecord, FarmerPhoto
from app.modules.croprules.models import AgroProduct
from app.modules.croprules.service import RuleBook
from app.modules.documents.storage import DocumentStorage, get_document_storage
from app.modules.produce.passport import attach_season, locked
from app.schemas.crop_history import (
    NAME_REQUIRED,
    AnyKind,
    CropRecordOut,
    CropRecordUpdate,
    RecordKind,
    ShopPurchaseOut,
    Unit,
)
from app.services import crop_history as svc
from app.services.ai import crop_photo
from app.services.ai.claude import get_ai_client

router = APIRouter(prefix="/crop-history", tags=["crop history"])
log = logging.getLogger("annadata.crop_history")
AiClient = Annotated[object, Depends(get_ai_client)]


def optional_ai_client():
    """The AI client, or None when AI isn't set up: a photo is saved even then (unnamed)."""
    try:
        return get_ai_client()
    except AppError:
        return None


OptionalAiClient = Annotated[object | None, Depends(optional_ai_client)]
AUDIO_TYPES = {"audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac", "audio/mpeg", "audio/wav", "audio/x-wav",
               "audio/ogg", "audio/webm", "audio/3gpp"}  # fmt: skip

Storage = Annotated[DocumentStorage, Depends(get_document_storage)]
_unit = TypeAdapter(Unit)


def _owned(db, farmer, record_id: int) -> CropRecord:
    r = db.get(CropRecord, record_id)
    if r is None or r.farmer_id != farmer.id:
        raise not_found("record")
    return r


def _editable(db, farmer, record_id: int) -> CropRecord:
    r = _owned(db, farmer, record_id)
    if locked(db, r):
        raise AppError(409, "season_locked", "This season is finished; its entries can't be changed")
    return r


def _product(db, product_id: int | None) -> AgroProduct | None:
    if product_id is None:
        return None
    p = db.get(AgroProduct, product_id)
    if p is None:
        raise not_found("product")
    return p


def _field(db, farmer, field_id: int | None) -> Field | None:
    if field_id is None:
        return None
    field = db.get(Field, field_id)
    if field is None or field.farmer_id != farmer.id:
        raise not_found("field")
    return field


def _check_date(d: date) -> None:
    if d > svc.today_ist():
        raise AppError(422, "date_in_future", "The date can't be in the future")


def _clean(text: str | None) -> str | None:
    return (text or "").strip() or None


@router.get("", response_model=list[CropRecordOut])
def list_records(
    farmer: CurrentFarmer,
    db: DbSession,
    kind: AnyKind | None = None,
    field_id: int | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 200,
):
    """Newest first. The app groups them by season."""
    q = select(CropRecord).where(CropRecord.farmer_id == farmer.id)
    if kind is not None:
        q = q.where(CropRecord.kind == kind)
    if field_id is not None:
        q = q.where(CropRecord.field_id == field_id)
    rows = db.scalars(q.order_by(CropRecord.happened_on.desc(), CropRecord.id.desc()).limit(limit))
    book = RuleBook.load(db)
    return [svc.record_out(db, r, farmer.preferred_language, book) for r in rows]


@router.get("/shop-purchases", response_model=list[ShopPurchaseOut])
def list_shop_purchases(farmer: CurrentFarmer, db: DbSession):
    """Fertilisers bought in the app's shop that aren't in the history yet: adding one makes a verified entry."""
    return svc.shop_purchases(db, farmer)


@router.post("/snap", response_model=CropRecordOut, status_code=status.HTTP_201_CREATED)
def snap(
    response: Response,
    farmer: CurrentFarmer,
    db: DbSession,
    storage: Storage,
    client: OptionalAiClient,
    photo: Annotated[UploadFile, File(description="JPEG, PNG or WebP, ≤ 10 MB")],
    client_id: Annotated[str | None, Form(max_length=40)] = None,
    taken_on: Annotated[date | None, Form()] = None,
    field_id: Annotated[int | None, Form()] = None,
    crop_code: Annotated[str | None, Form()] = None,
    kind: Annotated[RecordKind | None, Form()] = None,
    name: Annotated[str | None, Form(max_length=120)] = None,
    notes: Annotated[str | None, Form(max_length=1000)] = None,
    product_id: Annotated[int | None, Form(description="Rule-book product (pesticide / fertiliser)")] = None,
    quantity: Annotated[Decimal | None, Form(gt=0, max_digits=10, decimal_places=2)] = None,
    unit: Annotated[Unit | None, Form()] = None,
):
    """A photo with whatever the farmer filled in (crop, fertiliser or disease and its name, notes). When they gave
    no name, the AI names it from the photo (fertiliser bag → the product, sick plant → the problem, anything else →
    an unnamed field photo). Photos taken offline arrive later with the phone's `client_id`; sending the same one
    again returns the entry already made instead of a second one."""
    client_id = _clean(client_id)
    if client_id:
        existing = db.scalar(select(CropRecord).where(CropRecord.client_id == client_id))
        if existing is not None:
            if existing.farmer_id != farmer.id:
                raise AppError(409, "client_id_taken", "Use a new client_id")
            response.status_code = status.HTTP_200_OK
            return svc.record_out(db, existing, farmer.preferred_language)
    field = None
    try:
        field = _field(db, farmer, field_id)
    except AppError:
        field = None  # a farm deleted while the photo waited offline: keep the photo anyway
    try:
        ensure_crop_exists(db, crop_code)
    except AppError:
        crop_code = None
    happened_on = taken_on or svc.today_ist()
    if happened_on > svc.today_ist():
        happened_on = svc.today_ist()  # a phone clock running ahead
    record = CropRecord(
        farmer_id=farmer.id,
        field_id=field.id if field else None,
        crop_code=crop_code or (field.crop_code if field else None),
        kind=kind or "photo",
        happened_on=happened_on,
        name=_clean(name) or "",
        notes=_clean(notes),
        source="snap",
        client_id=client_id,
        quantity=quantity,
        unit=unit,
    )
    try:
        product = _product(db, product_id) if kind in ("pesticide", "fertilizer") else None
    except AppError:
        product = None  # removed from the rule book while the photo waited offline
    if product is not None:
        record.product_id = product.id
        record.name = record.name or product.name
    db.add(record)
    attach_season(db, record)
    saved = svc.save_photo(db, storage, farmer, photo.file.read(svc.MAX_PHOTO_BYTES + 1), record)
    db.commit()
    db.refresh(record)

    # No name given: the AI names it. Any AI trouble (down, over budget, unreadable) leaves it unnamed.
    if record.name:
        return svc.record_out(db, record, farmer.preferred_language)
    try:
        if client is None:
            raise AppError(503, "ai_not_configured", "AI is not configured")
        crop = svc.crop_ref(db, record.crop_code, "en")
        label = crop_photo.label_photo(db, client, farmer, storage.get(saved.storage_key), crop.name if crop else None)
        if kind is None or label.kind == kind:  # the farmer's own choice of fertiliser/disease wins
            record.kind, record.name = label.kind, label.name
            attach_season(db, record)
            db.commit()
    except AppError as exc:
        log.info("Crop photo %s left unlabelled: %s", record.id, exc.code)
        db.rollback()
    db.refresh(record)
    return svc.record_out(db, record, farmer.preferred_language)


@router.post("/{record_id}/voice", response_model=CropRecordOut)
def voice_note(
    record_id: int,
    farmer: CurrentFarmer,
    db: DbSession,
    client: AiClient,
    audio: Annotated[UploadFile, File(description="Spoken note (M4A/AAC/MP3/WAV/OGG), ≤ 5 MB")],
):
    """A spoken note about the photo → text, added to the entry's notes."""
    record = _editable(db, farmer, record_id)
    media_type = (audio.content_type or "").split(";")[0].strip().lower()
    if media_type not in AUDIO_TYPES or media_type in ("audio/m4a", "audio/x-m4a"):
        media_type = "audio/mp4"  # phones send M4A, sometimes labelled application/octet-stream
    text = crop_photo.transcribe(db, client, farmer, audio.file.read(crop_photo.MAX_AUDIO_BYTES + 1), media_type)
    record.notes = "\n".join([record.notes, text])[:1000] if record.notes else text
    db.commit()
    db.refresh(record)
    return svc.record_out(db, record, farmer.preferred_language)


@router.post("", response_model=CropRecordOut, status_code=status.HTTP_201_CREATED)
def create_record(
    response: Response,
    farmer: CurrentFarmer,
    db: DbSession,
    storage: Storage,
    kind: Annotated[RecordKind, Form()],
    happened_on: Annotated[date | None, Form()] = None,
    name: Annotated[str | None, Form(max_length=120)] = None,
    quantity: Annotated[Decimal | None, Form(gt=0, max_digits=10, decimal_places=2)] = None,
    unit: Annotated[str | None, Form()] = None,
    treatment: Annotated[str | None, Form(max_length=1000)] = None,
    notes: Annotated[str | None, Form(max_length=1000)] = None,
    field_id: Annotated[int | None, Form()] = None,
    crop_code: Annotated[str | None, Form()] = None,
    order_item_id: Annotated[int | None, Form()] = None,
    product_id: Annotated[int | None, Form(description="Rule-book product (pesticide / fertiliser)")] = None,
    client_id: Annotated[str | None, Form(max_length=40)] = None,
    photos: Annotated[list[UploadFile] | None, File(description="Up to 4 JPEG/PNG/WebP photos")] = None,
):
    client_id = _clean(client_id)
    if client_id:  # saved offline and sent again after a lost reply: the entry already made
        existing = db.scalar(select(CropRecord).where(CropRecord.client_id == client_id))
        if existing is not None:
            if existing.farmer_id != farmer.id:
                raise AppError(409, "client_id_taken", "Use a new client_id")
            response.status_code = status.HTTP_200_OK
            return svc.record_out(db, existing, farmer.preferred_language)
    field = _field(db, farmer, field_id)
    ensure_crop_exists(db, crop_code)
    happened_on = happened_on or svc.today_ist()
    _check_date(happened_on)
    unit = _clean(unit)
    if unit is not None:
        try:
            _unit.validate_python(unit)
        except ValidationError as exc:
            raise AppError(422, "invalid_unit", "Unknown unit") from exc
    photos = [p for p in photos or [] if p.filename or p.size]
    if len(photos) > svc.MAX_PHOTOS_PER_RECORD:
        raise AppError(422, "too_many_photos", f"At most {svc.MAX_PHOTOS_PER_RECORD} photos per entry")

    record = CropRecord(
        farmer_id=farmer.id,
        field_id=field.id if field else None,
        crop_code=crop_code or (field.crop_code if field else None),
        kind=kind,
        happened_on=happened_on,
        name=_clean(name) or "",
        quantity=quantity,
        unit=unit,
        treatment=_clean(treatment) if kind == "disease" else None,
        notes=_clean(notes),
        source="farmer",
        client_id=client_id,
    )
    product = _product(db, product_id) if kind in ("pesticide", "fertilizer") else None
    if product is not None:
        record.product_id = product.id
        record.name = record.name or product.name
    if order_item_id is not None:
        if kind != "fertilizer":
            raise AppError(422, "shop_purchase_fertilizer_only", "Only fertilisers can come from shop purchases")
        item = svc.shop_purchase(db, farmer, order_item_id)
        # The name comes from the order, not the app: that's what makes it "verified".
        record.name = f"{resolve(item.name, farmer.preferred_language)} ({item.pack_size})"[:120]
        record.order_item_id = item.id
        record.source = "shop"
        if quantity is None:
            record.quantity, record.unit = Decimal(item.quantity), "packet"
    if not record.name and kind in NAME_REQUIRED:
        raise AppError(422, "name_required", "Say which fertiliser, pesticide or problem")

    db.add(record)
    attach_season(db, record)
    for upload in photos:
        svc.save_photo(db, storage, farmer, upload.file.read(svc.MAX_PHOTO_BYTES + 1), record)
    db.commit()
    db.refresh(record)
    return svc.record_out(db, record, farmer.preferred_language)


@router.get("/{record_id}", response_model=CropRecordOut)
def get_record(record_id: int, farmer: CurrentFarmer, db: DbSession):
    return svc.record_out(db, _owned(db, farmer, record_id), farmer.preferred_language)


@router.patch("/{record_id}", response_model=CropRecordOut)
def update_record(record_id: int, body: CropRecordUpdate, farmer: CurrentFarmer, db: DbSession):
    record = _editable(db, farmer, record_id)
    patch = body.model_dump(exclude_unset=True)
    if record.source == "shop" and (
        ("name" in patch and patch["name"] != record.name) or ("kind" in patch and patch["kind"] != record.kind)
    ):
        raise AppError(422, "verified_name_locked", "A shop purchase's name can't be changed")
    if patch.get("kind") is not None and patch["kind"] != record.kind:
        record.kind = patch["kind"]
        if record.kind == "photo":
            record.name = ""
        if record.kind != "disease":
            record.treatment = None
    if "field_id" in patch:
        field = _field(db, farmer, patch["field_id"])
        record.field_id = field.id if field else None
        if field is not None:
            record.crop_code = field.crop_code
    if patch.get("happened_on") is not None:
        _check_date(patch["happened_on"])
        record.happened_on = patch["happened_on"]
    if patch.get("name") is not None:
        # Only an unnamed field photo may have no name.
        record.name = patch["name"].strip() or ("" if record.kind == "photo" else record.name)
    for key in ("quantity", "unit"):
        if key in patch:
            setattr(record, key, patch[key])
    if "treatment" in patch and record.kind == "disease":
        record.treatment = _clean(patch["treatment"])
    if "notes" in patch:
        record.notes = _clean(patch["notes"])
    if "product_id" in patch:
        product = _product(db, patch["product_id"])
        record.product_id = product.id if product else None
        if product is not None and not patch.get("name"):
            record.name = product.name
    if record.kind not in ("pesticide", "fertilizer"):
        record.product_id = None
    if {"field_id", "kind", "happened_on"} & patch.keys():
        attach_season(db, record)
    db.commit()
    db.refresh(record)
    return svc.record_out(db, record, farmer.preferred_language)


@router.delete("/{record_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_record(record_id: int, farmer: CurrentFarmer, db: DbSession, storage: Storage):
    record = _editable(db, farmer, record_id)
    photos = list(record.photos)
    db.delete(record)
    db.commit()
    svc.delete_photo_files(storage, photos)


@router.post("/{record_id}/photos", response_model=CropRecordOut, status_code=status.HTTP_201_CREATED)
def add_photo(
    record_id: int,
    farmer: CurrentFarmer,
    db: DbSession,
    storage: Storage,
    photo: Annotated[UploadFile, File(description="JPEG, PNG or WebP, ≤ 10 MB")],
):
    record = _editable(db, farmer, record_id)
    svc.save_photo(db, storage, farmer, photo.file.read(svc.MAX_PHOTO_BYTES + 1), record)
    db.commit()
    db.refresh(record)
    return svc.record_out(db, record, farmer.preferred_language)


def _owned_photo(db, farmer, photo_id: int) -> FarmerPhoto:
    p = db.get(FarmerPhoto, photo_id)
    if p is None or p.farmer_id != farmer.id:
        raise not_found("photo")
    return p


@router.get("/photos/{photo_id}", response_class=Response)
def get_photo(
    photo_id: int,
    farmer: OptionalFarmer,
    db: DbSession,
    storage: Storage,
    size: Literal["full", "thumb"] = "full",
    exp: int | None = None,
    sig: str | None = None,
):
    """With the signed link from the entry (exp + sig), or the owner's bearer token."""
    if svc.photo_link_ok(photo_id, size, exp, sig):
        p = db.get(FarmerPhoto, photo_id)
        if p is None:
            raise not_found("photo")
    elif farmer is None:
        raise AppError(401, "unauthorized", "Missing bearer token or valid photo link")
    else:
        p = _owned_photo(db, farmer, photo_id)
    data = storage.get(p.thumb_key if size == "thumb" else p.storage_key)
    # Private to this farmer: the phone may cache it, shared caches may not.
    return Response(data, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=86400"})


@router.delete("/photos/{photo_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_photo(photo_id: int, farmer: CurrentFarmer, db: DbSession, storage: Storage):
    p = _owned_photo(db, farmer, photo_id)
    if p.record is not None and locked(db, p.record):
        raise AppError(409, "season_locked", "This season is finished; its entries can't be changed")
    db.delete(p)
    db.commit()
    svc.delete_photo_files(storage, [p])
