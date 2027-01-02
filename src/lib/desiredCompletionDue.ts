/**
 * Uobičajeni rok željenog završetka servisa.
 *
 * Računa se od datuma primitka: dan primitka se ne broji, vikendi i hrvatski
 * zakonski neradni blagdani (uključujući pomične) se preskaču. Kalendarski dan
 * je lokalni datum, bez pomaka UTC/DST.
 */

import { croatianWorkingDay } from "@/lib/mobileDeliveryWindow";

export const DEFAULT_DESIRED_COMPLETION_WORKING_DAYS = 2;
export const MIN_DESIRED_COMPLETION_WORKING_DAYS = 1;
export const MAX_DESIRED_COMPLETION_WORKING_DAYS = 30;

function pad(n: number) {
  return String(n).padStart(2, "0");
}

export function calendarDayKeyFromYmd(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Lokalni kalendarski dan iz Date koji je već konstruiran kao lokalni datum (podne). */
export function localCalendarDayKey(d: Date): string {
  return calendarDayKeyFromYmd(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export function parseCalendarDayKey(value: string | null | undefined): string | null {
  const v = String(value ?? "").trim();
  if (!v) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  const dot = /^(\d{2})\.(\d{2})\.(\d{4})\.?$/.exec(v);
  if (!iso && !dot) return null;
  const year = Number(iso ? iso[1] : dot![3]);
  const month = Number(iso ? iso[2] : dot![2]);
  const day = Number(iso ? iso[3] : dot![1]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) {
    return null;
  }
  return calendarDayKeyFromYmd(year, month, day);
}

export function addCalendarDaysToKey(dayKey: string, deltaDays: number): string {
  const [year, month, day] = dayKey.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return calendarDayKeyFromYmd(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
}

export function formatDayKeyDot(dayKey: string): string {
  const [year, month, day] = dayKey.split("-");
  return `${day}.${month}.${year}.`;
}

/** Lokalno podne za kalendarski dan — isto kao datum primitka na nalogu. */
export function localNoonFromDayKey(dayKey: string): Date {
  const [year, month, day] = dayKey.split("-").map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

/**
 * Postojeći hrvatski kalendar (fiksni i pomični blagdani).
 * UTC podne drži isti kalendarski dan u Europe/Zagreb, neovisno o TZ procesa.
 */
export function isCroatianWorkingDayKey(dayKey: string): boolean {
  return croatianWorkingDay(new Date(`${dayKey}T12:00:00Z`));
}

/**
 * Datum nakon `workingDays` radnih dana. Dan primitka se ne broji.
 */
export function addCroatianWorkingDays(receivedDayKey: string, workingDays: number): string {
  const days = Math.trunc(workingDays);
  if (!Number.isFinite(days) || days < 1) {
    throw new Error("Broj radnih dana mora biti pozitivan cijeli broj.");
  }
  let key = receivedDayKey;
  let left = days;
  while (left > 0) {
    key = addCalendarDaysToKey(key, 1);
    if (isCroatianWorkingDayKey(key)) left -= 1;
  }
  return key;
}

export function formatWorkingDaysOffsetLabel(days: number): string {
  const n = Math.trunc(days);
  const mod10 = Math.abs(n) % 10;
  const mod100 = Math.abs(n) % 100;
  if (mod10 === 1 && mod100 !== 11) return `+${n} radni dan`;
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) return `+${n} radna dana`;
  return `+${n} radnih dana`;
}

export function normalizeDesiredCompletionWorkingDays(value: number | null | undefined): number {
  if (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_DESIRED_COMPLETION_WORKING_DAYS &&
    value <= MAX_DESIRED_COMPLETION_WORKING_DAYS
  ) {
    return value;
  }
  return DEFAULT_DESIRED_COMPLETION_WORKING_DAYS;
}

export function parseDesiredCompletionWorkingDays(
  raw: unknown,
): { ok: true; value: number } | { ok: false; error: string } {
  const text = String(raw ?? "").trim();
  if (!text) {
    return { ok: false, error: "Unesite uobičajeni rok u radnim danima." };
  }
  if (!/^\d+$/.test(text)) {
    return { ok: false, error: "Uobičajeni rok mora biti cijeli broj radnih dana." };
  }
  const value = Number(text);
  if (
    !Number.isInteger(value) ||
    value < MIN_DESIRED_COMPLETION_WORKING_DAYS ||
    value > MAX_DESIRED_COMPLETION_WORKING_DAYS
  ) {
    return {
      ok: false,
      error: `Uobičajeni rok mora biti između ${MIN_DESIRED_COMPLETION_WORKING_DAYS} i ${MAX_DESIRED_COMPLETION_WORKING_DAYS} radnih dana.`,
    };
  }
  return { ok: true, value };
}

export function suggestedDueDayKey(receivedDayKey: string, workingDays: number): string {
  return addCroatianWorkingDays(receivedDayKey, normalizeDesiredCompletionWorkingDays(workingDays));
}

export function suggestedDueDotDate(receivedValue: string, workingDays: number): string {
  const receivedKey = parseCalendarDayKey(receivedValue);
  if (!receivedKey) return "";
  return formatDayKeyDot(suggestedDueDayKey(receivedKey, workingDays));
}

export function suggestedDueAtFromReceived(receivedAt: Date, workingDays: number): Date {
  const receivedKey = localCalendarDayKey(receivedAt);
  return localNoonFromDayKey(suggestedDueDayKey(receivedKey, workingDays));
}

/**
 * Ako je rok poslan i ispravan, ostaje ručni unos.
 * Inače serverski fallback iz postavke tvrtke.
 */
export function resolveDesiredDueAt(
  receivedAt: Date,
  dueAtRaw: string | null | undefined,
  workingDays: number,
  parseDueAt: (value: string | null) => Date | null,
): Date {
  const submitted = parseDueAt(dueAtRaw ? String(dueAtRaw) : null);
  if (submitted) return submitted;
  return suggestedDueAtFromReceived(receivedAt, workingDays);
}
