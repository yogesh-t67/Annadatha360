"""Paid promotions: where a vendor's listing can be shown in the farmer app, the plans, and how the price is worked out.

Price = rate for the plan × how many (days / weeks / months) × districts, per placement. Both placements together get
BOTH_DISCOUNT_PERCENT off. GST is added on top. All money is integer paise (₹1 = 100 paise).
"""

from dataclasses import dataclass

# Where the ad shows in the farmer app's Home screen.
PLACEMENTS: dict[str, tuple[str, str]] = {
    "top_banner": ("Top Banner", "The swiping cards at the top of Home: the first thing a farmer sees"),
    "home_feed": ("Home Feed", "Offer cards one below another at the bottom of Home"),
}
BOTH = "both"
PLACEMENT_CHOICES = (*PLACEMENTS, BOTH)

# plan code → (name, days per unit, most units a vendor can buy at once)
PLANS: dict[str, tuple[str, int, int]] = {
    "daily": ("Per day", 1, 90),
    "weekly": ("Weekly pack", 7, 12),
    "monthly": ("Monthly pack", 30, 3),
}
MAX_DAYS = 90
MAX_START_AHEAD_DAYS = 30
BOTH_DISCOUNT_PERCENT = 15
GST_PERCENT = 18

# Per district, before GST. Annadata can change these in the ERP (stored in promotion_rates).
DEFAULT_RATES: dict[str, dict[str, int]] = {
    "top_banner": {"daily": 9_900, "weekly": 59_900, "monthly": 1_99_900},
    "home_feed": {"daily": 4_900, "weekly": 29_900, "monthly": 99_900},
}

TAGS = {"offer": "Offer", "new": "New arrival", "none": "Regular"}
MAX_EDIT_AHEAD_DAYS = 180  # an admin can move a paid ad's last day up to this far out (e.g. to give paused days back)

# Online (vendor checkout), then collected offline by Annadata's team, then a free ad (₹0)
PAYMENT_METHODS = {
    "upi": "UPI",
    "card": "Card",
    "netbanking": "Net banking",
    "cash": "Cash",
    "bank": "Bank transfer",
    "cheque": "Cheque",
    "free": "Free ad",
}
FREE = "free"


def placements_of(choice: str) -> list[str]:
    return list(PLACEMENTS) if choice == BOTH else [choice]


@dataclass(frozen=True)
class Quote:
    days: int
    rate_paise: int  # per district per plan unit, all chosen placements together, before the discount
    subtotal_paise: int
    discount_paise: int
    gst_paise: int
    total_paise: int


def quote(rates: dict[str, dict[str, int]], placement: str, plan: str, quantity: int, districts: int) -> Quote:
    rate = sum(rates[p][plan] for p in placements_of(placement))
    subtotal = rate * quantity * districts
    discount = subtotal * BOTH_DISCOUNT_PERCENT // 100 if placement == BOTH else 0
    gst = round((subtotal - discount) * GST_PERCENT / 100)
    return Quote(
        days=PLANS[plan][1] * quantity,
        rate_paise=rate,
        subtotal_paise=subtotal,
        discount_paise=discount,
        gst_paise=gst,
        total_paise=subtotal - discount + gst,
    )
