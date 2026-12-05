import { formatDisplayDate, formatMonthHeader } from '../date';

describe('formatDisplayDate', () => {
  it('formats YYYY-MM-DD date-only strings without timezone shift', () => {
    expect(formatDisplayDate('2026-12-04')).toBe('04 Dec 2026');
    expect(formatDisplayDate('2026-01-09')).toBe('09 Jan 2026');
    expect(formatDisplayDate('2026-07-31')).toBe('31 Jul 2026');
  });

  it('formats UTC ISO timestamps deterministically when utc: true', () => {
    expect(formatDisplayDate('2026-12-04T00:00:00.000Z', { utc: true })).toBe('04 Dec 2026');
  });

  it('formats local Date instances', () => {
    expect(formatDisplayDate(new Date(2026, 11, 4))).toBe('04 Dec 2026');
  });

  it('rejects invalid dates', () => {
    expect(() => formatDisplayDate('2026-02-30')).toThrow(RangeError);
    expect(() => formatDisplayDate('not-a-date')).toThrow(RangeError);
  });
});

describe('formatMonthHeader', () => {
  it('formats monthly group headers as MMM YYYY', () => {
    expect(formatMonthHeader('2026-12-04')).toBe('Dec 2026');
    expect(formatMonthHeader('2026-03-15')).toBe('Mar 2026');
    expect(formatMonthHeader('2026-08-01T00:00:00.000Z', { utc: true })).toBe('Aug 2026');
  });
});
