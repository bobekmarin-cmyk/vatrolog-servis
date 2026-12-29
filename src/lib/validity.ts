import { APP_TIME_ZONE, formatDateDdMmYyyy } from "./dateFormat";

type Ymd = { year: number; month: number; day: number };

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function partsInZone(
  d: Date,
  timeZone: string,
): Ymd & { hour: number; minute: number; second: number } {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = fmt.formatToParts(d);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

function utcYmd(d: Date): Ymd {
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

function zagrebYmd(d: Date): Ymd {
  const p = partsInZone(d, APP_TIME_ZONE);
  return { year: p.year, month: p.month, day: p.day };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Offset zone u ms: lokalni zidni sat minus UTC instant. */
function zoneOffsetMs(instant: Date, timeZone: string): number {
  const p = partsInZone(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - (instant.getTime() - instant.getMilliseconds());
}

/** Pretvara zagrebački zidni sat u UTC instant, neovisno o TZ procesa. */
function zagrebLocalToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number,
): Date {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  let instant = utcGuess - zoneOffsetMs(new Date(utcGuess), APP_TIME_ZONE);
  instant = utcGuess - zoneOffsetMs(new Date(instant), APP_TIME_ZONE);
  return new Date(instant);
}

/** Zadnji trenutak zadanog mjeseca u Europe/Zagreb. `month` je 1–12. */
export function zagrebMonthEnd(year: number, month: number): Date {
  return zagrebLocalToUtc(year, month, daysInMonth(year, month), 23, 59, 59, 999);
}

export function zagrebYear(d: Date): number {
  return zagrebYmd(d).year;
}

/**
 * Kalendarski dan roka.
 * Novi zapisi su kraj mjeseca u Zagrebu. Stariji UTC zapis `YYYY-MM-DDT23:59:59.999Z`
 * u Zagrebu pada na 1. sljedećeg mjeseca; tada vrijedi UTC dan.
 */
export function validityYmd(d: Date): Ymd {
  const zagreb = zagrebYmd(d);
  const utc = utcYmd(d);
  if (zagreb.year !== utc.year || zagreb.month !== utc.month || zagreb.day !== utc.day) {
    return utc;
  }
  return zagreb;
}

export function validityYear(d: Date): number {
  return validityYmd(d).year;
}

/**
 * Periodični rok: zadnji dan istog mjeseca datuma naloga, sljedeće godine,
 * računato u Europe/Zagreb.
 * Primjer: 28.07.2026. → 31.07.2027. 23:59:59.999 Europe/Zagreb.
 */
export function calcValidUntil(serviceDate: Date): Date {
  const { year, month } = zagrebYmd(serviceDate);
  return zagrebMonthEnd(year + 1, month);
}

/** Zadnji dan istog mjeseca kao referenceDate, ali u danoj godini. */
export function sameMonthEndAs(referenceDate: Date, year: number): Date {
  const { month } = validityYmd(referenceDate);
  return zagrebMonthEnd(year, month);
}

function isLegacyUtcMonthEnd(d: Date): boolean {
  return (
    d.getUTCHours() === 23 &&
    d.getUTCMinutes() === 59 &&
    d.getUTCSeconds() === 59 &&
    d.getUTCMilliseconds() === 999 &&
    d.getUTCDate() === daysInMonth(d.getUTCFullYear(), d.getUTCMonth() + 1)
  );
}

/** Stari UTC kraj mjeseca pomakni na zagrebački kraj istog kalendarskog dana. */
export function normalizeValidUntil(d: Date): Date {
  if (!isLegacyUtcMonthEnd(d)) return d;
  return zagrebMonthEnd(d.getUTCFullYear(), d.getUTCMonth() + 1);
}

export function isStillValid(validUntil: Date, now = new Date()): boolean {
  return now.getTime() <= normalizeValidUntil(validUntil).getTime();
}

/** "07/2027" */
export function formatValidityMonthYear(d: Date | null): string {
  if (!d) return "-";
  const { month, year } = validityYmd(d);
  return `${pad(month)}/${year}`;
}

/** "31.07.2027." */
export function formatValidUntilHR(d: Date | null): string {
  if (!d) return "-";
  const { day, month, year } = validityYmd(d);
  return `${pad(day)}.${pad(month)}.${year}.`;
}

export function fmtDateHR(d: Date | null): string {
  return formatDateDdMmYyyy(d);
}
