// Times are shown in the plant's time zone, 24-hour, with mono digits.
const cache = new Map<string, Intl.DateTimeFormat>();

function fmt(tz: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = tz + JSON.stringify(opts);
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', ...opts });
    cache.set(key, f);
  }
  return f;
}

export const hhmm = (iso: string | number | Date, tz: string) =>
  fmt(tz, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

export function clockLabel(now: Date, tz: string): { day: string; time: string } {
  const parts = fmt(tz, { weekday: 'short', day: '2-digit', month: 'short' }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return { day: `${get('weekday')} ${get('day')} ${get('month')}`.toUpperCase(), time: hhmm(now, tz) };
}

export function dayLabel(iso: string, tz: string): string {
  return fmt(tz, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso));
}

/** Minutes since local midnight in the plant's time zone. */
export function minutesOfDay(at: Date, tz: string): number {
  const [h, m] = hhmm(at, tz).split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export const pad2 = (n: number) => String(n).padStart(2, '0');
export const shortHash = (h: string) => `${h.slice(0, 4)}…${h.slice(-4)}`;

/** 18 min, 2 h, 3 h 12 min: how long is left (or how late). */
export function minutesLabel(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}
