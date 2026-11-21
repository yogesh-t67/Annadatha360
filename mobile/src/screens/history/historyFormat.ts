type TFn = (key: string, params?: Record<string, unknown>) => string;

/** YYYY-MM-DD as a local date (not UTC midnight, which can show the day before). */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toDay(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export function addDays(day: string, n: number): string {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return toDay(d);
}

export const today = () => toDay(new Date());

/** "Today", "Yesterday" or "12 Aug 2026" (month names from the translations). */
export function formatDay(day: string, t: TFn): string {
  if (day === today()) return t('history.today');
  if (day === addDays(today(), -1)) return t('history.yesterday');
  const d = parseDay(day);
  return `${d.getDate()} ${t(`history.months.${d.getMonth()}`)} ${d.getFullYear()}`;
}
