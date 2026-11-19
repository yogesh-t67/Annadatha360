// Talking to the server. The token lives in sessionStorage only (gone when the tab closes).
// Record responses are never stored anywhere beyond the component that shows them.

const TOKEN_KEY = 'aas.token';

export function getToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null) {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* private mode: the session simply won't survive a reload */
  }
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Fired when the server says the session is over; the app goes back to the login page. */
export const LOGGED_OUT_EVENT = 'aas:logged-out';

type Query = Record<string, string | number | null | undefined>;

export function qs(params: Query): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined && v !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

async function request(path: string, method: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      credentials: 'omit',
    });
  } catch {
    throw new ApiError(0, 'network', "Can't reach the server. Check your connection and try again.");
  }
  if (res.ok) return res;

  let code = 'error';
  let message = `Something went wrong (${res.status}).`;
  let details: unknown;
  try {
    const data = await res.json();
    if (data?.error) {
      code = data.error.code ?? code;
      message = data.error.message ?? message;
      details = data.error.details;
    }
  } catch {
    /* not JSON */
  }
  if (res.status === 401 && path !== '/auth/login') {
    setToken(null);
    window.dispatchEvent(new CustomEvent(LOGGED_OUT_EVENT, { detail: message }));
  }
  throw new ApiError(res.status, code, message, details);
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await request(path, method, body);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Downloads a file that needs the auth header (so not a plain link). */
export async function download(path: string, fallbackName: string): Promise<void> {
  const res = await request(path, 'GET');
  const blob = await res.blob();
  const cd = res.headers.get('Content-Disposition') ?? '';
  const name = /filename="([^"]+)"/.exec(cd)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A readable message from anything thrown. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'invalid_input' && Array.isArray(e.details) && e.details.length) {
      return `${e.message}: ${e.details.join(', ')}`;
    }
    return e.message;
  }
  return 'Something went wrong. Try again.';
}

// --- Shapes (mirror server/app/routers) ---------------------------------------------------------

export interface Me {
  id: string;
  name: string;
  email: string;
  role: string;
  must_change_password: boolean;
  permissions: string[];
  switches: Record<string, boolean>;
}

export interface LoginOut {
  token: string;
  expires_at: string;
  me: Me;
}

export interface Person {
  id: string;
  name: string;
}

export type QrCheck = 'verified' | 'not_verified' | 'unsigned' | 'none' | string;

export interface RecordSummary {
  id: string;
  name: string;
  masked_number: string;
  gender: string | null;
  district: string | null;
  state: string | null;
  qr_check: QrCheck;
  qr_mismatch: boolean;
  scanned_by: Person | null;
  created_at: string;
}

export interface RecordOut extends RecordSummary {
  number: string;
  care_of: string | null;
  dob: string | null;
  address: string | null;
  pincode: string | null;
  mobile: string | null;
  notes: string | null;
  sources: Record<string, string>;
  qr_signed_by: string | null;
  photo: string | null;
  front_image: string | null;
  back_image: string | null;
  consent_at: string | null; // null: saved without asking
  updated_at: string;
  can_edit: boolean;
  can_delete: boolean;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pages: number;
}

export interface StaffCount {
  id: string;
  name: string;
  active: boolean;
  today: number;
  week: number;
  total: number;
  last_scan_at: string | null;
}

export interface Stats {
  total: number;
  today: number;
  week: number;
  verified: number;
  not_verified: number;
  no_qr: number;
  mismatches: number;
  staff: StaffCount[];
  days: { day: string; count: number }[];
}

export interface UserOut {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: 'admin' | 'staff';
  active: boolean;
  must_change_password: boolean;
  last_login_at: string | null;
  created_at: string;
  scans: number;
}

export interface NewPasswordOut {
  user: UserOut;
  temporary_password: string;
}

export interface AccessState {
  permissions: { key: string; label: string }[];
  roles: {
    role: string;
    label: string;
    allowed: Record<string, boolean>;
    defaults: Record<string, boolean>;
    locked: string[];
  }[];
  users: {
    id: string;
    name: string;
    role: string;
    active: boolean;
    overrides: Record<string, boolean>;
    effective: Record<string, boolean>;
    locked: string[];
  }[];
  switches: { key: string; label: string; description: string; on: boolean }[];
}

export interface AuditEvent {
  at: string;
  action: string;
  label: string;
  actor: string | null;
  target_user: string | null;
  record_id: string | null;
  detail: Record<string, unknown>;
  ip: string | null;
}
