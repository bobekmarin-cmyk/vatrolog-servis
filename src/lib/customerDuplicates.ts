import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { presentOib } from "@/lib/customerIdentity";

type Db = Prisma.TransactionClient | typeof import("@/lib/prisma").prisma;

export type OibMatch = {
  id: string;
  name: string;
  shortName: string | null;
  oib: string | null;
  city: string | null;
  category: string | null;
  address: string | null;
};

export class CustomerDuplicateError extends Error {
  status = 409;
  matches: OibMatch[];
  constructor(matches: OibMatch[]) {
    super("Kupac s tim OIB-om već postoji");
    this.name = "CustomerDuplicateError";
    this.matches = matches;
  }
}

export class CustomerWriteConflictError extends Error {
  status = 409;
  matches: OibMatch[];
  constructor(matches: OibMatch[]) {
    super("Popis kupaca s tim OIB-om se promijenio. Odaberite postojećeg ili potvrdite iznimku.");
    this.name = "CustomerWriteConflictError";
    this.matches = matches;
  }
}

export async function findCustomersByPresentOib(
  db: Db,
  companyId: string,
  oib: string | null | undefined,
  excludeCustomerId?: string,
): Promise<OibMatch[]> {
  const present = presentOib(oib);
  if (!present) return [];
  return db.customer.findMany({
    where: {
      companyId,
      oib: present,
      deletedAt: null,
      ...(excludeCustomerId ? { NOT: { id: excludeCustomerId } } : {}),
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, shortName: true, oib: true, city: true, category: true, address: true },
  });
}

/** Serijalizira upise za (companyId, valjan OIB) unutar transakcije. */
export async function lockCompanyOib(tx: Prisma.TransactionClient, companyId: string, oib: string) {
  const key = `${companyId}:${oib}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(obj[key])}`)
    .join(",")}}`;
}

export function hashWritePayload(payload: unknown): string {
  return createHash("sha256").update(stableStringify(payload)).digest("hex");
}

export function confirmedMatchIds(value: unknown): string[] {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        return confirmedMatchIds(JSON.parse(trimmed));
      } catch {
        return [];
      }
    }
    return trimmed.split(",").map((item) => item.trim()).filter(Boolean).sort();
  }
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item ?? "").trim()).filter(Boolean).sort();
}

export function isAllowDuplicateOib(value: unknown): boolean {
  if (value === true) return true;
  const raw = String(value ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "on" || raw === "yes";
}

export function sameIdSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const left = [...a].sort();
  const right = [...b].sort();
  return left.every((id, index) => id === right[index]);
}
