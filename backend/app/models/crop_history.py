from datetime import date
from decimal import Decimal

from sqlalchemy import Date, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin


class CropRecord(TimestampMixin, Base):
    """One entry in a farmer's crop history: what they did on the crop, or a problem they faced.

    Kind: "sowing" (seed / variety; starts the season), "fertilizer", "pesticide", "disease", "irrigation",
    "harvest" (ends the season and locks its entries), or "photo" (a field photo the AI couldn't name).
    Entries on a farm belong to that farm's season (plan_id): together they are the season's Crop Passport.
    Source: "snap" (the farmer just took a photo; the AI named it), "farmer" (typed in), "diagnosis" (made by Crop
    Diagnosis when it found a problem) or "shop" (a fertiliser bought through the app's shop: a verified purchase,
    its name can't be changed).
    """

    __tablename__ = "crop_records"

    id: Mapped[int] = mapped_column(primary_key=True)
    farmer_id: Mapped[int] = mapped_column(ForeignKey("farmers.id", ondelete="CASCADE"), index=True)
    field_id: Mapped[int | None] = mapped_column(ForeignKey("fields.id", ondelete="SET NULL"), index=True)
    crop_code: Mapped[str | None] = mapped_column(ForeignKey("crops.code"))
    # sowing | fertilizer | pesticide | disease | irrigation | harvest | photo
    kind: Mapped[str] = mapped_column(String(12))
    plan_id: Mapped[int | None] = mapped_column(ForeignKey("crop_plans.id", ondelete="SET NULL"), index=True)
    # The rule-book product the farmer picked (pesticide / fertiliser); otherwise matched from the name.
    product_id: Mapped[int | None] = mapped_column(ForeignKey("agro_products.id", ondelete="SET NULL"))
    happened_on: Mapped[date] = mapped_column(Date)
    name: Mapped[str] = mapped_column(String(120))  # the fertiliser, or the problem
    quantity: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    unit: Mapped[str | None] = mapped_column(String(10))  # kg | g | bag | litre | ml | packet
    treatment: Mapped[str | None] = mapped_column(Text)  # disease: what the farmer did about it
    notes: Mapped[str | None] = mapped_column(Text)
    source: Mapped[str] = mapped_column(String(10), default="farmer")  # snap | farmer | diagnosis | shop
    # The phone's id for a photo taken offline and uploaded later: a retried upload never makes two entries.
    client_id: Mapped[str | None] = mapped_column(String(40), unique=True)
    diagnosis_id: Mapped[int | None] = mapped_column(ForeignKey("diagnoses.id", ondelete="SET NULL"), unique=True)
    order_item_id: Mapped[int | None] = mapped_column(ForeignKey("order_items.id", ondelete="SET NULL"), unique=True)

    photos: Mapped[list["FarmerPhoto"]] = relationship(
        back_populates="record", cascade="all, delete-orphan", order_by="FarmerPhoto.id"
    )


class FarmerPhoto(TimestampMixin, Base):
    """A photo in the farmer's profile. The image is re-encoded on upload (no location or other EXIF data kept),
    stored encrypted in the private document storage (never a public URL), with a small copy for lists."""

    __tablename__ = "farmer_photos"

    id: Mapped[int] = mapped_column(primary_key=True)
    farmer_id: Mapped[int] = mapped_column(ForeignKey("farmers.id", ondelete="CASCADE"), index=True)
    record_id: Mapped[int | None] = mapped_column(ForeignKey("crop_records.id", ondelete="CASCADE"), index=True)
    # Every Crop Diagnosis photo is kept (compressed); a problem found also links it to a crop history entry.
    diagnosis_id: Mapped[int | None] = mapped_column(ForeignKey("diagnoses.id", ondelete="SET NULL"), index=True)
    storage_key: Mapped[str] = mapped_column(String(60))
    thumb_key: Mapped[str] = mapped_column(String(60))
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    bytes: Mapped[int] = mapped_column(Integer)

    record: Mapped[CropRecord | None] = relationship(back_populates="photos")
