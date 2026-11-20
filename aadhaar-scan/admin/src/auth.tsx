import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, getToken, LOGGED_OUT_EVENT, setToken, type LoginOut, type Me } from './api';

interface AuthState {
  me: Me | null;
  loading: boolean;
  notice: string | null; // why we're back at the login page
  login: (username: string, password: string) => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
  can: (permission: string) => boolean;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(Boolean(getToken()));
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!getToken()) return;
    try {
      setMe(await api<Me>('/me'));
    } catch {
      /* a 401 is handled by the logged-out event */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onOut = (e: Event) => {
      setMe(null);
      setLoading(false);
      setNotice((e as CustomEvent<string>).detail || 'Your session has ended. Log in again.');
    };
    window.addEventListener(LOGGED_OUT_EVENT, onOut);
    return () => window.removeEventListener(LOGGED_OUT_EVENT, onOut);
  }, [refresh]);

  const accept = (out: LoginOut) => {
    setToken(out.token);
    setMe(out.me);
    setNotice(null);
  };

  const value: AuthState = {
    me,
    loading,
    notice,
    login: async (username, password) => accept(await api<LoginOut>('/auth/login', 'POST', { username, password })),
    changePassword: async (current, next) =>
      accept(await api<LoginOut>('/me/password', 'POST', { current_password: current, new_password: next })),
    logout: () => {
      setToken(null);
      setMe(null);
      setNotice(null);
    },
    refresh,
    can: (p) => Boolean(me?.permissions.includes(p)),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
