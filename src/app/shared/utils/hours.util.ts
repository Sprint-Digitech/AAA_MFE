/**
 * Hours are always shown as H:MM (7:18, never 7.3). Two kinds of numbers come from the APIs:
 *  - decimal hours (OT rows, OT bank, averages): 7.3 = 7 h 18 min      -> hoursToHm(7.3)   = "7:18"
 *  - "hrs.mm" pseudo-decimals (monthly report worked / scheduled hours,
 *    deducted hours): 27.56 = 27 h 56 min (minutes never reach .60)    -> hrsMmToHm(27.56) = "27:56"
 * Values that are already "H:MM" text pass through unchanged. Null / empty / NaN -> "0:00".
 */
export function minutesToHm(totalMinutes: number | null | undefined): string {
  const m = Math.round(Number(totalMinutes) || 0);
  const sign = m < 0 ? '-' : '';
  const abs = Math.abs(m);
  return `${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, '0')}`;
}

export function hoursToHm(hours: number | string | null | undefined): string {
  if (typeof hours === 'string') {
    const t = hours.trim();
    if (/^-?\d+:\d{1,2}$/.test(t)) return normalizeHm(t);
    hours = t === '' ? 0 : Number(t);
  }
  const n = Number(hours);
  return Number.isFinite(n) ? minutesToHm(n * 60) : '0:00';
}

export function hrsMmToHm(value: number | string | null | undefined): string {
  if (typeof value === 'string' && /^-?\d+:\d{1,2}$/.test(value.trim())) return normalizeHm(value.trim());
  const n = Number(value);
  if (!Number.isFinite(n)) return '0:00';
  const sign = n < 0 ? -1 : 1;
  const abs = Math.abs(n);
  const h = Math.trunc(abs);
  const m = Math.round((abs - h) * 100);
  return minutesToHm(sign * (h * 60 + m));
}

/** "7:18" / "7.3" / 7.3 -> decimal hours (for inputs that accept either form). NaN when unreadable. */
export function parseHours(input: string | number | null | undefined): number {
  if (typeof input === 'number') return input;
  const t = (input ?? '').toString().trim();
  if (!t) return NaN;
  const hm = /^(-?)(\d+):(\d{1,2})$/.exec(t);
  if (hm) {
    const mins = +hm[3];
    if (mins > 59) return NaN;
    return (hm[1] ? -1 : 1) * (+hm[2] + mins / 60);
  }
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

function normalizeHm(t: string): string {
  const [h, m] = t.replace('-', '').split(':');
  return `${t.startsWith('-') ? '-' : ''}${+h}:${m.padStart(2, '0')}`;
}
