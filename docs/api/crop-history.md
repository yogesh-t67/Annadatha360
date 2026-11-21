# Crop history

The farmer's record of fertilisers used and diseases/pests faced, with photos. All endpoints need the farmer's
bearer token and only ever show the farmer their own entries. Later, when a farmer lists a crop for sale, buyers will
see that crop's history (with the farmer's permission).

## Entries

`GET /api/v1/crop-history?kind=fertilizer|disease&field_id=` returns entries, newest first (`happened_on`):

```json
{
  "id": 12, "kind": "fertilizer", "happened_on": "2026-08-10", "season": "kharif", "season_year": 2026,
  "field_id": 3, "crop": {"code": "paddy", "name": "Paddy"},
  "name": "Urea", "quantity": "2.00", "unit": "bag", "treatment": null, "notes": null,
  "source": "farmer", "verified": false, "diagnosis_id": null,
  "photos": [{"id": 5, "url": "/api/v1/crop-history/photos/5", "thumb_url": "/api/v1/crop-history/photos/5?size=thumb",
              "width": 1600, "height": 1200}],
  "created_at": "..."
}
```

- `season`: kharif Jun–Oct, rabi Nov–Feb (`season_year` is the year it started), summer Mar–May.
- `source`: `farmer` (typed in), `diagnosis` (Crop Diagnosis found a problem), `shop` (a fertiliser bought in the
  app's shop; `verified: true`, the name comes from the order and can't be changed).

`POST /api/v1/crop-history` (multipart form): `kind` (required), `name` (required unless `order_item_id`),
`happened_on` (default today, never in the future), `field_id`, `crop_code` (default: the farm's crop), `quantity`,
`unit` (`kg g bag litre ml packet`), `treatment` (diseases only), `notes`, `order_item_id`, and up to 4 `photos`.

`GET / PATCH / DELETE /api/v1/crop-history/{id}`. PATCH takes JSON with any of `happened_on`, `field_id`, `name`,
`quantity`, `unit`, `treatment`, `notes`. DELETE removes the photos too.

`GET /api/v1/crop-history/shop-purchases`: fertilisers from paid/confirmed shop orders that aren't in the history yet.

## Photos

`POST /api/v1/crop-history/{id}/photos` (multipart `photo`), `GET /api/v1/crop-history/photos/{id}?size=full|thumb`
(JPEG), `DELETE /api/v1/crop-history/photos/{id}`.

JPEG, PNG or WebP up to 10 MB. Each photo is re-encoded as JPEG (longest side 1600 px, thumbnail 400 px), which drops
EXIF data (GPS location, phone model), and stored encrypted in the private document storage. No public URLs.

## From Crop Diagnosis

`POST /api/v1/diagnoses`: when the result is a problem (a plant photo, good quality, not healthy, issue category not
`none`), a `disease` entry is created with the photo, and `history_record_id` in the response points to it. Healthy
results add nothing and their photo isn't kept. Saving to the history never makes the diagnosis fail.
