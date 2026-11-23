"""The crop rule book: what government sources say about pesticides and fertilisers, per crop.

Sources: CIB&RC (Central Insecticides Board & Registration Committee) label claims for which crop a pesticide is
approved on, its dose and the waiting period before harvest; Government of India ban / restriction orders; ANGRAU and
ICAR crop practice guides for the stage-by-stage tips. Most are published as PDFs, so Annadata staff enter them in the
ERP (Rule book) and an agronomist marks each one reviewed.
"""

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin

PRODUCT_KINDS = ("insecticide", "fungicide", "herbicide", "fertilizer", "bio", "other")
PRODUCT_STATUSES = ("approved", "restricted", "banned")
TIP_TOPICS = ("fertilizer", "pest", "irrigation", "harvest", "general")


class AgroProduct(TimestampMixin, Base):
    __tablename__ = "agro_products"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)  # "Chlorantraniliprole 18.5% SC"
    kind: Mapped[str] = mapped_column(String(12))  # PRODUCT_KINDS
    active_ingredient: Mapped[str | None] = mapped_column(String(160))
    brands: Mapped[str | None] = mapped_column(Text)  # trade names farmers say, comma separated
    status: Mapped[str] = mapped_column(String(10), default="approved")  # PRODUCT_STATUSES
    status_note: Mapped[str | None] = mapped_column(Text)  # why banned / what the restriction is
    source: Mapped[str | None] = mapped_column(String(300))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reviewed_by_id: Mapped[int | None] = mapped_column(ForeignKey("erp_users.id", ondelete="SET NULL"))

    uses: Mapped[list["ProductCropUse"]] = relationship(
        back_populates="product", cascade="all, delete-orphan", order_by="ProductCropUse.crop_code"
    )


class ProductCropUse(Base):
    """The product is approved on this crop (CIB&RC label claim), with the waiting period before harvest."""

    __tablename__ = "product_crop_uses"
    __table_args__ = (UniqueConstraint("product_id", "crop_code", "target"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("agro_products.id", ondelete="CASCADE"), index=True)
    crop_code: Mapped[str] = mapped_column(ForeignKey("crops.code"), index=True)
    target: Mapped[str] = mapped_column(String(160), default="")  # pest / disease it is for
    dose: Mapped[str | None] = mapped_column(String(160))  # "60 ml per acre in 200 L water"
    waiting_days: Mapped[int | None] = mapped_column(Integer)  # days between the last spray and harvest

    product: Mapped[AgroProduct] = relationship(back_populates="uses")


class CropTip(TimestampMixin, Base):
    """Advice for a crop between two days after sowing ("Day 20–25: first urea top dressing")."""

    __tablename__ = "crop_tips"

    id: Mapped[int] = mapped_column(primary_key=True)
    crop_code: Mapped[str] = mapped_column(ForeignKey("crops.code"), index=True)
    from_day: Mapped[int] = mapped_column(Integer)
    to_day: Mapped[int] = mapped_column(Integer)
    topic: Mapped[str] = mapped_column(String(12))  # TIP_TOPICS
    title_en: Mapped[str] = mapped_column(String(160))
    title_te: Mapped[str] = mapped_column(String(300))
    body_en: Mapped[str] = mapped_column(Text)
    body_te: Mapped[str] = mapped_column(Text)
    source: Mapped[str | None] = mapped_column(String(300))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reviewed_by_id: Mapped[int | None] = mapped_column(ForeignKey("erp_users.id", ondelete="SET NULL"))
