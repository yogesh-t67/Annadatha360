# Annadata Aadhaar Scan (staff app)

The staff phone app: photograph both sides of an Aadhaar card, check what the server read, take the holder's
consent, save. Staff can later open only the cards they scanned themselves. Expo SDK 57, TypeScript, React Navigation.
It runs in **Expo Go** (no custom native code).

The server lives in `../server`; the app talks to it at `EXPO_PUBLIC_API_BASE_URL` (the server root, without `/api`).

## Run on a phone with Expo Go

1. Install **Expo Go** (SDK 57) on an Android phone or iPhone.
2. Put the phone and this computer on the **same Wi-Fi**, and make sure the server is running
   (`http://<this computer's IP>:8031/api/docs` should open in the phone's browser).
3. Set the server address in `app/.env` (it is not committed):

   ```
   EXPO_PUBLIC_API_BASE_URL=http://192.168.101.138:8031
   ```

4. Start it:

   ```
   cd app
   npm install
   npx expo start
   ```

5. Scan the QR code shown in the terminal (Android: from Expo Go; iPhone: with the Camera app).

After changing `.env`, restart with `npx expo start --clear`.

Checks: `npx tsc --noEmit`.

## Build an APK with EAS

The APK talks to the server at the URL set in `eas.json` for the profile (now the placeholder
`https://example.invalid`). Put the real **https** server root there first: Android release builds don't allow plain
`http://` addresses.

```
npm install -g eas-cli
eas login
eas init                                    # once: links the app to your Expo account
eas build --platform android --profile preview
```

`preview` (and `development`) build an installable APK for internal sharing; `production` builds a store bundle.
EAS prints a link to download the APK when the build finishes.

## Privacy

- Scan results stay in memory only and are cleared after save or cancel; photos are never put in the gallery, and the
  temporary photo files are deleted after upload.
- Screenshots are blocked on the scan results, Review, Consent, Done and saved-card screens.
- Only the login token is stored on the phone (in the secure store).
