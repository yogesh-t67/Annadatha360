const TZ = 'Asia/Kolkata';

export const num = (n: number) => n.toLocaleString('en-IN');

function parse(iso: string): Date {
  // The server sends UTC times; treat a time without a zone as UTC.
  return new Date(/(Z|[+-]\d\d:?\d\d)$/i.test(iso) ? iso : `${iso}Z`);
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return parse(iso).toLocaleString('en-IN', {
    timeZone: TZ,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function dateOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  return parse(iso).toLocaleDateString('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' });
}

/** A calendar date "2026-11-19" (already an India date) → labels. */
export function shortDay(day: string): { label: string; weekday: string } {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  return {
    label: dt.toLocaleDateString('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' }),
    weekday: dt.toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short' }),
  };
}

export function relative(iso: string | null | undefined): string {
  if (!iso) return 'never';
  const mins = Math.round((Date.now() - parse(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  return dateTime(iso);
}
