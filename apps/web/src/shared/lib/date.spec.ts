import { getLocalMinTradeDate, getLocalTodayIsoDate, isValidCalendarDate } from './date';

describe('shared/lib/date (Task 10.1)', () => {
  it('formats local calendar dates and rejects impossible dates', () => {
    const sample = new Date(2026, 2, 15, 23, 55, 0);
    expect(getLocalTodayIsoDate(sample)).toBe('2026-03-15');
    expect(getLocalMinTradeDate(5, new Date(2024, 1, 29))).toBe('2019-02-28');
    expect(isValidCalendarDate('2026-02-28')).toBe(true);
    expect(isValidCalendarDate('2026-02-31')).toBe(false);
    expect(isValidCalendarDate('2026-13-01')).toBe(false);
  });
});
