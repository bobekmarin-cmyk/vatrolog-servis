import { createHash } from "node:crypto";

/** Stabilan JSON za hash: ključevi objekata sortirani, nizovi ostaju u zadanom redu. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      out[key] = sortValue(obj[key]);
    }
    return out;
  }
  return value;
}

export function hashDocumentContent(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

export function issuedDocumentsAccessible(status: string): boolean {
  return status === "LOCKED";
}
