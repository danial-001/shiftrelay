import type { Entry, Severity } from './types';

export const SEVERITY_RANK: Record<Severity, number> = { stop: 0, warn: 1, note: 2 };

/** Most urgent first: severity, then the longest-carried open action, then station number. */
export function sortEntries<T extends Pick<Entry, 'severity' | 'max_carried' | 'station'>>(entries: T[]): T[] {
  return [...entries].sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.max_carried - a.max_carried || a.station - b.station,
  );
}

export type CarriedLevel = 'new' | 'one' | 'two' | 'stuck';

export function carriedLevel(n: number): CarriedLevel {
  if (n <= 0) return 'new';
  if (n === 1) return 'one';
  if (n === 2) return 'two';
  return 'stuck';
}

export function carriedLabel(n: number): string {
  if (n <= 0) return 'New';
  if (n >= 3) return `Stuck ${n}×`;
  return `Carried ${n}×`;
}

/** Stop and Warn stations need a read-back before the handover can be acknowledged. */
export const needsReadBack = (s: Severity) => s === 'stop' || s === 'warn';

/** The compact form used in the station list. */
export function carriedShort(n: number): string {
  if (n <= 0) return '';
  return n >= 3 ? 'Stuck' : `${n}×`;
}

export function countBySeverity(items: { severity: Severity | null }[]): Record<Severity, number> {
  const out: Record<Severity, number> = { stop: 0, warn: 0, note: 0 };
  for (const i of items) if (i.severity) out[i.severity] += 1;
  return out;
}
