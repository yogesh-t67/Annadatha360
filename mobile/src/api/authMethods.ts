import { getAuthMethods } from './endpoints';

export interface AuthMethods {
  /** Mobile number + password (demo servers, while SMS codes are not live). */
  password: boolean;
  /** Mobile number + 6-digit SMS code. */
  otp: boolean;
  /** Testing: register and log in with a name + password, no mobile number. */
  name: boolean;
}

/** What the app assumes when the server can't be asked: today's SMS-code screens. */
const FALLBACK: AuthMethods = { password: false, otp: true, name: false };

let known: AuthMethods | null = null;
let pending: Promise<AuthMethods> | null = null;

/**
 * Which login the server offers, asked once and kept in memory. A failed call answers with the SMS-code
 * fallback but is not remembered, so the next tap asks again (the server may just have been waking up).
 */
export function authMethods(): Promise<AuthMethods> {
  if (known) return Promise.resolve(known);
  pending ??= getAuthMethods()
    .then((m) => {
      known = { password: m.password === true, otp: m.otp !== false, name: m.name === true };
      return known;
    })
    .catch(() => FALLBACK)
    .finally(() => {
      pending = null;
    });
  return pending;
}

/** Start asking early (the Welcome screen), so a tap on Login / Register doesn't wait. */
export function prefetchAuthMethods(): void {
  authMethods().catch(() => undefined);
}
