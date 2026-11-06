# Ads in the farmer app

Vendors' **paid promotions** (bought in the ERP, see [promotions.md](promotions.md)), shown on the app's Home screen.
**No login needed**: a farmer who hasn't signed in or verified a phone sees the ads of the district they picked.
A bearer token is optional (used only for the profile-district fallback). Language: `X-App-Language` (`en` | `te`,
default `en`). Only paid ads: a listing that isn't promoted is never advertised.

**Matched on district only**: an ad shows when the farmer's district is one of the districts the vendor paid for.
Crop isn't used.

## GET /ads

| Query | Default | |
|---|---|---|
| `state` + `district` | signed-in farmer's profile, else none | `AP`/`TG` and the English district name, as sent to `PATCH /farmers/me`. Send both (the app sends the district on screen, which may not have synced yet) |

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

## GET /ads/{id}

The page a farmer opens by tapping an ad (`id` is the promotion). Same fields as one ad above, plus the product's photos, details and packs
and the seller's contact details, in the farmer's language. Farmers buy by phoning the seller for now.

`404 not_found` once the ad has ended, was removed or cancelled, or the listing can't be seen by farmers.

```json
{
  "id": "9f3a…", "listing_id": "6c0e…", "kind": "product", "title": "BPT 5204 Paddy Seed", "…": "…",
  "images": ["/api/v1/media/catalog/ab12….jpg"],
  "details": [{"label": "Variety / hybrid name", "value": "BPT 5204 (Samba Mahsuri)"}],
  "crop_codes": ["paddy"],
  "packs": [
    {"label": "10 kg bag", "price_paise": 89000, "mrp_paise": 120000, "in_stock": true, "advertised": true},
    {"label": "25 kg bag", "price_paise": 240000, "mrp_paise": 280000, "in_stock": true, "advertised": false}
  ],
  "seller": {"name": "Sri Lakshmi Agro", "phone": "+919876543210", "email": null, "address": "12-3 Main Road",
             "district": "Guntur", "state": "AP", "pincode": "522001"}
}
```

`details` labels are English. The advertised pack shows the offer price; the others their normal price.
