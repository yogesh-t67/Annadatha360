/* eslint-disable @typescript-eslint/no-require-imports -- inline requires break import cycles; see tryGuestLogin in api/tokens.ts */
import * as SecureStore from 'expo-secure-store';

const ACCESS_KEY = 'annadata.accessToken';
const REFRESH_KEY = 'annadata.refreshToken';

export interface TokenPair {
  access_token: string;
  refresh_token: string;
}

let cachedAccess: string | null | undefined;

export async function getAccessToken(): Promise<string | null> {
  if (cachedAccess === undefined) cachedAccess = await SecureStore.getItemAsync(ACCESS_KEY);
  return cachedAccess;
}

export function getRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_KEY);
}

export async function saveTokens({ access_token, refresh_token }: TokenPair): Promise<void> {
  cachedAccess = access_token;
  await SecureStore.setItemAsync(ACCESS_KEY, access_token);
  await SecureStore.setItemAsync(REFRESH_KEY, refresh_token);
}

export async function clearTokens(): Promise<void> {
  cachedAccess = null;
  await SecureStore.deleteItemAsync(ACCESS_KEY);
  await SecureStore.deleteItemAsync(REFRESH_KEY);
}

/** "offline": the guest login couldn't reach the server, so we don't know yet whether the farmer must verify. */
export type SessionStatus = 'signedIn' | 'signedOut' | 'offline';

let guestAttempt: Promise<SessionStatus> | null = null;
let guestUnavailableUntil = 0;

/**
 * Closed-beta servers (GUEST_LOGIN_ENABLED) hand out guest accounts, so testers use every feature without
 * phone verification. Concurrent callers share one request. If the server says no, we don't ask again for a
 * minute and the screens show "Verify phone". If it can't be reached, screens show "No internet" with Retry,
 * and the next call tries again straight away.
 */
function tryGuestLogin(): Promise<SessionStatus> {
  if (Date.now() < guestUnavailableUntil) return Promise.resolve('signedOut');
  guestAttempt ??= (async () => {
    try {
      // Inline require, not `await import()`: these break an import cycle, and in development Expo loads each
      // import() as a separate download, which crashes (window.location.reload on native) once Metro has
      // disconnected. require() is bundled normally and still runs only when this line is reached.
      const { guestLogin } = require('./endpoints') as typeof import('./endpoints');
      const i18n = (require('i18next') as typeof import('i18next')).default;
      await guestLogin(i18n.language === 'en' ? 'en' : 'te');
      // Tell the new account the farm details already entered on this phone (crop, district, language).
      const { useFarmStore } = require('../store/farmStore') as typeof import('../store/farmStore');
      const { syncProfile } = require('./syncProfile') as typeof import('./syncProfile');
      const farm = useFarmStore.getState();
      if (farm.onboarded) syncProfile(farm, i18n.language).catch((e) => console.warn('Profile sync failed', e));
      return 'signedIn';
    } catch (e) {
      const { ApiError } = require('./client') as typeof import('./client');
      if (e instanceof ApiError && (e.code === 'network_error' || e.code === 'timeout')) return 'offline';
      guestUnavailableUntil = Date.now() + 60_000;
      return 'signedOut';
    }
  })().finally(() => {
    guestAttempt = null;
  });
  return guestAttempt;
}

/** Whether the app can call signed-in endpoints, logging in as a guest first if the server allows it. */
export async function sessionStatus(): Promise<SessionStatus> {
  if ((await getRefreshToken()) !== null) return 'signedIn';
  return tryGuestLogin();
}

/** True when the app can call signed-in endpoints (see sessionStatus to tell "offline" from "signed out"). */
export async function hasSession(): Promise<boolean> {
  return (await sessionStatus()) === 'signedIn';
}
