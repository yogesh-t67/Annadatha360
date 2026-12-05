# News and success stories

Short farm news and farmers' success stories on the app's Home screen. Annadata's team writes them in the ERP
(Admin → News & stories); only Admin and Super Admin can write or approve (`posts.manage`, `posts.approve`).
Vendors cannot. Every post is approved before farmers see it. With `POSTS_TWO_PERSON_APPROVAL=true`, the admin
who wrote or last changed a post can't approve it, and changing a live post sends it back for approval.

Rules the server enforces:
- **News** needs a source (`source_name`, such as "Dept. of Agriculture, AP"); `source_url` is optional.
- **A story** needs the farmer's first name, village/district, and a **consent note**: who agreed to share the
  story and photo, when and how. The consent note is never sent to the app. Never put a phone number in a story.
- `district_codes` empty means every district. `expires_on` is the last day in the app (IST); after it the post
  leaves the app by itself.

**Sample content:** `python -m app.jobs.seed_sample_posts` adds 3 made-up news items and 3 made-up stories
(`sample: true`, labelled "Sample" in the app and ERP, and saying so in their text). Remove them with `--remove`.
The script refuses to add samples when `APP_ENV=production`.

## Farmer app (no login)

### GET /posts

| Query | Default | |
|---|---|---|
| `kind` | both | `news` or `story` |
| `state`, `district` | signed-in farmer's profile | `AP`/`TG` and the English district name. With neither, only posts for every district. |
| `limit` | 20 | 1–50 |

**200**: newest first, in the language of `X-App-Language`; English where there's no Telugu.
```json
[{
  "id": "6f1c…", "kind": "story", "title": "Drip irrigation doubled my chilli yield",
  "summary": "Ramesh moved two acres of chilli to drip…", "image_url": "/api/v1/media/catalog/….jpg",
  "source_name": null, "crop": {"code": "chilli", "name": "Chilli"},
  "farmer_name": "Ramesh", "farmer_place": "Tenali, Guntur", "sample": false,
  "published_at": "2026-12-05T10:00:00Z"
}]
```

### GET /posts/{id}

The card fields plus `body` (plain text, paragraphs separated by a blank line) and `source_url`. **404** once the
post is taken down or past its last day.

## ERP (Admin, Super Admin)

| | |
|---|---|
| `GET /erp/admin/posts?kind=&status=` | every post, last changed first. `status`: `in_review` `published` `rejected` `archived` |
| `GET /erp/admin/posts/options` | every district and crop, for the editor |
| `POST /erp/admin/posts/image` | upload a cover picture (multipart `file`; JPG/PNG/WebP) → `{key, url}` |
| `POST /erp/admin/posts/translate` | `{title, summary, body}` in English → a Telugu draft to check. Nothing saved. **503** when AI isn't available. |
| `POST /erp/admin/posts` | create → `in_review` |
| `GET/PUT /erp/admin/posts/{id}` | read / replace. A rejected or taken-down post goes back to `in_review`. |
| `POST /erp/admin/posts/{id}/approve` | → `published` (in the app) |
| `POST /erp/admin/posts/{id}/reject` | `{reason}` → `rejected`; the writer sees the reason |
| `POST /erp/admin/posts/{id}/archive` | take down now (kept) |
| `DELETE /erp/admin/posts/{id}` | delete a post that isn't in the app |

Every change is in the audit log (`erp.post.*`).
