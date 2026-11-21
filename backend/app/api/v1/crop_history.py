"""The farmer's crop history (docs/api/crop-history.md): fertilisers used, problems faced, their photos."""

from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile, status
from pydantic import TypeAdapter, ValidationError
from sqlalchemy import select

from app.api.deps import CurrentFarmer, DbSession, ensure_crop_exists
from app.core.errors import AppError, not_found
from app.core.i18n import resolve
from app.models import Field
from app.models.crop_history import CropRecord, FarmerPhoto
from app.modules.documents.storage import DocumentStorage, get_document_storage
from app.schemas.crop_history import CropRecordOut, CropRecordUpdate, RecordKind, ShopPurchaseOut, Unit
from app.services import crop_history as svc

router = APIRouter(prefix="/crop-history", tags=["crop history"])

Storage = Annotated[DocumentStorage, Depends(get_document_storage)]
_unit = TypeAdapter(Unit)


def _owned(db, farmer, record_id: int) -> CropRecord:
    r = db.get(CropRecord, record_id)
    if r is None or r.farmer_id != farmer.id:
        raise not_found("record")
    return r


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
    kind: RecordKind | None = None,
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
    return [svc.record_out(db, r, farmer.preferred_language) for r in rows]


@router.get("/shop-purchases", response_model=list[ShopPurchaseOut])
def list_shop_purchases(farmer: CurrentFarmer, db: DbSession):
    """Fertilisers bought in the app's shop that aren't in the history yet: adding one makes a verified entry."""
    return svc.shop_purchases(db, farmer)


@router.post("", response_model=CropRecordOut, status_code=status.HTTP_201_CREATED)
def create_record(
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
    photos: Annotated[list[UploadFile] | None, File(description="Up to 4 JPEG/PNG/WebP photos")] = None,
):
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
    )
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
    if not record.name:
        raise AppError(422, "name_required", "Say which fertiliser or which problem")

    db.add(record)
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
    record = _owned(db, farmer, record_id)
    patch = body.model_dump(exclude_unset=True)
    if "name" in patch and record.source == "shop" and patch["name"] != record.name:
        raise AppError(422, "verified_name_locked", "A shop purchase's name can't be changed")
    if "field_id" in patch:
        field = _field(db, farmer, patch["field_id"])
        record.field_id = field.id if field else None
        if field is not None:
            record.crop_code = field.crop_code
    if patch.get("happened_on") is not None:
        _check_date(patch["happened_on"])
        record.happened_on = patch["happened_on"]
    if patch.get("name") is not None:
        record.name = patch["name"].strip() or record.name
    for key in ("quantity", "unit"):
        if key in patch:
            setattr(record, key, patch[key])
    if "treatment" in patch and record.kind == "disease":
        record.treatment = _clean(patch["treatment"])
    if "notes" in patch:
        record.notes = _clean(patch["notes"])
    db.commit()
    db.refresh(record)
    return svc.record_out(db, record, farmer.preferred_language)


@router.delete("/{record_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_record(record_id: int, farmer: CurrentFarmer, db: DbSession, storage: Storage):
    record = _owned(db, farmer, record_id)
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
    record = _owned(db, farmer, record_id)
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
    farmer: CurrentFarmer,
    db: DbSession,
    storage: Storage,
    size: Literal["full", "thumb"] = "full",
):
    p = _owned_photo(db, farmer, photo_id)
    data = storage.get(p.thumb_key if size == "thumb" else p.storage_key)
    # Private to this farmer: the phone may cache it, shared caches may not.
    return Response(data, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=86400"})


@router.delete("/photos/{photo_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_photo(photo_id: int, farmer: CurrentFarmer, db: DbSession, storage: Storage):
    p = _owned_photo(db, farmer, photo_id)
    db.delete(p)
    db.commit()
    svc.delete_photo_files(storage, [p])
