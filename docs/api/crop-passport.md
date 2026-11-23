# Crop Passport, rule book and selling to buyers

Farmers log what they do on a crop. Each entry is checked against the **rule book** (government sources) and the
farmer gets advice ("don't harvest before 12-12-2026"). A farm's entries for one crop and season form a **season**;
its **Crop Passport** is what buyers see (with the farmer's consent) when the farmer sells the crop.

Code: `backend/app/modules/croprules` (rule book, advice engine), `backend/app/modules/produce` (passport, seasons,
selling, ERP). Migration `0030`.

> The rule book's starting data (`croprules/seed.py`) is **sample data, not reviewed**. Waiting periods and doses must
> be checked by an agronomist against CIB&RC label claims and marked reviewed in the ERP before farmers rely on them.
> Every advice item has `reviewed: false` until then; every message says to follow the label on the packet.

## Farmer app (`/api/v1`, farmer bearer token)

### Crop history entries (changes to `/crop-history`)

- `kind`: `sowing` | `fertilizer` | `pesticide` | `disease` | `irrigation` | `harvest` (+ `photo`, unnamed snap).
  Name is required for fertilizer / pesticide / disease only. `unit` adds `quintal`, `tonne`.
- `POST /crop-history` (form) takes `product_id` (rule-book product picked from `/rules/products`); the name defaults
  to the product's name. Without it, the name is matched to the rule book ("Coragen 60 ml" → Chlorantraniliprole).
- Entries with a `field_id` (and a crop) join that farm's current season (`plan_id`); `sowing` sets the season's
  sowing date. A finished season is never added to: the next entry starts a new one.
- Every entry now has: `plan_id`, `product_id`, `product`, `advice[]`, `safe_from` (pesticide: harvest only from this
  date), `locked` (season finished: PATCH / DELETE / photos → 409 `season_locked`).
- `advice[]`: `{level: danger|warning|info|ok, code, text, safe_from, reviewed}`, text in the farmer's language.
  Codes: `banned`, `restricted`, `not_for_crop` (lists approved alternatives), `waiting`, `approved`, `unknown`
  (not in our list: follow the label), on harvest entries `harvest_too_early` / `harvest_ok`.
- The photo AI can now also answer `pesticide` (a pesticide bottle / packet).

### `GET /rules/products?crop=&q=&kind=pesticide|fertilizer`

Product picker. With `crop`, products approved on it come first (`for_crop`, `target`, `dose`, `waiting_days`).
Banned products appear only when searched by name (so the app can warn).

### `GET /farm/advice`

`{alerts: [advice], tips: [tip]}` for the farmer's growing seasons:
- alerts: `wait_countdown` (don't harvest crop X before date), `no_spray_today` (forecast: rain / wind).
- tips: `{id, plan_id, crop_code, day, from_day, to_day, topic, title, body, upcoming, reviewed}` crop-stage tips by
  days since sowing (needs a sowing entry); `upcoming`: starts within 7 days.

### Seasons and the passport

- `GET /seasons`: `[{plan_id, field_id, field_name, crop, season, year, status: active|harvested, sowing_date, day,
  safety, share_url, listing: {public_id, status, pending_offers} | null}]`, growing first.
- `GET /seasons/{plan_id}`: the passport (owner view: includes notes and `share_url`).
- `POST /seasons/{plan_id}/share` → `{share_url}` (consent to share; link works without login).
  `DELETE /seasons/{plan_id}/share` stops it.
- `POST /seasons/{plan_id}/finish`: season over, entries locked. Returns the passport.
- `GET /passport/{token}?lang=en|te` — **public, no login**: the shared passport.

`safety`: `{safe_from, harvested_on, no_banned, approved_only, waiting_respected, entries, verified_entries,
edited_entries, advice}`; badges are `ok | warn | fail | unknown | pending` (`pending`: still waiting for a spray's
waiting period). Every picking is checked against the sprays before it.

Passport: `{plan_id, crop, season, year, status, sowing_date, acres, farmer_name (first name only), place {state,
district, mandal, village}, safety, entries: [{id, kind, happened_on, day, name, quantity, unit, treatment, notes
(owner only), source, verified, edited, product, product_status, check, advice, photos: [{url, thumb_url}]}],
share_url (owner only), disclaimer}`. Photo URLs are signed links on the API
(`/api/v1/crop-history/photos/{id}?size=&exp=&sig=`), valid ~2 days, no login needed. No phone number, no GPS.

### Selling

- `POST /produce/listings` `{plan_id?, crop_code?, quantity, unit: quintal|kg|tonne, ready_on, asking_price?, notes?}`
  → listing (409 `already_listed` if the season already has an open listing). Listing = consent for approved buyers
  to see the season's passport.
- `GET /produce/listings` → `[{public_id, plan_id, crop, quantity, unit, ready_on, asking_price, notes, status:
  open|agreed|closed, created_at, offers: [{public_id, buyer, buyer_district, price_per_unit, quantity, pickup_on,
  message, status: pending|accepted|declined|lost, created_at, contact_phone (accepted only)}]}]`
- `POST /produce/listings/{public_id}/close`
- `POST /produce/offers/{public_id}/accept` (others → `lost`; listing → `agreed`; phone numbers exchanged)
- `POST /produce/offers/{public_id}/decline`

## ERP (`/api/v1/erp`, ERP session)

Buyers: an approved vendor with the **"Buying crops from farmers"** offering (`crop_buying`) approved; permission
`vendor.buy_crops` (vendor owner and staff). Otherwise 403 `not_a_buyer`.

- `GET /produce?crop=&district=&safe_only=` → open listings: `{public_id, crop, quantity, unit, ready_on,
  asking_price, notes, status, farmer_name, place, safety | null, photo_thumbs[], offers, my_offer, created_at}`
- `GET /produce/{public_id}` → the same plus `passport`, `my_offers[]`, `farmer_phone` (after your offer is accepted)
- `POST /produce/{public_id}/offers` `{price_per_unit, quantity, pickup_on?, message?}` (one waiting offer per buyer)
- `POST /produce/offers/{public_id}/withdraw`
- `GET /produce/offers` → listings you made offers on

Annadata staff:
- `produce.view` (Super Admin, Operations): `GET /admin/produce?status=open|agreed|closed|all` (adds `farmer_id`,
  `offers_total`, `accepted_buyer`), `GET /admin/produce/{public_id}`.
- `rules.manage` (Super Admin): rule book.
  - `GET /admin/rules/summary` `{products, products_unreviewed, banned, tips, tips_unreviewed}`
  - `GET /admin/rules/products?q=&kind=&status=&crop=&unreviewed=` → `[{id, name, kind, active_ingredient, brands,
    status, status_note, source, uses: [{crop_code, target, dose, waiting_days}], reviewed_at, reviewed_by,
    updated_at}]`
  - `POST /admin/rules/products`, `PUT /admin/rules/products/{id}` (body without id / review fields; any change
    clears the review), `POST /admin/rules/products/{id}/review`, `DELETE /admin/rules/products/{id}`
  - `GET /admin/rules/tips?crop=`, `POST /admin/rules/tips`, `PUT /admin/rules/tips/{id}`,
    `POST /admin/rules/tips/{id}/review`, `DELETE /admin/rules/tips/{id}`. Tip body: `{crop_code, from_day, to_day,
    topic: fertilizer|pest|irrigation|harvest|general, title_en, title_te, body_en, body_te, source}`.
  - Product kinds: insecticide, fungicide, herbicide, fertilizer, bio, other. Status: approved, restricted, banned.

All staff changes are in the audit log (`erp.rules.*`, `erp.produce.*`).
