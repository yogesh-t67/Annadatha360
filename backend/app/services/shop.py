import logging
from datetime import timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import utcnow
from app.models import CartItem, Farmer, Order, OrderItem, Product
from app.modules.catalog.models import CatalogVariant
from app.services.payments import PaymentGateway

log = logging.getLogger("annadata.shop")

MAX_QTY_PER_ITEM = 100
PENDING = "pending_payment"
COD_CONFIRMED = "confirmed"  # cash-on-delivery order: stock reserved, awaiting dispatch, paid on delivery


def reserve_stock(db: Session, product_id: int, qty: int) -> bool:
    """Atomically take `qty` from stock if (and only if) enough is left. Safe under concurrent checkouts."""
    res = db.execute(
        update(Product)
        .where(Product.id == product_id, Product.active.is_(True), Product.stock >= qty)
        .values(stock=Product.stock - qty)
    )
    return res.rowcount == 1


def release_stock(db: Session, order: Order) -> None:
    for item in order.items:
        if item.fulfilment == "cancelled":
            continue  # already put back when the item was cancelled
        if item.product_id is not None:
            db.execute(update(Product).where(Product.id == item.product_id).values(stock=Product.stock + item.quantity))
        elif item.variant_id is not None:  # an AgriMart item: the vendor's pack size
            db.execute(
                update(CatalogVariant)
                .where(CatalogVariant.id == item.variant_id)
                .values(stock_qty=CatalogVariant.stock_qty + item.quantity)
            )


def _reserve_item(db: Session, item: OrderItem) -> bool:
    if item.product_id is not None:
        return reserve_stock(db, item.product_id, item.quantity)
    if item.variant_id is not None:
        res = db.execute(
            update(CatalogVariant)
            .where(CatalogVariant.id == item.variant_id, CatalogVariant.stock_qty >= item.quantity)
            .values(stock_qty=CatalogVariant.stock_qty - item.quantity)
        )
        return res.rowcount == 1
    return True


def cart_items(db: Session, farmer_id: int) -> list[CartItem]:
    return list(db.scalars(select(CartItem).where(CartItem.farmer_id == farmer_id).order_by(CartItem.id)))


def set_cart_quantity(db: Session, farmer: Farmer, product_id: int, quantity: int) -> None:
    item = db.scalar(select(CartItem).where(CartItem.farmer_id == farmer.id, CartItem.product_id == product_id))
    if quantity == 0:
        if item is not None:
            db.delete(item)
        db.commit()
        return
    product = db.get(Product, product_id)
    if product is None or not product.active:
        raise AppError(404, "product_not_found", "Product not found")
    if quantity > product.stock:
        raise AppError(409, "insufficient_stock", f"Only {product.stock} left", {"available": product.stock})
    if item is None:
        db.add(CartItem(farmer_id=farmer.id, product_id=product_id, quantity=quantity))
    else:
        item.quantity = quantity
    db.commit()


def place_order(
    db: Session, farmer: Farmer, address: dict, gateway: PaymentGateway, payment_method: str = "online"
) -> Order:
    items = cart_items(db, farmer.id)
    if not items:
        raise AppError(422, "cart_empty", "Your cart is empty")

    cod = payment_method == "cod"
    if cod:
        settings = get_settings()
        if not settings.cod_enabled:
            raise AppError(422, "cod_not_available", "Cash on delivery is not available")
        total = sum(i.product.price_paise * i.quantity for i in items)
        if total > settings.cod_max_order_rupees * 100:
            raise AppError(
                422,
                "cod_limit_exceeded",
                f"Cash on delivery is only for orders up to ₹{settings.cod_max_order_rupees}",
                {"max_order": settings.cod_max_order_rupees},
            )

    short = []
    for item in items:
        if not reserve_stock(db, item.product_id, item.quantity):
            short.append({"product_id": item.product_id, "available": item.product.stock if item.product.active else 0})
    if short:
        db.rollback()  # undo the reservations that did succeed
        raise AppError(409, "insufficient_stock", "Some items are out of stock", short)

    order = Order(
        farmer_id=farmer.id,
        status=COD_CONFIRMED if cod else PENDING,
        total_paise=sum(i.product.price_paise * i.quantity for i in items),
        mrp_total_paise=sum(i.product.mrp_paise * i.quantity for i in items),
        delivery_address=address,
        payment_provider="cod" if cod else gateway.name,
        items=[
            OrderItem(
                product_id=i.product_id,
                name=i.product.name,
                pack_size=i.product.pack_size,
                unit_price_paise=i.product.price_paise,
                unit_mrp_paise=i.product.mrp_paise,
                quantity=i.quantity,
            )
            for i in items
        ],
    )
    db.add(order)
    db.flush()
    if not cod:
        try:
            order.provider_order_id = gateway.create_order(order.total_paise, receipt=f"annadata-{order.id}")
        except Exception:
            db.rollback()  # no gateway order → no order, and stock goes back
            raise
    for item in items:
        db.delete(item)
    db.commit()
    db.refresh(order)
    return order


def mark_paid(db: Session, order: Order, payment_id: str) -> Order:
    """Idempotent: called by both the app's verify call and the gateway webhook."""
    if order.status == PENDING:
        order.status = "paid"
    elif order.status == "cancelled":
        # Paid after the payment window expired and stock was released. Take it again if we can.
        ok = all(_reserve_item(db, i) for i in order.items)
        order.status = "paid" if ok else "refund_pending"
        log.warning("Order %s paid after cancellation → %s", order.id, order.status)
    else:
        return order  # already paid / shipped / etc.
    order.provider_payment_id = payment_id
    order.paid_at = utcnow()
    db.commit()
    db.refresh(order)
    return order


def cancel_order(db: Session, order: Order) -> Order:
    """Farmer cancel: unpaid online orders, or COD orders that haven't shipped."""
    if order.status not in (PENDING, COD_CONFIRMED):
        raise AppError(409, "order_not_cancellable", "This order can't be cancelled here")
    order.status = "cancelled"
    release_stock(db, order)
    db.commit()
    db.refresh(order)
    return order


def expire_unpaid_orders(db: Session) -> int:
    cutoff = utcnow() - timedelta(minutes=get_settings().order_payment_window_minutes)
    expired = list(db.scalars(select(Order).where(Order.status == PENDING, Order.created_at < cutoff)))
    for order in expired:
        order.status = "cancelled"
        release_stock(db, order)
    db.commit()
    return len(expired)
