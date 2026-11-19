// Indian formats: DD-MM-YYYY dates, India time (UTC+5:30, no daylight saving).

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

function toIst(iso: string): Date | null {
  // The server sends UTC; treat a time without a zone as UTC too.
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(iso);
  const t = Date.parse(hasZone ? iso : `${iso}Z`);
  if (Number.isNaN(t)) return null;
  return new Date(t + IST_OFFSET_MS);
}

const pad = (n: number) => String(n).padStart(2, '0');

export function formatDate(iso: string | null | undefined): string {
  const d = iso ? toIst(iso) : null;
  if (!d) return '';
  return `${pad(d.getUTCDate())}-${pad(d.getUTCMonth() + 1)}-${d.getUTCFullYear()}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  const d = iso ? toIst(iso) : null;
  if (!d) return '';
  const h = d.getUTCHours();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${formatDate(iso)}, ${h12}:${pad(d.getUTCMinutes())} ${h < 12 ? 'am' : 'pm'}`;
}

export function digitsOnly(s: string): string {
  return s.replace(/\D/g, '');
}

/** "123456789012" → "1234 5678 9012" (as typed, up to 12 digits). */
export function formatAadhaar(s: string): string {
  const d = digitsOnly(s).slice(0, 12);
  return [d.slice(0, 4), d.slice(4, 8), d.slice(8, 12)].filter(Boolean).join(' ');
}

/** Keeps digits and dashes only, auto-inserting dashes for DD-MM-YYYY. */
export function formatDobInput(s: string): string {
  const d = digitsOnly(s).slice(0, 8);
  if (d.length <= 4 && !s.includes('-')) return d; // could be a year only
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}-${d.slice(2)}`;
  return `${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4)}`;
}

export function dobValid(s: string): boolean {
  if (/^\d{4}$/.test(s)) return true;
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s);
  if (!m) return false;
  const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}
