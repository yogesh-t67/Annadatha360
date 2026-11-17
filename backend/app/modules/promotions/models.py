"""Paid promotions of vendor listings in the farmer app, their payments, and the rate card. Money is integer paise."""

from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.sql import func

from app.db.base import Base, JSONType, TimestampMixin
from app.modules.iam.models import new_public_id


class PromotionRate(Base):
    """Price per district for one placement (rules.PLACEMENTS); missing rows fall back to rules.DEFAULT_RATES."""

    __tablename__ = "promotion_rates"

    placement: Mapped[str] = mapped_column(String(12), primary_key=True)
    daily_paise: Mapped[int] = mapped_column(Integer)
    weekly_paise: Mapped[int] = mapped_column(Integer)
    monthly_paise: Mapped[int] = mapped_column(Integer)
    updated_by_id: Mapped[int | None] = mapped_column(ForeignKey("erp_users.id", ondelete="SET NULL"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Promotion(TimestampMixin, Base):
    __tablename__ = "promotions"

    id: Mapped[int] = mapped_column(primary_key=True)
    public_id: Mapped[str] = mapped_column(String(36), unique=True, default=new_public_id)
    vendor_id: Mapped[int] = mapped_column(ForeignKey("vendors.id", ondelete="CASCADE"), index=True)
    listing_id: Mapped[int] = mapped_column(ForeignKey("catalog_listings.id", ondelete="CASCADE"), index=True)
    variant_id: Mapped[int | None] = mapped_column(ForeignKey("catalog_variants.id", ondelete="SET NULL"))

    # What the ad says
    tag: Mapped[str] = mapped_column(String(8))  # rules.TAGS: offer | new | none
    headline: Mapped[str | None] = mapped_column(String(60))  # "Kharif special", shown on the card
    pack_label: Mapped[str] = mapped_column(String(60))  # copied when bought, so the receipt never changes
    mrp_paise: Mapped[int | None] = mapped_column(Integer)
    price_paise: Mapped[int] = mapped_column(Integer)  # listing price when bought
    offer_price_paise: Mapped[int | None] = mapped_column(Integer)  # tag "offer": the price farmers see
    # The ad's words in Telugu (translate.py): {"te": {field: text}, "src": {field: the English it was made from},
    # "typed": [fields the vendor wrote themselves]}. A field whose English changed since is shown in English.
    text_te: Mapped[dict | None] = mapped_column(JSONType)

    # Where and how long
    placement: Mapped[str] = mapped_column(String(12))  # top_banner | home_feed | both
    plan: Mapped[str] = mapped_column(String(8))  # rules.PLANS
    quantity: Mapped[int] = mapped_column(Integer)
    days: Mapped[int] = mapped_column(Integer)
    district_codes: Mapped[list[str]] = mapped_column(JSONType, default=list)
    start_date: Mapped[date] = mapped_column(Date)

    # Price, fixed when created
    rate_paise: Mapped[int] = mapped_column(Integer)
    subtotal_paise: Mapped[int] = mapped_column(Integer)
    discount_paise: Mapped[int] = mapped_column(Integer)
    gst_paise: Mapped[int] = mapped_column(Integer)
    total_paise: Mapped[int] = mapped_column(Integer)

    # Bought by the vendor: pending_payment → paid (runs from starts_at to ends_at) | cancelled.
    # Made by Annadata's team: in_review → (approved) pending_payment → paid, or rejected | cancelled. A free ad goes
    # from in_review straight to paid (a ₹0 "free" payment).
    status: Mapped[str] = mapped_column(String(16), default="pending_payment", index=True)
    complimentary_reason: Mapped[str | None] = mapped_column(String(300))  # set: a free ad, and why
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reviewed_by_id: Mapped[int | None] = mapped_column(ForeignKey("erp_users.id", ondelete="SET NULL"))
    review_note: Mapped[str | None] = mapped_column(String(300))  # why it was rejected
    # Paused by Annadata: hidden from farmers until resumed. The end date doesn't move (edit it to give days back).
    paused_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("erp_users.id", ondelete="SET NULL"))

    # Taken down by Annadata. Kept (never deleted) so the admin panel keeps the history: who, when, why.
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    removed_reason: Mapped[str | None] = mapped_column(String(300))
    removed_by_id: Mapped[int | None] = mapped_column(ForeignKey("erp_users.id", ondelete="SET NULL"))

    payment: Mapped["PromotionPayment | None"] = relationship(lazy="selectin", uselist=False)


class PromotionPayment(Base):
    """A successful payment for a promotion. Only masked details are kept: never a full card number or CVV."""

    __tablename__ = "promotion_payments"

    id: Mapped[int] = mapped_column(primary_key=True)
    public_id: Mapped[str] = mapped_column(String(36), unique=True, default=new_public_id)
    promotion_id: Mapped[int] = mapped_column(ForeignKey("promotions.id", ondelete="CASCADE"), unique=True)
    vendor_id: Mapped[int] = mapped_column(ForeignKey("vendors.id", ondelete="CASCADE"), index=True)
    amount_paise: Mapped[int] = mapped_column(Integer)
    method: Mapped[str] = mapped_column(String(12))  # rules.PAYMENT_METHODS
    method_detail: Mapped[str] = mapped_column(String(80))  # "Visa •••• 4242", "ravi@okhdfc", "HDFC Bank"
    gateway: Mapped[str] = mapped_column(String(12))  # "demo" now; "razorpay" later
    gateway_order_id: Mapped[str] = mapped_column(String(40))
    gateway_payment_id: Mapped[str] = mapped_column(String(40), unique=True)
    status: Mapped[str] = mapped_column(String(10), default="captured")
    paid_by_id: Mapped[int | None] = mapped_column(ForeignKey("erp_users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
