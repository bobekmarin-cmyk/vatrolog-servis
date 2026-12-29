import { APP_TIME_ZONE } from "@/lib/dateFormat";

type ZagrebParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function zagrebParts(d: Date): ZagrebParts {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TIME_ZONE,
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
  // Neki runtimeovi (osobito Windows) uz hourCycle h23 u ponoć vrate 24.
  const hourRaw = get("hour");
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: hourRaw === 24 ? 0 : hourRaw,
    minute: get("minute"),
    second: get("second"),
  };
}

function zoneOffsetMs(instant: Date): number {
  const p = zagrebParts(instant);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - (instant.getTime() - instant.getMilliseconds());
}

/** Kalendarski dan u Europe/Zagreb, `YYYY-MM-DD`. */
export function zagrebTodayKey(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE }).format(now);
}

/** Sat jutarnje odjave u Europe/Zagreb. */
export const MORNING_LOGOUT_HOUR = 5;

function zagrebWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute = 0,
  second = 0,
): Date {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second, 0);
  let instant = utcGuess - zoneOffsetMs(new Date(utcGuess));
  instant = utcGuess - zoneOffsetMs(new Date(instant));
  return new Date(instant);
}

function addZagrebCalendarDays(
  year: number,
  month: number,
  day: number,
  deltaDays: number,
): { year: number; month: number; day: number } {
  const utc = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return { year: utc.getUTCFullYear(), month: utc.getUTCMonth() + 1, day: utc.getUTCDate() };
}

/** Početak današnjeg dana u Europe/Zagreb, neovisno o TZ procesa. */
export function todayStart(now = new Date()): Date {
  const key = zagrebTodayKey(now);
  const [year, month, day] = key.split("-").map(Number);
  return zagrebWallTimeToUtc(year, month, day, 0);
}

/**
 * Zadnja granica 5:00 Europe/Zagreb koja je već nastupila.
 * Prije 5:00 to je jučerašnjih 5:00; od 5:00 nadalje današnjih 5:00.
 */
export function lastMorningLogoutAt(now = new Date()): Date {
  const p = zagrebParts(now);
  if (p.hour < MORNING_LOGOUT_HOUR) {
    const prev = addZagrebCalendarDays(p.year, p.month, p.day, -1);
    return zagrebWallTimeToUtc(prev.year, prev.month, prev.day, MORNING_LOGOUT_HOUR);
  }
  return zagrebWallTimeToUtc(p.year, p.month, p.day, MORNING_LOGOUT_HOUR);
}

/** Sljedeća granica 5:00 Europe/Zagreb. Ako je sada točno 5:00, sljedeća je sutra. */
export function nextMorningLogoutAt(now = new Date()): Date {
  const p = zagrebParts(now);
  const today5 = zagrebWallTimeToUtc(p.year, p.month, p.day, MORNING_LOGOUT_HOUR);
  if (now.getTime() < today5.getTime()) return today5;
  const next = addZagrebCalendarDays(p.year, p.month, p.day, 1);
  return zagrebWallTimeToUtc(next.year, next.month, next.day, MORNING_LOGOUT_HOUR);
}

/** Trajanje tenant kolačića do sljedeće 5:00, najmanje 1 sekunda. */
export function sessionCookieMaxAgeSec(now = new Date()): number {
  const ms = nextMorningLogoutAt(now).getTime() - now.getTime();
  return Math.max(1, Math.ceil(ms / 1000));
}

/**
 * Tenant JWT izdan prije zadnje 5:00 više nije valjan.
 * `iatSec` je JWT `iat` u sekundama.
 */
export function isCompanySessionExpiredAtMorningLogout(
  iatSec: number | null | undefined,
  now = new Date(),
): boolean {
  if (typeof iatSec !== "number" || !Number.isFinite(iatSec)) return true;
  return iatSec * 1000 < lastMorningLogoutAt(now).getTime();
}

export function isActiveToday(activatedAt: Date | null | undefined, now = new Date()): boolean {
  if (!activatedAt) return false;
  return activatedAt >= lastMorningLogoutAt(now);
}
