# Ads in the farmer app

Vendors' **paid promotions** (bought in the ERP, see [promotions.md](promotions.md)), shown on the app's Home screen.
Auth required. Only paid ads: a listing that isn't promoted is never advertised.

**Matched on district only**: an ad shows when the farmer's district is one of the districts the vendor paid for.
Crop isn't used.

## GET /ads

| Query | Default | |
|---|---|---|
| `state` + `district` | farmer profile | `AP`/`TG` and the English district name, as sent to `PATCH /farmers/me`. Send both (the app sends the district on screen, which may not have synced yet) |

Returns the promotions running now (paid, between their start and end), in the farmer's language, shuffled on every
call so every paying vendor gets turns at the front. Up to 8 for the Top Banner and 10 for the Home Feed, 2 per vendor
first. Skipped while the listing can't be seen by farmers (hidden, taken down, licence expired…) or the advertised pack
is out of stock; the paid time keeps running.

Each ad says where it goes in `placements`: `top_banner` (carousel at the top of Home) and/or `home_feed` (cards at the
bottom). Only paid ads are ever shown: when nothing is paid for, the app shows no ad cards at all.

```json
[{
  "id": "9f3a…", "listing_id": "6c0e…", "kind": "product", "title": "BPT 5204 Paddy Seed", "brand": "Sri Lakshmi",
  "vendor_name": "Sri Lakshmi Agro", "image_url": "/api/v1/media/catalog/ab12….jpg",
  "price_paise": 89000, "mrp_paise": 120000, "discount_percent": 26, "unit": "10 kg bag", "enquiry_only": false,
  "tag": "offer", "headline": "Kharif special", "placements": ["top_banner", "home_feed"]
}]
```

`id` is the promotion. `image_url` is relative to the API host. `price_paise` is the vendor's offer price when the ad is
an offer (`tag`: `offer` | `new` | `none`), otherwise the pack's price.
