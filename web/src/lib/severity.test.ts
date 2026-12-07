import { describe, expect, it } from 'vitest';
import { carriedLabel, carriedLevel, carriedShort, countBySeverity, needsReadBack, sortEntries } from './severity';

describe('sortEntries', () => {
  it('puts stop first, then the longest-carried, then station number', () => {
    const stations = [
      { station: 21, severity: 'note' as const, max_carried: 0 },
      { station: 4, severity: 'stop' as const, max_carried: 1 },
      { station: 7, severity: 'warn' as const, max_carried: 2 },
      { station: 12, severity: 'stop' as const, max_carried: 3 },
      { station: 15, severity: 'warn' as const, max_carried: 2 },
      { station: 1, severity: 'note' as const, max_carried: 0 },
    ];
    expect(sortEntries(stations).map((b) => b.station)).toEqual([12, 4, 7, 15, 1, 21]);
  });
  it('does not mutate its input', () => {
    const input = [{ station: 2, severity: 'note' as const, max_carried: 0 }, { station: 1, severity: 'stop' as const, max_carried: 0 }];
    sortEntries(input);
    expect(input[0]!.station).toBe(2);
  });
});

describe('carried labels', () => {
  it.each([
    [0, 'New', 'new', ''],
    [1, 'Carried 1×', 'one', '1×'],
    [2, 'Carried 2×', 'two', '2×'],
    [3, 'Stuck 3×', 'stuck', 'Stuck'],
    [6, 'Stuck 6×', 'stuck', 'Stuck'],
  ])('%i → %s', (n, label, level, short) => {
    expect(carriedLabel(n)).toBe(label);
    expect(carriedLevel(n)).toBe(level);
    expect(carriedShort(n)).toBe(short);
  });
});

it('Stop and Warn need a read-back, Note does not', () => {
  expect(['stop', 'warn', 'note'].map((s) => needsReadBack(s as 'stop'))).toEqual([true, true, false]);
});

it('counts stations by severity and ignores stations with no issue', () => {
  expect(countBySeverity([{ severity: 'stop' }, { severity: null }, { severity: 'note' }, { severity: 'note' }])).toEqual({
    stop: 1,
    warn: 0,
    note: 2,
  });
});
