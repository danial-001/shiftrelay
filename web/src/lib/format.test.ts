import { describe, expect, it } from 'vitest';
import { clockLabel, hhmm, minutesLabel, minutesOfDay, shortHash } from './format';

describe('plant time', () => {
  const tz = 'Europe/Berlin';
  it('shows 24-hour times in the plant time zone', () => {
    expect(hhmm('2026-12-07T05:02:00Z', tz)).toBe('06:02');
    expect(minutesOfDay(new Date('2026-12-07T05:02:00Z'), tz)).toBe(362);
  });
  it('labels the clock with the day', () => {
    expect(clockLabel(new Date('2026-12-07T13:30:00Z'), tz)).toEqual({ day: 'MON 07 DEC', time: '14:30' });
  });
  it('follows the summer clock change', () => {
    expect(hhmm('2026-07-01T04:00:00Z', tz)).toBe('06:00');
  });
});

describe('minutesLabel', () => {
  it.each([
    [0, '0 min'],
    [18.4, '18 min'],
    [60, '1 h'],
    [192, '3 h 12 min'],
    [-5, '0 min'],
  ])('%d → %s', (min, label) => expect(minutesLabel(min)).toBe(label));
});

it('shortens a seal hash to its ends', () => {
  expect(shortHash('8f3a00000000000000000000c912')).toBe('8f3a…c912');
});
