# Promotions (ERP)

Vendors pay to show one of their listings in the farmer app ([ads.md](ads.md)). No approval step: once paid, the ad
runs from its start date to its end date by itself. Money is integer paise.

Permissions: `vendor.promote` (vendor owner) to buy; `promotions.view` (Super Admin, Operations) to see all of them;
`promotions.rates` (Super Admin) to change prices; `promotions.remove` (Super Admin) to take an ad down.

## Placements, plans, price

| Placement | Where in the app |
|---|---|
| `top_banner` | Top Banner: the swiping cards at the top of Home |
| `home_feed` | Home Feed: cards one below another at the bottom of Home |
| `both` | Both, 15% off the two together |

Plans: `daily` (1–90 days), `weekly` (7 days, 1–12), `monthly` (30 days, 1–3). Up to 90 days, starting today or
within 30 days.

**Price** = rate for the plan × quantity × districts (per placement, summed), − 15% for `both`, + 18% GST.
Default rates per district: Top Banner ₹99/day, ₹599/week, ₹1,999/month; Home Feed ₹49/day, ₹299/week, ₹999/month.

## Vendor

| | |
|---|---|
| `GET /erp/promotions/options` | rate card, plans, and the vendor's listings with packs (MRP, price, stock) and districts |
| `POST /erp/promotions/quote` | `{placement, plan, quantity, districts}` → price breakdown |
| `POST /erp/promotions` | creates it, waiting for payment; the price is worked out here |
| `POST /erp/promotions/{id}/pay` | pays; the promotion starts at once (or on its start date) |
| `POST /erp/promotions/{id}/cancel` | only before paying |
| `GET /erp/promotions`, `GET /erp/promotions/{id}` | with status and receipt |

```json
POST /erp/promotions
{"listing_id": "6c0e…", "variant_id": "a1b2…", "tag": "offer", "offer_price_paise": 89000, "headline": "Kharif special",
 "placement": "both", "plan": "weekly", "quantity": 2, "district_codes": ["ap-guntur"], "start_date": "2026-11-03"}
```

`tag`: `offer` (needs `offer_price_paise`, at most the MRP), `new`, `none`. Districts must be among the listing's.
The listing must be visible to farmers.

Status: `pending_payment` → `scheduled` / `live` → `ended`; or `cancelled`; or `removed` (taken down by Annadata). A live promotion has `showing_reason`
when farmers can't see it right now (listing hidden, out of stock…).

### Payment (demo for now)

```json
POST /erp/promotions/{id}/pay
{"method": "upi", "upi_id": "ravi@okhdfcbank"}
{"method": "card", "card_number": "4111111111111111", "card_name": "Ravi", "card_expiry": "12/29", "card_cvv": "123"}
{"method": "netbanking", "bank": "State Bank of India"}
```

Demo gateway: every payment succeeds, whatever the details (something must be entered), and no money moves. Only masked
details are kept ("Visa •••• 1111"); never the full card number or CVV. `409 already_paid` on a second payment.
Razorpay replaces it in `app/modules/promotions/gateway.py`: create an order with the promotion, open Razorpay Checkout,
verify the payment signature before marking it paid.

## Annadata

| | |
|---|---|
| `GET /erp/admin/promotions?state=&q=` | every promotion with vendor, product, placement, districts, dates, amount and payment (method, payment id, receipt, who paid). `state`: live, scheduled, ended, pending_payment, cancelled. `q`: vendor name or payment id |
| `GET /erp/admin/promotions/summary` | collected (with GST), this month, live / scheduled / unpaid counts, paying vendors |
| `GET` / `PUT /erp/admin/promotions/rates` | rate card; new rates apply to promotions created afterwards |
| `POST /erp/admin/promotions/{id}/remove` | `{reason}` (3–300 chars). Takes the ad out of the app at once; nothing is deleted: status `removed` with `removed_at`, `removed_reason`, `removed_by_name` stays in the list (`state=removed`), payment kept, vendor emailed. No automatic refund. Needs `promotions.remove` (Super Admin) |
