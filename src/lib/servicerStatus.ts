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
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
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

/** Početak današnjeg dana u Europe/Zagreb, neovisno o TZ procesa. */
export function todayStart(now = new Date()): Date {
  const key = zagrebTodayKey(now);
  const [year, month, day] = key.split("-").map(Number);
  const utcGuess = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  let instant = utcGuess - zoneOffsetMs(new Date(utcGuess));
  instant = utcGuess - zoneOffsetMs(new Date(instant));
  return new Date(instant);
}

export function isActiveToday(activatedAt: Date | null | undefined, now = new Date()): boolean {
  if (!activatedAt) return false;
  return activatedAt >= todayStart(now);
}
