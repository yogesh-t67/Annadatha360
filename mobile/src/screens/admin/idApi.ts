/** Server calls and shapes for the admin ID screens (ERP admin endpoints, signed in with an ERP account). */
import { API_BASE_URL } from '../../api/config';

export type Field = { value: string | null; confidence: number; check: boolean; note: string | null };

export type Corners = [number, number][]; // top-left, top-right, bottom-right, bottom-left; 0–1 of the photo

/** One photographed side of the card, read by the server (idverify/aadhaar_scan.py): no QR, only what's printed. */
export type CaptureOut = {
  side: 'front' | 'back';
  detected_side: string | null;
  ok: boolean;
  problems: string[];
  tips: string[];
  quality: { brightness: number; sharpness: number; glare: number };
  corners: Corners;
  card_found: boolean;
  /** The card cut out and flattened (data: URL); shown on screen, never saved. */
  card_image: string;
  number: Field; // the FULL number: shown on screen, never saved
  number_valid: boolean;
  masked: boolean;
  last4: string | null;
  name: Field | null;
  father_name: Field | null;
  dob: Field | null;
  gender: Field | null;
  address: Field | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
  /** Per detail, how the phone's and the server's readings compared: both | one | differ | none. */
  readers: Record<string, string>;
  lines: string[];
  /** Another card was photographed: every detail is empty and no lines come back. */
  not_aadhaar: boolean;
  /** What it looks like instead ("PAN card"), when that's clear. */
  looks_like: string | null;
};

export class ServerError extends Error {}

/** XHR rather than fetch: Expo's fetch can't send React Native file parts (see api/client.ts). */
export function call<T>(
  path: string,
  token: string | null,
  body?: FormData | object,
  timeoutMs = 60_000,
  method: 'GET' | 'POST' | 'DELETE' = body === undefined ? 'GET' : 'POST',
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, `${API_BASE_URL}/erp${path}`);
    xhr.setRequestHeader('Accept', 'application/json');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    const isForm = body instanceof FormData;
    if (body !== undefined && !isForm) xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.timeout = timeoutMs;
    xhr.onload = () => {
      let data: any = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* not JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as T);
      else if (xhr.status === 403) reject(new ServerError('This account is not allowed to verify IDs (Super Admin only).'));
      else reject(new ServerError(data?.error?.message ?? `Server error (${xhr.status})`));
    };
    xhr.ontimeout = () => reject(new ServerError('The server took too long. Try again.'));
    xhr.onerror = () => reject(new ServerError(`Can't reach the server at ${API_BASE_URL}. Is the backend running?`));
    xhr.send(body === undefined ? null : isForm ? body : JSON.stringify(body));
  });
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

export function photoForm(uri: string) {
  const form = new FormData();
  form.append('file', { uri, name: 'card.jpg', type: 'image/jpeg' } as unknown as Blob);
  return form;
}
