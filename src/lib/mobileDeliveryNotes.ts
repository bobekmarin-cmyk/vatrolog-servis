import type { Prisma } from "@prisma/client";
import { customerDisplayName } from "@/lib/customerDisplay";
import { deliveryNoteError } from "@/lib/deliveryNoteIssue";
import { mobileError, mobileSession } from "@/lib/mobileDeliveryAuth";
import { mobileDeliveryRanges, recentDelivery } from "@/lib/mobileDeliveryWindow";

export const unavailable = () => mobileError("Otpremnica više nije dostupna za potpis.", 409);

export function mobileNoteError(error: unknown) {
  if (error instanceof HandoffExpired) return unavailable();
  const result = deliveryNoteError(error);
  return mobileError(result.error, result.status);
}

class HandoffExpired extends Error {}

export async function checkHandoff(
  tx: Prisma.TransactionClient, tokenHash: string, noteId: string, version: string, issuedAt: Date,
) {
  const session = await mobileSession(tokenHash, tx);
  if (!session || session.lockedNoteId !== noteId || session.lockedVersion !== version ||
      !recentDelivery(issuedAt)) throw new HandoffExpired();
}

// Common prefilter before reading any document (including before loading storage).
export function recentNoteWhere(companyId: string, now = new Date()): Prisma.DeliveryNoteWhereInput {
  return {
    companyId, supersededAt: null, pdfStoragePath: { not: null },
    workOrder: { companyId, status: "LOCKED", customer: { companyId, deletedAt: null } },
    OR: mobileDeliveryRanges(now).map((issuedAt) => ({ issuedAt })),
  };
}

export const summarySelect = {
  id: true, number: true, issuedAt: true, signedAt: true, customerId: true, departmentId: true,
  workOrder: {
    select: {
      customerId: true, departmentId: true,
      customer: { select: { name: true, shortName: true } },
    },
  },
} satisfies Prisma.DeliveryNoteSelect;

export function summary(note: Prisma.DeliveryNoteGetPayload<{ select: typeof summarySelect }>) {
  const { workOrder, id, number, issuedAt, signedAt } = note;
  if (note.customerId !== workOrder.customerId || note.departmentId !== workOrder.departmentId) return null;
  return { id, number, issuedAt, signed: !!signedAt, customerName: customerDisplayName(workOrder.customer) };
}
