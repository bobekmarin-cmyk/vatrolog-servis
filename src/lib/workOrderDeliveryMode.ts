import { ReceiptDeliveryMode } from "@prisma/client";

export type ParsedReceiptDeliveryMode =
  | { ok: true; value: ReceiptDeliveryMode | null }
  | { ok: false };

/** Prazan unos je dopušten. Nepoznata vrijednost nije. */
export function parseOptionalReceiptDeliveryMode(raw: string | null | undefined): ParsedReceiptDeliveryMode {
  const value = String(raw ?? "").trim();
  if (!value) return { ok: true, value: null };
  if (value === "CUSTOMER") return { ok: true, value: ReceiptDeliveryMode.CUSTOMER };
  if (value === "SERVISER") return { ok: true, value: ReceiptDeliveryMode.SERVISER };
  return { ok: false };
}
