# Annadata 360: onboarding (mobile app UI)

Welcome! This gets you from a fresh clone to changing the app on your phone in about 15 minutes.
If you use Claude Code, start your first chat with: **"Read ONBOARDING.md, then help me with …"**

## 1. What the project is

- **Annadata 360**: an Android farming app for farmers in **Andhra Pradesh and Telangana**, in **Telugu and English**.
- Farmers ask questions **by voice** (an animated farmer avatar listens and talks), check sick crops with a **photo**,
  and see **weather**, **mandi prices**, **irrigation advice**, **government schemes** and farm **services**.
- The repo has three parts:

| Folder | What | Your scope for now |
|---|---|---|
| `mobile/` | The farmer app: Expo SDK 57, React Native 0.86, TypeScript | ✅ **Yes: the UI** |
| `backend/` | FastAPI + PostgreSQL API | ❌ Don't change (ask first) |
| `web/` | ERP website for vendors and admins (Next.js) | ❌ Not yet |

## 2. One-time setup

You need: **Node.js 22**, **git**, and an **Android phone** with **Expo Go for SDK 57** from the Play Store.
Laptop and phone on the **same Wi-Fi** is easiest.

```bash
git clone https://github.com/yogesh-t67/Annadatha360.git
cd Annadatha360
git switch main          # IMPORTANT: the clone may start on an old branch; all work is based on main
cd mobile
npm install
```

Create **`mobile/.env`** (it's git-ignored; never commit it) with this one line:

```
EXPO_PUBLIC_API_BASE_URL=https://annadata.187.127.186.5.sslip.io/api/v1
```

That's the shared **test server**. You don't need to run the backend yourself.

## 3. Run the app

```bash
cd mobile
npx expo start           # if the phone can't connect (different networks): npx expo start --tunnel
```

Scan the QR code with **Expo Go**. Save a file and the app reloads on the phone.

- **Logging in:** the test server allows **guest login**, so the app signs you in automatically. To test the phone-OTP
  screens, ask Yogesh for a test number and code.
- **Test data only.** The test server's AI is a free Google tier that may keep what is sent to it, so never enter real
  farmers' details.
- **Voice and camera** features need the real phone (they don't work in a browser or emulator).
- After changing `.env`, stop and restart `npx expo start`.

## 4. Where things are (`mobile/src/`)

| Folder | What's inside |
|---|---|
| `screens/onboarding/` | Welcome, language, farmer profile, farm location, crops, phone verification |
| `screens/main/` | Home, Voice assistant, My Farm, Services (the bottom tabs) |
| `screens/features/` | Weather, Market prices, Crop diagnosis, Irrigation, Schemes, Alerts, Expert help, Settings |
| `components/` | Shared pieces: `AppHeader`, `FeatureTile`, `ListItem`, `FarmerAvatar`, `primitives/` … |
| `theme/` | **`tokens.ts`**: colours, spacing, font sizes. Use these; don't hard-code colours. |
| `i18n/locales/` | All text, in **Telugu (`te`)** and **English (`en`)** |
| `navigation/` | Screens and tabs: **React Navigation** (`RootNavigator.tsx`, `MainTabs.tsx`) |
| `api/` | Talking to the backend (`client.ts`, `endpoints.ts`) |
| `voice/` | Recording and speaking for the voice assistant |
| `data/` | Static lists (districts, crops, images) |

Note: `mobile/AGENTS.md` is Expo's generic guide and mentions **Expo Router**. This app uses **React Navigation**
(`src/navigation/`). Follow the existing code, not that section.

## 5. Rules for UI changes

1. **Every piece of text in both languages.** Add it to the Telugu and English files in `i18n/locales/`; never type
   text straight into a screen. Telugu is the main language: farmers read it first.
2. **Use the theme** (`theme/tokens.ts`) for colours, spacing and type, so screens look consistent.
3. **Big, simple, readable.** Many farmers aren't comfortable with phones: large tap targets, short labels, icons
   with text, nothing that depends on reading small print.
4. **Add packages with `npx expo install <name>`** (not `npm install`), so the version matches SDK 57.
5. **Expo Go only runs packages it already includes.** If a package needs native code, Expo Go can't run it; ask
   before adding one.
6. **Expo changes a lot between versions.** Check the SDK 57 docs (https://docs.expo.dev/versions/v57.0.0/) rather
   than memory, and that goes for Claude too.
7. **Before you push:** `npx tsc --noEmit` must pass with no errors.
8. **Never commit `.env`**, keys or passwords.

## 6. Day-to-day workflow

```bash
git switch main && git pull                      # start from the latest main
git switch -c feature/mobile-<short-name>        # one branch per change, e.g. feature/mobile-home-cards
# … make changes, check them in Expo Go …
cd mobile && npx tsc --noEmit                    # must be clean
git add -A && git commit -m "Home: bigger weather card, Telugu labels"
git push -u origin feature/mobile-<short-name>
```

Then open a **Pull Request into `main`** on GitHub. Add a screenshot or a short screen recording from the phone for
anything visual. **Yogesh reviews and merges.** Never push straight to `main`.

## 7. How a change reaches testers

```
you change a screen → check it in Expo Go → Pull Request → Yogesh merges into main → Yogesh builds a test APK → testers install it
```

- **UI-only changes don't need a server deploy.** The server (VPS) runs the backend. Your screen changes ship
  inside the app.
- Test APKs are built in the cloud with EAS (`npx eas-cli build --platform android --profile vps`). For now Yogesh
  runs this, as the Expo account owner.
- If a screen needs **new data from the backend**, raise it with Yogesh first. Backend changes and server deploys
  are done by him.

## 8. Asking for help

- **Yogesh** (project owner): reviews, merges, test numbers, server and backend questions.
- Stuck on setup? Check, in order: the phone has **Expo Go for SDK 57**, `mobile/.env` has the test-server line,
  and you restarted `npx expo start`. On a different network than the laptop, use `--tunnel`.
