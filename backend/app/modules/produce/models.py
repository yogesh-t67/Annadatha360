"""Farmers selling their crop to buyers (vendors approved for "Buying crops from farmers")."""

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, DateTime, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.modules.iam.models import new_public_id

LISTING_STATUSES = ("open", "agreed", "closed")  # agreed: the farmer accepted an offer
OFFER_STATUSES = ("pending", "accepted", "declined", "withdrawn", "lost")  # lost: the farmer accepted another one
UNITS = ("quintal", "kg", "tonne")


class ProduceListing(TimestampMixin, Base):
    """'Selling: chilli, about 20 quintals, ready around 10 Dec'. Buyers see it with the season's Crop Passport."""

    __tablename__ = "produce_listings"

    id: Mapped[int] = mapped_column(primary_key=True)
    public_id: Mapped[str] = mapped_column(String(36), unique=True, default=new_public_id)
    farmer_id: Mapped[int] = mapped_column(ForeignKey("farmers.id", ondelete="CASCADE"), index=True)
    plan_id: Mapped[int | None] = mapped_column(ForeignKey("crop_plans.id", ondelete="SET NULL"), index=True)
    crop_code: Mapped[str] = mapped_column(ForeignKey("crops.code"), index=True)
    quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    unit: Mapped[str] = mapped_column(String(10))  # UNITS
    ready_on: Mapped[date] = mapped_column(Date)
    asking_price_paise: Mapped[int | None] = mapped_column(Integer)  # per unit; None: "make an offer"
    # Where, copied from the farmer's profile when listed (village level only; never the exact location).
    state: Mapped[str | None] = mapped_column(String(40))
    district: Mapped[str | None] = mapped_column(String(80), index=True)
    mandal: Mapped[str | None] = mapped_column(String(80))
    village: Mapped[str | None] = mapped_column(String(120))
    notes: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(8), default="open", index=True)  # LISTING_STATUSES
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    offers: Mapped[list["ProduceOffer"]] = relationship(
        back_populates="listing", cascade="all, delete-orphan", order_by="ProduceOffer.id.desc()"
    )


class ProduceOffer(TimestampMixin, Base):
    __tablename__ = "produce_offers"

    id: Mapped[int] = mapped_column(primary_key=True)
    public_id: Mapped[str] = mapped_column(String(36), unique=True, default=new_public_id)
    listing_id: Mapped[int] = mapped_column(ForeignKey("produce_listings.id", ondelete="CASCADE"), index=True)
    vendor_id: Mapped[int] = mapped_column(ForeignKey("vendors.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("erp_users.id", ondelete="SET NULL"))
    price_per_unit_paise: Mapped[int] = mapped_column(Integer)
    quantity: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    pickup_on: Mapped[date | None] = mapped_column(Date)
    message: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(10), default="pending")  # OFFER_STATUSES
    responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    listing: Mapped[ProduceListing] = relationship(back_populates="offers")
