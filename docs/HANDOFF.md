# Annadata 360 – Handoff Summary

Last updated: 31 October 2026. To continue in a new chat, start with:
**"Read docs/HANDOFF.md, then help me with …"**

---

## 1. What the project is

- Android farming assistant app for farmers in **Andhra Pradesh and Telangana**, in **Telugu and English**.
- Farmers ask questions **by voice**, check sick crops with a **photo**, see **weather**, **mandi prices**, **irrigation advice** and **government schemes**.
- An animated **farmer avatar** listens, thinks and talks (lip-sync) and is the voice button.

## 2. Tech stack

| Part | Technology |
|---|---|
| Mobile app | Expo **SDK 57**, React Native 0.86, TypeScript (`mobile/`) |
| Backend | FastAPI + PostgreSQL 17 in Docker (`backend/`) |
| AI | Google **Gemini** (free tier, test data only): `gemini-3.8-flash`, then fallback models |
| Telugu voice | Gemini TTS, male voice **"Charon"**, cached WAV files on the server |
| Weather | Open-Meteo |
| Mandi prices | data.gov.in (Agmarknet), synced daily at 19:30 IST **and on every scheduler start** |
| SMS / OTP | MSG91 (not live yet – needs DLT); dev uses console codes and guest login |
| Payments (server only) | Razorpay (not live) |
| APK builds | EAS (Expo cloud), account `yogeshdu`, project `annadata-360` |

## 3. Repo and branches

- GitHub: `github.com/yogesh-t67/Annadatha360`
- `main` = all app work incl. district weather in the assistant (8265dad, pushed, lint clean).
- ERP work: **`feature/erp-foundation`** (pushed; on top of `main`). Merge into `main` only after Phase 1 review.
- GitHub default branch is still `chore/repo-setup` (old) – switch it to `main` in GitHub → Settings → Branches
- `origin/feature/ai-gemini-test` has one old teammate commit (1c404ab, default model 3.6-flash) – already superseded by the model chain, not merged
- `experiment/phone-speech` (443ba62): test of phone speech-to-text + phone voice instead of Gemini audio. Not merged; can be deleted with `git branch -D experiment/phone-speech`
- Never commit `.env` files

## 4. How the voice assistant works today

1. Farmer taps the avatar → phone records audio (red ring).
2. Audio goes to the server → Gemini listens and answers in one step (no separate speech-to-text).
3. Answer text shows on screen.
4. **Telugu:** the server makes the voice with Gemini TTS, split into parts so it starts in ~4 s. **English:** the phone's own voice reads it.
5. If nothing was said (no loudness jump), the app shows "ప్రశ్న వినిపించలేదు" without uploading.

Gemini model chain: 3.8-flash → 3.7-flash → 3.6-flash → 3.5-flash → 3-flash-preview → 3.5-flash-lite → 3.1-flash-lite. Each model gets 30 s; a hung or overloaded model is skipped. When Google is busy, answers can take up to ~70 s.

## 5. Screen status

| Status | Screens |
|---|---|
| **Built** | Welcome, Farmer profile, Farm location, Crop selection, AI assistant, Market prices, Crop photo diagnosis, Irrigation, Government schemes |
| **Partly built** | Language (only Telugu + English), Phone OTP (needs DLT + MSG91), Home, Weather (no 15-day), My Farm (one crop only), Profile/Settings |
| **Server ready, no app screens** | Agri Mart (shop), Cart & checkout (Razorpay), Farmer services bookings + labour |
| **Placeholder** | Expert Help, Alerts & notifications |

Full screen-by-screen detail: `C:\Users\Dell\Downloads\Annadata360_BRD_v1.docx`.

## 6. Running it

### 6.1 Test server (VPS) – used by the shared APK
- **URL:** https://annadata.187.127.186.5.sslip.io (health: `/health`)
- Hostinger VPS **187.127.186.5** (KVM 4, aaPanel). Login from this laptop: `ssh root@187.127.186.5` (SSH key already added).
- Code: `/opt/annadata/backend`. Start/update:
  `docker compose -p annadata -f docker-compose.vps.yml up -d --build`
- Containers: `annadata-api-1` (127.0.0.1:8020 only), `annadata-db-1`, `annadata-scheduler-1`. Settings in `/opt/annadata/backend/.env` (chmod 600, APP_ENV=staging).
- HTTPS: Let's Encrypt, auto-renews. Site file: `/www/server/panel/vhost/nginx/annadata.187.127.186.5.sslip.io.conf`.
- **⚠ The same VPS runs other live projects** (CinqFlow containers, `parallelhr.theparallelcode.com`, aaPanel, MariaDB). Never stop or change them. Always run `/www/server/nginx/sbin/nginx -t` before a reload, and check the other sites still return 200 afterwards.
- To deploy new backend code: copy the committed `backend/` with `git archive HEAD:backend | ssh root@187.127.186.5 "tar -x -C /opt/annadata/backend"`, then run the compose command above.

### 6.2 Laptop (development)
```
# backend (PowerShell, in backend/)
$env:ANNADATA_DB_PORT="5440"; $env:ANNADATA_API_PORT="8010"; docker compose up -d --build

# app in Expo Go (in mobile/) – phone on the same Wi-Fi
ipconfig | findstr IPv4          # update mobile/.env if the IP changed
npx expo start --lan -c

# optional: ngrok tunnel for the old "preview" APK
& "C:\Users\Dell\AppData\Local\Microsoft\WinGet\Packages\Ngrok.Ngrok_Microsoft.Winget.Source_8wekyb3d8bbwe\ngrok.exe" http --url=https://moodiness-ignore-grueling.ngrok-free.dev 8010
```
- `mobile/.env`: `EXPO_PUBLIC_API_BASE_URL=http://192.168.101.138:8010/api/v1` (laptop IP changes often)
- Expo Go on the phone must be the **SDK 57** version.
- The user prefers to start/stop servers themselves – give commands.

### 6.3 APK builds
| Profile | Backend | Command |
|---|---|---|
| `vps` (**use this to share**) | VPS | `npx eas-cli build --platform android --profile vps` |
| `preview` | ngrok on laptop | `--profile preview` |

Latest VPS APK (2 Nov, commit 1abe836, with Prashanth's header/ads/multi-farm): https://expo.dev/artifacts/eas/e6tzig8VjnLgkZCiah4c_0WooH9yKJjVu_4lhP9DurY.apk

## 7. Recent fixes (31 Oct)

- Gemini: a hung model is skipped after 30 s (was failing after ~105 s).
- Mic: red ring shows instantly; no double start.
- Telugu voice: split into parts, starts ~4 s after text (was ~10 s).
- Silent recording: rejected on the phone, no 10–15 s wait.
- **Mandi prices were 15 days old** (sync never ran on the laptop). Now syncs on start too.

## 8. Known issues / open items

- Gemini free tier: slow when Google is busy; test data only; Telugu TTS has small per-minute limits.
- Scheduler logs print the data.gov.in API key (should be hidden).
- One old test (`test_market_sync_is_skipped_without_key`) fails inside the container because the real key is set.
- Crop photos are not stored (only a hash).
- iOS: possible with the same code; needs Apple Developer account ($99/yr). Expo Go on iPhone needs SDK 58.
- Expo SDK 58 upgrade is optional (could be done on a `chore/expo-sdk-58` branch).

## 9. Costs (summary)

- **AI is ~95% of the bill.** Today's setup at 1 lakh customers ≈ ₹10.4 lakh/month (2027 Gemini prices).
- Recommended cheaper AI (option B: Claude Haiku + Sarvam speech-to-text + Google Telugu voice) ≈ ₹1.5 lakh/month total at 1 lakh customers. Not built or tested yet.
- Hosting only on AWS Mumbai: ≈ ₹10,000/month (10k customers) to ≈ ₹46,800/month (1 lakh).
- Yearly/one-time: Play Console ₹2,400 one-time, DLT ₹5,900/yr, domain ~₹900/yr, D-U-N-S free.
- Reports: `C:\Users\Dell\Downloads\Annadata360_Running_Cost_Report.docx` (simple, latest) and `Annadata360_Cloud_Cost_Comparison.docx` (detailed; AI slightly overstated).

## 10. What's left to go live

**Company / approvals**
1. Approve hosting (AWS) and the AI option.
2. DLT registration (Jio TrueConnect) → then MSG91 account for OTP SMS.
3. D-U-N-S number → Google Play Console organisation account ($25).
4. Domain (e.g. annadata360.in); privacy policy; review of scheme amounts and Telugu text.

**Development**
1. Telugu quality test of the cheaper AI options, then build the chosen one + daily question limit (2–3 days).
2. Store crop photos (S3) and prepare for 2 servers (1 day).
3. Production deploy with real domain, backups (1 day).
4. Real OTP via MSG91, turn off guest login (2 hours).
5. Production build (.aab), store listing, Play Store forms (1 day).
6. Later: Agri Mart, Cart, Services booking screens; Expert Help; Alerts; more languages.

Realistic go-live: **2–3 weeks after approvals.**

## 10a. ERP (vendor portal + admin) – decisions so far

- Web app in the **same repo** (`web/`, Next.js + TS + Tailwind + shadcn/ui). Same FastAPI backend; new domains in `backend/app/modules/`.
- **Login:** email + strong password + **authenticator app (required)** for admins and vendors, backup codes. No phone OTP for the ERP.
- **Vendors** = any farm business, business (GSTIN) or individual (PAN only, no Aadhaar). They offer:
  products to buy (seeds, fertilizer, pesticides, tools, irrigation, **animal feed / vet / dairy**), equipment for sale,
  equipment rental, services (drone, ploughing, soil test, transport), labour teams.
- Equipment over ₹50,000 → **"send enquiry"**, not direct order.
- Farmers see vendors as a **district directory** (not only ads); **paid "featured" vendors on top**.
- KYC documents visible to **Super Admin only**. States: AP + TS. District/mandal master with LGD codes.
- Existing platform products → an "Annadata House" vendor. Pack sizes become variants (cart switches in Phase 3).
- Existing `service_providers` tables move into the vendor tables; farmer "need workers" posts stay.
- Phase 1 order: login/roles/audit → documents → vendor KYC → admin review → catalog + offerings → licence expiry job.
- **Step 1 done (backend, not committed yet):** `backend/app/modules/iam` + `audit`, migration 0011, tests in
  `tests/test_erp_auth.py`. First Super Admin: `python -m app.jobs.create_erp_admin email "Name"` (prints invite link).
  Roles are defined in code (`modules/iam/permissions.py`). Email is console-only until a provider (e.g. SES) is chosen.
  Passwords rated weak / medium / strong (min 8 chars; weak refused). Forgot password: 30-min one-time link, max 3/hour.
- **Step 2 done (not committed yet):** `backend/app/modules/documents`, migration 0012. KYC files encrypted on disk
  (Docker volume `documents`), PDF/JPG/PNG/WebP only (checked by content), 10 MB, 5-minute view links, every view audited.
  Visible to uploader + Super Admin only. S3 storage class to be added with AWS.
- **Step 3 done (not committed yet):** `backend/app/modules/vendors`, migration 0013. Vendor self sign-up (email link →
  password → authenticator), draft application with checklist, GSTIN checksum + AP/TS only, PAN/IFSC/pincode checks,
  per-offering licences, encrypted bank account, district service areas, submit locks the application.
  Districts come from `app/services/districts.py` (codes like `ap-guntur`); official LGD codes and mandals still to import.
- **Step 4 done (not committed yet):** `vendors/admin_router.py` + `review.py`, migration 0014 (internal notes).
  Queue (submitted + under review, oldest first), filters, status counts, detail with contact/history/notes.
  Super Admin only: start review, approve (per offering; must confirm documents + GSTIN checked), reject with reason
  (vendor edits and resubmits), suspend / reinstate. Ops: view and notes only. Every decision emailed + audited.
- **Step 5 done (not committed yet):** `backend/app/modules/catalog` + `vendors/team.py`, migration 0015.
  Listings go live at once (user's decision; `CATALOG_REQUIRES_APPROVAL=true` turns approval back on). Admin can take a
  listing down (vendor emailed) and restore it. Products with pack sizes (MRP/price/stock), rental/services/labour with
  rates; legal details required (pesticide CIB no., fertilizer grade, seed variety). Over ₹50,000 → enquiry only.
  Public photos in `MEDIA_DIR` (volume `media`). Vendor staff accounts: list products only, no KYC/bank/team.
  New tables are separate from the farmer app's shop; the app switches over in Phase 3.
- **Vendor checks (not committed yet):** `vendors/verification.py`, migration 0016. Free IFSC lookup (Razorpay
  directory → bank + branch shown) and pincode lookup (India Post → wrong state refused, postal district shown to
  reviewer); outages never block. Paid GSTIN/PAN/penny-drop connector: `KYC_PROVIDER=manual` (none yet); results
  table + admin view ready. Plan: penny drop via Razorpay before first payout; GST/PAN API at ~100+ vendors.
- **Step 6 done (not committed yet):** `vendors/licences.py` + `licences_router.py`, migration 0017, scheduler job
  `licence_reminders` (09:00 IST + on start). Reminders 30/15/7/1 days before; on expiry vendor + Super Admins emailed.
  Listings needing that licence hide themselves (worked out live, `hidden_reason` explains). Renewal upload →
  Super Admin checks copy → listings back. Admin watch list: pending / expiring / expired + dashboard summary.
- **Phase 1 backend is complete.** Next: web app (`web/`, Next.js) screens for all of it, then deploy to the test VPS.
- **Web app** (`web/`, Next.js 16, English only, text logo, green accent). Test address will be
  `erp.187.127.186.5.sslip.io`; Cloudflare Turnstile on vendor sign-up (part 2).
  - Part 1 done (not committed yet): login → authenticator setup (QR + backup codes) / code, invite accept, forgot +
    reset password, My account (change password, devices, log out everywhere), app shell. Tokens only in httpOnly
    cookies; `/api/erp/*` pass-through; backend got a 60 s "refresh race" grace (migration 0018).
  - Part 2 done (not committed yet): `/register` (Cloudflare Turnstile; backend `TURNSTILE_SECRET_KEY`, web
    `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, both empty = off; required in production), vendor overview, and
    `/vendor/application` with 6 steps (business + GST/PAN uploads, offerings, districts, bank, licences, submit).
  - Part 3 done (not committed yet): admin dashboard (vendor counts), `/admin/vendors` (status tabs with counts,
    search, district/offering filters, days waiting) and `/admin/vendors/[id]` (all sections, document viewer in an
    iframe, people, automatic checks, history + internal notes; start review / approve per offering with checks /
    ask for changes / suspend / reinstate; Ops sees everything except documents and actions).
  - Part 4 done (not committed yet): vendor `/vendor/listings` (cards with photo, price, stock, visible/hidden +
    reason; hide/show/delete), add/edit form (category details, pack sizes in ₹ or rates, districts, crops, photos);
    admin `/admin/listings` (filters, take down with reason, restore, approve when approval is on).
    Web pass-throughs `/api/media/*` (public photos) and `/api/crops`.
  - Part 5 done (not committed yet): vendor `/vendor/licences` (status badges, upload renewal) and `/vendor/team`
    (invite/disable staff); admin `/admin/licences` (renewals to check / expiring / expired, approve with check,
    reject with reason), `/admin/users` (invite, resend, disable/enable, reset authenticator), `/admin/audit`
    (plain-language actions, area filter, load older), dashboard licence cards. All web screens for Phase 1 exist.
  - **Part 6 done (1 Nov): live on the test VPS at https://erp.187.127.186.5.sslip.io.** Backend upgraded (DB
    0010 → 0018, backup in /opt/annadata/backups), `web` container on 127.0.0.1:3020, nginx site + Let's Encrypt
    (auto-renew). Other sites checked: all 200. To update later: `git archive HEAD:backend` / `HEAD:web` to
    /opt/annadata/{backend,web}, then `docker compose -p annadata -f docker-compose.vps.yml up -d --build`.
    Turnstile: add `TURNSTILE_SECRET_KEY` and `TURNSTILE_SITE_KEY` to /opt/annadata/backend/.env, then
    `docker compose -p annadata -f docker-compose.vps.yml up -d` (no rebuild needed).
    Emails are still console-only (read links with `docker logs annadata-api-1`); a real email service is needed
    before outside vendors use it.
  - 2 Nov (583f924, pushed): passwords = any 8+ chars (common ones/runs/numbers-only refused);
    `ERP_MFA_REQUIRED=false` and `VENDOR_AUTO_APPROVE=true` by default while testing (production refuses both);
    link pages show the account; "Add this licence" buttons; root `1-start-backend.cmd` … `4-stop-backend.cmd`.
    **The test VPS still runs 4b25d02** (needs the update steps above to get these).
  - 2 Nov: one design system (`design/tokens.json` → `node design/build-tokens.mjs`, `--check`) for app + ERP;
    ERP logo/fonts/required * markers; vendor dashboard. Prashanth's app work (header, ad carousel, bigger text,
    multiple farms) merged into `main` (1abe836) and into the ERP branch (911cb46, his text sizes now in
    tokens.json). **VPS runs 911cb46** (backup 20261102-0726 taken first). ERP branch still not merged to main.
  - Next 16 note: middleware is called `proxy.ts`; Cache Components left off (all pages are per-user).
  - Run: `cd web; cp .env.example .env; npm install; npm run dev` (backend on 8010).
- Tests without local Python: run them in a throwaway `python:3.13-slim` container (see step 1 commands in chat).

## 11. Documents made

All in `C:\Users\Dell\Downloads\`:
- `Annadata360_BRD_v1.docx` – BRD, screen by screen (black and white, no names)
- `Annadata360_Running_Cost_Report.docx` – simple monthly cost report with AI options
- `Annadata360_Cloud_Cost_Comparison.docx` – detailed AWS / Google Cloud / DigitalOcean comparison
- `Annadata360_GoLive_Prerequisites_and_Costs.docx` – go-live checklist
- Doc generator scripts are in the old session's scratchpad (temporary).

## 12. How the user likes to work

- Simple, short answers; bullet points; next action first.
- Documents: **Word (.docx)**, simple, little content, professional, **no colours**, no personal names or "leadership".
- Slack messages: 1–2 lines, in the user's own voice.
- Never ask for or paste API keys/passwords in chat; the user edits `.env` files themselves.
- Explain before starting big changes; use a separate branch for experiments.
- On the shared VPS, never affect the other sites, databases or content.
