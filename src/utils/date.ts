/**
 * Local-timezone calendar date helpers so midnight/early-morning sessions in UTC+N
 * timezones use the user's real calendar day instead of UTC's prior date, and
 * impossible calendar dates such as "2026-02-31" are rejected cleanly.
 */

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Returns today's YYYY-MM-DD date in the runtime's local timezone. */
export function getLocalTodayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = pad2(now.getMonth() + 1);
  const day = pad2(now.getDate());
  return `${year}-${month}-${day}`;
}

/** Returns YYYY-MM-DD N calendar years earlier in local time (clamped safely on leap day). */
export function getLocalMinTradeDate(maxPastYears: number, now: Date = new Date()): string {
  const year = now.getFullYear() - maxPastYears;
  const month = now.getMonth();
  const targetDay = now.getDate();
  const d = new Date(year, month, targetDay);
  // Clamp Feb 29 -> Feb 28 in non-leap years rather than rolling to Mar 1
  if (d.getMonth() !== month) {
    return `${year}-${pad2(month + 1)}-${pad2(new Date(year, month + 1, 0).getDate())}`;
  }
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Strict YYYY-MM-DD check rejecting impossible calendar dates like "2026-02-31" or "2026-13-01". */
export function isValidCalendarDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [yStr, mStr, dStr] = iso.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const utc = new Date(Date.UTC(y, m - 1, d));
  return (
    utc.getUTCFullYear() === y &&
    utc.getUTCMonth() === m - 1 &&
    utc.getUTCDate() === d
  );
}
