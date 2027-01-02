import { createHash } from "node:crypto";
import { isValidCroatianOib } from "@/lib/oib";

export function emptyToNull(value: string | null | undefined): string | null {
  const trimmed = String(value ?? "").replace(/\s+/g, " ").trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function sha256Hex(input: Buffer | string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function fingerprintKey(parts: Array<string | null | undefined>): string {
  return sha256Hex(parts.map((part) => normalizeSearchText(part ?? "")).join("|"));
}

/** Keep OIB as 11-digit text. Invalid values are dropped, never invented. */
export function normalizeRegisterOib(value: unknown): { oib: string | null; invalid: boolean } {
  if (value == null) return { oib: null, invalid: false };
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return { oib: null, invalid: true };
    const digits = String(Math.trunc(value)).padStart(11, "0");
    if (!isValidCroatianOib(digits)) return { oib: null, invalid: true };
    return { oib: digits, invalid: false };
  }

  const raw = String(value).trim();
  if (!raw) return { oib: null, invalid: false };
  const digits = raw.replace(/\D/g, "");
  if (!digits) return { oib: null, invalid: true };
  const padded = digits.length < 11 ? digits.padStart(11, "0") : digits;
  if (padded.length !== 11 || !isValidCroatianOib(padded)) {
    return { oib: null, invalid: true };
  }
  return { oib: padded, invalid: false };
}

export function parseIsoDate(value: string | null | undefined): Date | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
