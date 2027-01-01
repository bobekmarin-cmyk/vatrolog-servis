import { createHash } from "node:crypto";
import type { DeliveryNote } from "@prisma/client";
import { readPdf } from "@/lib/pdfStorage";

type StoredDelivery = Pick<DeliveryNote,
  "pdfStoragePath" | "originalPdfHash" | "signedAt" | "signedPdfStoragePath" | "signedPdfHash"
>;

export const pdfDigest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

/** The unsigned archive is never a fallback for an unavailable signed edition. */
export async function readDeliveryNotePdf(note: StoredDelivery): Promise<Buffer> {
  const path = note.signedAt ? note.signedPdfStoragePath : note.pdfStoragePath;
  const hash = note.signedAt ? note.signedPdfHash : note.originalPdfHash;
  if (!path || (note.signedAt && !hash)) throw new Error("PDF_MISSING");
  const bytes = await readPdf(path);
  if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-")) || (hash && pdfDigest(bytes) !== hash)) {
    throw new Error("PDF_INTEGRITY");
  }
  return bytes;
}
