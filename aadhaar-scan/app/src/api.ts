// The scan server's API. Every error is {"error": {"code", "message", "details?"}}.
// Nothing here logs request or response bodies: they carry Aadhaar details.

const ROOT = (process.env.EXPO_PUBLIC_API_BASE_URL ?? '').replace(/\/+$/, '');

// --- Shapes (see server/app/routers) ------------------------------------------------------------

/** How many cards I have scanned (counts only). Days are India-time dates, oldest first. */
export type MyStats = {
  today: number;
  week: number;
  month: number;
  total: number;
  last_scan_at: string | null;
  days: { day: string; count: number }[];
  member_since: string;
};

export type Me = {
  id: string;
  name: string;
  username: string;
  role: string;
  must_change_password: boolean;
  permissions: string[];
  switches: Record<string, boolean>;
};

export type LoginOut = { token: string; expires_at: string; me: Me };

export type FieldOut = { value: string | null; confidence: number; check: boolean; note?: string | null };

export type QrOut = {
  signature: 'verified' | 'not_verified' | 'unsigned' | string;
  signed_by: string | null;
  name: string;
  dob: string | null;
  gender: string | null;
  care_of: string | null;
  address: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
  last4: string | null;
  receipt: string;
};

export type Side = 'front' | 'back';

export type ScanOut = {
  side: Side;
  ok: boolean;
  problems: string[];
  tips: string[];
  detected_side: string | null;
  card_image: string;
  number: FieldOut;
  number_valid: boolean;
  masked: boolean;
  last4: string | null;
  name: FieldOut | null;
  father_name: FieldOut | null;
  dob: FieldOut | null;
  gender: FieldOut | null;
  address: FieldOut | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
  mobile: FieldOut | null; // 10-digit mobile, when printed on the card
  qr: QrOut | null;
  qr_mismatch: string[];
  not_aadhaar: boolean;
  looks_like: string | null;
  /** aadhaar: carry on. Otherwise the photo can't be used, and verdict_message says why. */
  verdict: 'aadhaar' | 'not_aadhaar' | 'no_card' | 'wrong_side';
  verdict_message: string | null;
};

export type NumberCheckOut = { valid: boolean; formatted: string | null; warnings: string[] };

export type SourceTag = 'qr' | 'front' | 'back' | 'typed';

export type RecordIn = {
  number: string;
  name: string;
  care_of: string | null;
  dob: string | null;
  gender: string | null;
  address: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
  mobile: string | null;
  notes: string | null;
  sources: Record<string, SourceTag>;
  // No photos and no QR are sent: only the details are stored.
  consent: boolean;
  allow_repeat?: boolean;
};

export type Person = { id: string; name: string };

export type RecordSummary = {
  id: string;
  name: string;
  masked_number: string;
  gender: string | null;
  district: string | null;
  state: string | null;
  qr_check: string; // verified | not_verified | unsigned | none
  qr_mismatch: boolean;
  scanned_by: Person | null;
  created_at: string;
};

export type RecordOut = RecordSummary & {
  number: string;
  care_of: string | null;
  dob: string | null;
  address: string | null;
  pincode: string | null;
  mobile: string | null;
  notes: string | null;
  sources: Record<string, string>;
  qr_signed_by: string | null;
  consent_at: string | null;
  updated_at: string;
  can_edit: boolean;
  can_delete: boolean;
};

export type RecordPage = { items: RecordSummary[]; total: number; page: number; pages: number };

export type Repeat = { scanned_at: string; by_you: boolean };

// --- Errors -------------------------------------------------------------------------------------

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

/** A feature the admin turned off (503 scanning_off, saving_off, staff_app_off, ...). */
export function isSwitchOff(e: unknown): e is ApiError {
  return e instanceof ApiError && e.status === 503 && e.code.endsWith('_off');
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return 'Something went wrong. Please try again.';
}

// --- Client -------------------------------------------------------------------------------------

type Hooks = {
  getToken: () => string | null;
  onUnauthorized: () => void;
  onSwitchOff: (e: ApiError) => void;
};

let hooks: Hooks = { getToken: () => null, onUnauthorized: () => {}, onSwitchOff: () => {} };

export function setApiHooks(h: Hooks) {
  hooks = h;
}

type Options = {
  method?: string;
  body?: unknown;
  form?: FormData;
  token?: string | null; // overrides the stored token
  timeoutMs?: number;
  /** Don't raise the full-screen "switched off" message for this call (the screen handles it). */
  quietSwitches?: string[];
};

async function request<T>(path: string, opts: Options = {}): Promise<T> {
  if (!ROOT) throw new ApiError(0, 'no_server', 'The app has no server address set (EXPO_PUBLIC_API_BASE_URL).');
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = opts.token !== undefined ? opts.token : hooks.getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (opts.form) {
    body = opts.form; // fetch sets the multipart boundary itself
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }

  if (opts.form) return finish<T>(path, await sendForm(`${ROOT}${path}`, opts.method ?? 'POST', headers, opts.form, opts.timeoutMs ?? 30000), opts);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 30000);
  let res: Response;
  try {
    res = await fetch(`${ROOT}${path}`, { method: opts.method ?? 'GET', headers, body, signal: controller.signal });
  } catch {
    throw new ApiError(
      0,
      controller.signal.aborted ? 'timeout' : 'network',
      controller.signal.aborted
        ? 'The server took too long to answer. Please try again.'
        : "Can't reach the server. Check the internet connection and try again.",
    );
  } finally {
    clearTimeout(timer);
  }
  return finish<T>(path, res, opts);
}

/**
 * Photo uploads go through React Native's XMLHttpRequest: Expo SDK 57 replaces the global fetch with expo/fetch,
 * which can't send a file part ({uri, name, type}) — the upload fails before it leaves the phone.
 */
function sendForm(url: string, method: string, headers: Record<string, string>, form: FormData, timeoutMs: number) {
  return new Promise<Response>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.timeout = timeoutMs;
    xhr.onload = () => resolve(new Response(xhr.responseText, { status: xhr.status }));
    xhr.ontimeout = () => reject(new ApiError(0, 'timeout', 'The server took too long to answer. Please try again.'));
    xhr.onerror = () =>
      reject(new ApiError(0, 'network', "Can't reach the server. Check the internet connection and try again."));
    xhr.send(form);
  });
}

async function finish<T>(path: string, res: Response, opts: Options): Promise<T> {
  let data: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    const e = new ApiError(
      res.status,
      err?.code ?? 'error',
      err?.message ?? `The server answered with an error (${res.status}). Please try again.`,
      err?.details,
    );
    if (res.status === 401 && path !== '/api/auth/login' && path !== '/api/me/password') hooks.onUnauthorized();
    if (isSwitchOff(e) && !(opts.quietSwitches ?? []).includes(e.code)) hooks.onSwitchOff(e);
    throw e;
  }
  return data as T;
}

// --- Endpoints ----------------------------------------------------------------------------------

export const api = {
  login: (username: string, password: string) =>
    request<LoginOut>('/api/auth/login', {
      method: 'POST',
      body: { username, password },
      token: null,
    }),

  me: (token?: string) => request<Me>('/api/me', token ? { token } : {}),

  myStats: () => request<MyStats>('/api/me/stats'),

  changePassword: (current_password: string, new_password: string) =>
    request<LoginOut>('/api/me/password', { method: 'POST', body: { current_password, new_password } }),

  scan: (side: Side, uri: string) => {
    const form = new FormData();
    // React Native's FormData takes a file as {uri, name, type}.
    form.append('file', { uri, name: `${side}.jpg`, type: 'image/jpeg' } as unknown as Blob);
    return request<ScanOut>(`/api/scan/${side}`, { method: 'POST', form, timeoutMs: 120000 });
  },

  checkNumber: (number: string, qr_last4: string | null) =>
    request<NumberCheckOut>('/api/scan/check-number', {
      method: 'POST',
      body: { number, qr_last4: qr_last4 && /^\d{4}$/.test(qr_last4) ? qr_last4 : null },
    }),

  myRecords: (q: string, page: number) => {
    const params = `page=${page}${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''}`;
    return request<RecordPage>(`/api/records/mine?${params}`, { quietSwitches: ['staff_history_off'] });
  },

  record: (id: string) => request<RecordOut>(`/api/records/${encodeURIComponent(id)}`, { quietSwitches: ['staff_history_off'] }),

  save: (body: RecordIn) => request<RecordOut>('/api/records', { method: 'POST', body, timeoutMs: 60000 }),
};
