import type { DeliveryNote, Prisma, WorkOrder } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hashDocumentContent } from "@/lib/documentContentHash";
import { buildCurrentDeliveryNoteSnapshot } from "@/lib/deliveryNotePdf";
import { buildRegisterPdfData } from "@/lib/pdf/workOrderDocumentBuilders";

type Db = Prisma.TransactionClient;
type MailOptions = { allowEmailCorrection?: boolean };

export async function lockedOrder(db: Db, companyId: string, workOrderId: string) {
  const order = await db.workOrder.findFirst({
    where: { id: workOrderId, companyId },
    include: {
      company: { select: { serviceCode: true, deliveryNoteNumberPrefix: true } },
      customer: { select: { companyId: true, deletedAt: true, name: true, shortName: true } },
      department: { select: { companyId: true, customerId: true, name: true } },
    },
  });
  if (!order || order.customer.companyId !== companyId || order.customer.deletedAt ||
      (order.departmentId && (order.department?.companyId !== companyId ||
        order.department.customerId !== order.customerId))) throw new Error("ORDER_NOT_FOUND");
  if (order.status !== "LOCKED") throw new Error("NOT_LOCKED");
  return order;
}

export function sameRecipient(
  note: Pick<DeliveryNote, "companyId" | "customerId" | "departmentId">,
  order: Pick<WorkOrder, "companyId" | "customerId" | "departmentId">,
) {
  return note.companyId === order.companyId && note.customerId === order.customerId &&
    note.departmentId === order.departmentId;
}

export function deliveryChanged(note: DeliveryNote, order: WorkOrder, currentHash: string) {
  // No register ID, lock epoch or serialized equipment belongs in this comparison.
  // Historical notes without a snapshot retain their one-time admin replacement.
  return (note.customerId !== null && !sameRecipient(note, order)) ||
    !note.contentHash || note.contentHash !== currentHash;
}

function withoutRecipientEmail(value: unknown) {
  if (!value || typeof value !== "object") return value;
  const copy = { ...value } as Record<string, unknown>;
  for (const key of ["customer", "department"]) {
    const party = copy[key];
    if (party && typeof party === "object") copy[key] = { ...party, email: null };
  }
  return copy;
}

function matchesSnapshot(stored: unknown, hash: string | null, current: unknown, opts?: MailOptions) {
  if (!hash || !stored || hashDocumentContent(stored) !== hash) return false;
  if (hashDocumentContent(current) === hash) return true;
  return opts?.allowEmailCorrection &&
    hashDocumentContent(withoutRecipientEmail(stored)) === hashDocumentContent(withoutRecipientEmail(current));
}

export async function currentDelivery(db: Db, companyId: string, noteId: string, opts?: MailOptions) {
  const note = await db.deliveryNote.findFirst({
    where: { id: noteId, companyId, supersededAt: null, pdfStoragePath: { not: null } },
  });
  if (!note) throw new Error("NOTE_NOT_FOUND");
  const order = await lockedOrder(db, companyId, note.workOrderId);
  if (!sameRecipient(note, order)) throw new Error("STALE_NOTE");
  const snapshot = await buildCurrentDeliveryNoteSnapshot(db, companyId, order.id);
  if (!matchesSnapshot(note.contentSnapshot, note.contentHash, snapshot, opts)) throw new Error("STALE_NOTE");
  return { note, order };
}

export async function assertCurrentDeliveryNote(companyId: string, noteId: string, opts?: MailOptions) {
  return (await currentDelivery(prisma, companyId, noteId, opts)).note;
}

/** Never substitute the previous ready edition while the latest one is incomplete. */
export async function matchingRegister(db: Db, order: WorkOrder, opts?: MailOptions) {
  const issue = await db.workOrderRegisterIssue.findFirst({
    where: { companyId: order.companyId, workOrderId: order.id },
    orderBy: { version: "desc" },
  });
  if (!issue?.pdfStoragePath) return null;
  const built = await buildRegisterPdfData(order.id, { version: issue.version, snapshotOnly: true }, db);
  if (!built || built.companyId !== order.companyId) return null;
  const snapshot = built.snapshot;
  if (snapshot.customer.id !== order.customerId || (snapshot.department?.id ?? null) !== order.departmentId) {
    return null;
  }
  // Pre-migration registers did not include the printed order header. Trust
  // that format only under the original uninterrupted lock.
  let comparable: unknown = snapshot;
  if (issue.snapshot && typeof issue.snapshot === "object" && !("order" in issue.snapshot)) {
    if (order.lastUnlockedAt && order.lastUnlockedAt > issue.issuedAt) return null;
    comparable = { ...snapshot, order: undefined };
  }
  if (issue.snapshot && typeof issue.snapshot === "object" && !("party" in issue.snapshot) &&
      comparable && typeof comparable === "object" && "party" in comparable) {
    const { party: _party, ...rest } = comparable as { party?: unknown };
    comparable = rest;
  }
  return matchesSnapshot(issue.snapshot, issue.contentHash, comparable, opts) ? issue : null;
}

export async function assertCurrentRegister(
  companyId: string,
  workOrderId: string,
  registerIssueId: string,
  opts?: MailOptions,
) {
  const order = await lockedOrder(prisma, companyId, workOrderId);
  const issue = await matchingRegister(prisma, order, opts);
  if (!issue || issue.id !== registerIssueId) throw new Error("STALE_REGISTER");
  return issue;
}
