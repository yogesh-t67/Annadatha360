from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from app.modules.croprules.service import AdviceOut
from app.schemas.farmer import CropRef

# What the farmer can log. Sowing starts a season, harvest records a picking; together a season's entries are its
# Crop Passport.
RecordKind = Literal["sowing", "fertilizer", "pesticide", "disease", "irrigation", "harvest"]
AnyKind = Literal["sowing", "fertilizer", "pesticide", "disease", "irrigation", "harvest", "photo"]  # photo: unnamed
NAME_REQUIRED = ("fertilizer", "pesticide", "disease")  # the others may be just a date (and a photo)
Unit = Literal["kg", "g", "bag", "litre", "ml", "packet", "quintal", "tonne"]
Season = Literal["kharif", "rabi", "summer"]


class PhotoOut(BaseModel):
    id: int
    url: str  # full size; needs the farmer's bearer token
    thumb_url: str
    width: int
    height: int


class CropRecordOut(BaseModel):
    id: int
    kind: AnyKind
    happened_on: date
    season: Season
    season_year: int  # the year the season started (rabi Nov 2026 – Feb 2027 is 2026)
    field_id: int | None
    crop: CropRef | None
    name: str
    quantity: Decimal | None
    unit: str | None
    treatment: str | None
    notes: str | None
    source: Literal["snap", "farmer", "diagnosis", "shop"]
    verified: bool  # bought through the app's shop
    diagnosis_id: int | None
    plan_id: int | None  # the season it belongs to (entries on a farm)
    product_id: int | None  # rule-book product picked or matched
    product: str | None
    advice: list[AdviceOut]  # what the rule book says: banned, not for this crop, safe to harvest from…
    safe_from: date | None  # pesticide: harvest only from this day
    locked: bool  # the season is finished: can't be changed
    photos: list[PhotoOut]
    created_at: datetime


class CropRecordUpdate(BaseModel):
    kind: AnyKind | None = None  # relabel (not a verified shop purchase)
    product_id: int | None = None
    happened_on: date | None = None
    field_id: int | None = None
    name: str | None = Field(default=None, max_length=120)
    quantity: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    unit: Unit | None = None
    treatment: str | None = Field(default=None, max_length=1000)
    notes: str | None = Field(default=None, max_length=1000)


class ShopPurchaseOut(BaseModel):
    """A fertiliser the farmer bought in the app's shop and hasn't added to their history yet."""

    order_item_id: int
    order_id: int
    name: str
    pack_size: str
    quantity: int
    ordered_on: date
