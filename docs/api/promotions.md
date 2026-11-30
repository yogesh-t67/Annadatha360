# Promotions (ERP)

Ads show a vendor's product in the farmer app ([ads.md](ads.md)). Money is integer paise.

**Who makes them.** For now Annadata's team makes every ad in the admin panel ([below](#ads-made-by-annadatas-team))
and collects the payment offline. Vendors buying ads themselves (the [Vendor](#vendor) endpoints) is switched off with
`VENDOR_SELF_PROMOTE=false` (the default): vendor owners then don't get `vendor.promote`, so Promote is hidden and
those endpoints answer 403. Set it to `true` to bring the vendor checkout back.

Permissions: `vendor.promote` (vendor owner, when self-serve is on) to buy; `promotions.view` (Super Admin,
Operations, Ads team) to see all of them; `promotions.manage` (Super Admin, Ads team) to make, pay, pause and edit ads;
`promotions.approve` (Super Admin, Ads team) to approve them; `promotions.rates` (Super Admin) to change prices;
`promotions.remove` (Super Admin) to take an ad down.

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

## Ads made by Annadata's team

`in_review` → approve → `pending_payment` → record payment → `paid` (scheduled / live / ended). A free ad goes from
`in_review` straight to `paid` when approved, with a ₹0 `free` payment. Reject → `rejected`; cancel (before it's
paid) → `cancelled`. With `ADS_TWO_PERSON_APPROVAL=true` (the default) whoever made an ad can't approve it
(`403 own_ad`). The vendor's owners are emailed when the ad starts. Every step is in the audit log.

| | |
|---|---|
| `GET /erp/admin/promotions/vendors` | approved vendors (id, name, phone, district) to choose from |
| `GET /erp/admin/promotions/options?vendor_id=` | the same as the vendor's options, for that vendor (plus `vendor_name`) |
| `POST /erp/admin/promotions/quote` | price breakdown, as for vendors |
| `POST /erp/admin/promotions` | the vendor body plus `vendor_id` and `complimentary_reason` (set: a free ad). Same checks and price; status `in_review` |
| `POST /erp/admin/promotions/{id}/approve` | `promotions.approve`. Paid ad → `pending_payment`; free ad → starts |
| `POST /erp/admin/promotions/{id}/reject` | `{reason}` (3–300 chars), kept as `review_note` |
| `POST /erp/admin/promotions/{id}/payment` | `{method: cash | upi | bank | cheque, reference}`; the reference (UTR, cheque no.) is required except for cash. Gateway `offline`; the ad starts on its start date |
| `POST /erp/admin/promotions/{id}/pause`, `/resume` | a paused ad is hidden from farmers; its last day doesn't move |
| `PATCH /erp/admin/promotions/{id}` | any of `headline`, `offer_price_paise` (offer ads), `district_codes` (where the product is offered; re-priced only while unpaid), `end_date` (paid ads: last day, up to 180 days ahead) |
| `PUT /erp/admin/promotions/{id}/telugu` | corrects the Telugu, as the vendor endpoint does |
| `POST /erp/admin/promotions/{id}/cancel` | before it's paid (`in_review`, `pending_payment`) |

The list (`GET /erp/admin/promotions`) also takes `state=in_review | rejected | paused`, and each row has
`complimentary_reason`, `paused_at`, `created_by_user_id`, `reviewed_by_name`, `reviewed_at`, `review_note` and
`listing_districts`. The summary adds `review_count` and `two_person_approval`; its revenue is money actually collected
(free ads count ₹0 and no GST).
