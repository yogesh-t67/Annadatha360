"""AgriMart: what a farmer has in the cart. Orders reuse the shop's Order and OrderItem (app.models.shop)."""

from sqlalchemy import ForeignKey, Integer, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.modules.catalog.models import CatalogVariant


class MartCartItem(Base):
    __tablename__ = "mart_cart_items"
    __table_args__ = (UniqueConstraint("farmer_id", "variant_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    farmer_id: Mapped[int] = mapped_column(ForeignKey("farmers.id", ondelete="CASCADE"), index=True)
    variant_id: Mapped[int] = mapped_column(ForeignKey("catalog_variants.id", ondelete="CASCADE"))
    quantity: Mapped[int] = mapped_column(Integer)

    variant: Mapped[CatalogVariant] = relationship()
