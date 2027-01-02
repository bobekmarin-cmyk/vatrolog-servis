import { z } from "zod";

const ADDRESS_MAX = 200;
const LIST_MAX = 2000;

export class EmailListError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmailListError";
  }
}

function isValidAddress(value: string): boolean {
  return value.length >= 3 && value.length <= ADDRESS_MAX && z.email().safeParse(value).success;
}

/** Split on comma or semicolon, trim, and drop empty parts. Does not validate. */
export function splitEmailAddresses(...values: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    for (const part of value?.split(/[,;]/) ?? []) {
      const address = part.trim();
      if (!address || seen.has(address.toLowerCase())) continue;
      seen.add(address.toLowerCase());
      result.push(address);
    }
  }
  return result;
}

/**
 * Parse a stored or typed list: split, trim, drop empties, reject invalid
 * addresses, and dedupe case-insensitively while keeping the first spelling.
 */
export function parseEmailList(value: string | null | undefined): string[] {
  const raw = String(value ?? "").trim();
  if (!raw) return [];
  if (raw.length > LIST_MAX) {
    throw new EmailListError("Popis email adresa je predug.");
  }

  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(/[,;]/)) {
    const address = part.trim();
    if (!address) continue;
    if (!isValidAddress(address)) {
      throw new EmailListError(`Neispravna email adresa: ${address}`);
    }
    const key = address.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(address);
  }
  return result;
}

/** Normalize for storage as a comma-separated list, or null when empty. */
export function normalizeEmailList(value: string | null | undefined): string | null {
  const list = parseEmailList(value);
  if (!list.length) return null;
  const stored = list.join(", ");
  if (stored.length > LIST_MAX) {
    throw new EmailListError("Popis email adresa je predug.");
  }
  return stored;
}

/** First valid address in a stored list. Invalid parts are skipped. */
export function firstValidEmail(value: string | null | undefined): string | null {
  for (const part of splitEmailAddresses(value)) {
    if (isValidAddress(part)) return part;
  }
  return null;
}

/**
 * Portal invite must stay a single owner address.
 * An explicit invite email cannot be a comma-separated list.
 * When falling back to the customer field, use the first valid address.
 */
export function portalInviteEmail(explicit: string | null | undefined, customerEmail: string | null | undefined): string {
  const typed = String(explicit ?? "").trim();
  if (typed) {
    if (/[,;]/.test(typed) || !isValidAddress(typed)) {
      throw new EmailListError("Unesite ispravnu e-mail adresu vlasnika.");
    }
    return typed.toLowerCase();
  }
  const fallback = firstValidEmail(customerEmail);
  if (!fallback) {
    throw new EmailListError("Unesite ispravnu e-mail adresu vlasnika.");
  }
  return fallback.toLowerCase();
}

/** Recipients for mail: every address from the given customer/department fields. */
export function mailRecipientList(...values: (string | null | undefined)[]): string[] {
  return splitEmailAddresses(...values);
}

export function formatEmailList(addresses: string[]): string {
  return addresses.join(", ");
}
