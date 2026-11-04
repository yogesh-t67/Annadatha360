"""Takes the payment for a promotion.

For now a demo gateway: every payment succeeds, whatever details are entered, and no money moves. Razorpay will
replace it behind the same charge() call: create an order when the promotion is created, open Razorpay Checkout in
the browser, then verify the payment signature here before marking the promotion paid.
"""

import re
import secrets
from dataclasses import dataclass

from app.core.errors import AppError
from app.modules.promotions.schemas import PayIn


@dataclass(frozen=True)
class Charge:
    gateway: str
    order_id: str
    payment_id: str
    method_detail: str  # masked, safe to show and keep


def _card_brand(digits: str) -> str:
    if digits.startswith("4"):
        return "Visa"
    if re.match(r"5[1-5]|2[2-7]", digits):
        return "Mastercard"
    if re.match(r"60|65|81|82|508", digits):
        return "RuPay"
    if re.match(r"3[47]", digits):
        return "Amex"
    return "Card"


def _detail(body: PayIn) -> str:
    if body.method == "card":
        digits = re.sub(r"\D", "", body.card_number or "")
        if not digits:
            raise AppError(422, "card_number_required", "Enter the card number")
        return f"{_card_brand(digits)} •••• {digits[-4:]}"
    if body.method == "upi":
        upi_id = (body.upi_id or "").strip()
        if not upi_id:
            raise AppError(422, "upi_id_required", "Enter the UPI ID")
        return upi_id[:80]
    bank = (body.bank or "").strip()
    if not bank:
        raise AppError(422, "bank_required", "Choose a bank")
    return bank[:80]


def charge(amount_paise: int, body: PayIn) -> Charge:
    """Demo: always succeeds. The full card number and CVV are never kept, only the brand and last 4 digits."""
    return Charge(
        gateway="demo",
        order_id=f"order_{secrets.token_hex(7)}",
        payment_id=f"pay_{secrets.token_hex(7)}",
        method_detail=_detail(body),
    )
