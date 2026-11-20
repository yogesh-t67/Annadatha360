import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { api, ApiError, setApiHooks, type LoginOut, type Me } from './api';
import { scanSession } from './scanSession';

const TOKEN_KEY = 'aadhaar_scan_token';
const EXPIRES_KEY = 'aadhaar_scan_token_expires';

type AuthState = {
  ready: boolean;
  me: Me | null;
  switchOff: ApiError | null;
  login: (username: string, password: string) => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
  refreshMe: () => Promise<void>;
  logout: () => Promise<void>;
  dismissSwitchOff: () => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function can(me: Me | null, permission: string): boolean {
  return !!me && me.permissions.includes(permission);
}

export function switchOn(me: Me | null, key: string): boolean {
  return !!me && me.switches[key] !== false;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [switchOff, setSwitchOff] = useState<ApiError | null>(null);
  const token = useRef<string | null>(null);

  const forget = useCallback(async () => {
    token.current = null;
    scanSession.clear();
    setMe(null);
    await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
    await SecureStore.deleteItemAsync(EXPIRES_KEY).catch(() => {});
  }, []);

  const keep = useCallback(async (out: LoginOut) => {
    token.current = out.token;
    await SecureStore.setItemAsync(TOKEN_KEY, out.token);
    await SecureStore.setItemAsync(EXPIRES_KEY, out.expires_at);
    setMe(out.me);
  }, []);

  useEffect(() => {
    setApiHooks({
      getToken: () => token.current,
      onUnauthorized: () => {
        void forget();
      },
      onSwitchOff: (e) => setSwitchOff(e),
    });
  }, [forget]);

  // Back in after the app was closed: use the saved token if it is still good.
  useEffect(() => {
    (async () => {
      try {
        const saved = await SecureStore.getItemAsync(TOKEN_KEY);
        const expires = await SecureStore.getItemAsync(EXPIRES_KEY);
        if (saved && expires && Date.parse(expires) > Date.now() + 60_000) {
          token.current = saved;
          setMe(await api.me());
        } else if (saved) {
          await forget();
        }
      } catch {
        // Couldn't confirm the saved login (a 401 already cleared it): ask to log in again.
        token.current = null;
      } finally {
        setReady(true);
      }
    })();
  }, [forget]);

  // Stable across renders: screens refresh with it when they come into view, and a new function every time `me`
  // changed made that refresh run again, in a loop.
  const refreshMe = useCallback(async () => {
    if (token.current) setMe(await api.me());
  }, []);
  const login = useCallback(
    async (username: string, password: string) => keep(await api.login(username.trim(), password)),
    [keep],
  );
  const changePassword = useCallback(
    async (current: string, next: string) => keep(await api.changePassword(current, next)),
    [keep],
  );
  const logout = useCallback(async () => {
    setSwitchOff(null);
    await forget();
  }, [forget]);
  const dismissSwitchOff = useCallback(() => setSwitchOff(null), []);

  const value = useMemo<AuthState>(
    () => ({ ready, me, switchOff, login, changePassword, refreshMe, logout, dismissSwitchOff }),
    [ready, me, switchOff, login, changePassword, refreshMe, logout, dismissSwitchOff],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}
