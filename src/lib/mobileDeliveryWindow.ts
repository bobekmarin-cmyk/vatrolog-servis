import { todayStart, zagrebTodayKey } from "./servicerStatus";

const holidays = new Set([
  "01-01", "01-06", "05-01", "05-30", "06-22", "08-05", "08-15",
  "11-01", "11-18", "12-25", "12-26",
]);

// Gregorian computus. UTC here describes a calendar date, not the instant in Zagreb.
function easterSunday(year: number): number {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - Math.floor(b / 4) - g + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

export function croatianWorkingDay(date: Date): boolean {
  const key = zagrebTodayKey(date);
  const calendar = new Date(`${key}T00:00:00Z`);
  if ([0, 6].includes(calendar.getUTCDay()) || holidays.has(key.slice(5))) return false;
  const sinceEaster = (calendar.getTime() - easterSunday(calendar.getUTCFullYear())) / 86_400_000;
  return sinceEaster !== 1 && sinceEaster !== 60; // Uskrsni ponedjeljak, Tijelovo
}

const previousDay = (start: Date) => todayStart(new Date(start.getTime() - 1));

/** Today + two preceding calendar dates + the last working date, never a holiday gap. */
export function mobileDeliveryRanges(now = new Date()) {
  const yesterday = previousDay(todayStart(now));
  const from = previousDay(yesterday);
  const ranges = [{ gte: from, lt: new Date(now.getTime() + 1) }];
  if (!croatianWorkingDay(yesterday) && !croatianWorkingDay(from)) {
    let until = from;
    let candidate = previousDay(until);
    while (!croatianWorkingDay(candidate)) {
      until = candidate;
      candidate = previousDay(until);
    }
    ranges.push({ gte: candidate, lt: until });
  }
  return ranges;
}

export function recentDelivery(issuedAt: Date, now = new Date()) {
  return mobileDeliveryRanges(now).some(({ gte, lt }) => issuedAt >= gte && issuedAt < lt);
}
