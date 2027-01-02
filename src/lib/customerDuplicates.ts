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

export function hashWritePayload(payload: unknown): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export function confirmedMatchIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item ?? "").trim()).filter(Boolean).sort();
}

export function sameIdSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const left = [...a].sort();
  const right = [...b].sort();
  return left.every((id, index) => id === right[index]);
}
