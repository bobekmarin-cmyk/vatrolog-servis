import { randomUUID } from "node:crypto";
import type { DeliveryNote, Prisma, PrismaClient, WorkOrder } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { zagrebCalendarYear, buildDeliveryNoteFullNumber } from "@/lib/deliveryNoteNumber";
import {
  buildCurrentDeliveryNoteSnapshot,
  buildDeliveryNotePdfData,
  renderDeliveryNotePdfBuffer,
} from "@/lib/deliveryNotePdf";
import { discardUncommittedPdf, readPdf, savePdf } from "@/lib/pdfStorage";
import { pdfDigest, readDeliveryNotePdf } from "@/lib/deliveryNoteFiles";
import { signDeliveryPdf, validateDeliverySignature } from "@/lib/deliverySignaturePdf";
import { DELIVERY_ACCEPTANCE_TEXT, type DeliverySignatureInput } from "@/lib/deliverySignatureContract";
import { currentDelivery, deliveryChanged, lockedOrder, matchingRegister } from "@/lib/deliveryNoteValidity";
import { enqueueDeliveryMail, processDeliveryMail } from "@/lib/documentMail";
import { customerDisplayName } from "@/lib/customerDisplay";
import { formatDateDdMmYyyy } from "@/lib/dateFormat";
import { hashDocumentContent } from "@/lib/documentContentHash";
import { capturePartySnapshot, parsePartySnapshot, snapshotJson, PARTY_SNAPSHOT_VERSION } from "@/lib/partySnapshot";
import { FEATURE_KEYS, isFeatureEnabledForRole } from "@/lib/companyFeatures";

export { assertCurrentDeliveryNote, assertCurrentRegister } from "@/lib/deliveryNoteValidity";

type Db = PrismaClient | Prisma.TransactionClient;

export async function getActiveDeliveryNote(
  db: Db,
  companyId: string,
  workOrderId: string,
) {
  return db.deliveryNote.findFirst({
    where: {
      companyId,
      workOrderId,
      supersededAt: null,
      pdfStoragePath: { not: null },
    },
    orderBy: { issuedAt: "desc" },
  });
}

export async function listIssuedDeliveryNotes(companyId: string, workOrderId: string) {
  return prisma.deliveryNote.findMany({
    where: { companyId, workOrderId, pdfStoragePath: { not: null } },
    orderBy: { issuedAt: "asc" },
    select: {
      id: true,
      number: true,
      issuedAt: true,
      signedAt: true,
      supersededAt: true,
      pdfStoragePath: true,
      contentHash: true,
    },
  });
}

async function nextSequenceInYear(
  tx: Prisma.TransactionClient,
  companyId: string,
  issuedAt: Date,
): Promise<{ seq: number; year: number }> {
  const year = zagrebCalendarYear(issuedAt);
  const rows = await tx.$queryRaw<{ lastSeq: number }[]>`
    INSERT INTO "DeliveryNoteYearCounter" ("companyId", "year", "lastSeq")
    VALUES (${companyId}, ${year}, 1)
    ON CONFLICT ("companyId", "year")
    DO UPDATE SET "lastSeq" = "DeliveryNoteYearCounter"."lastSeq" + 1
    RETURNING "lastSeq"
  `;
  const seq = rows[0]?.lastSeq;
  if (typeof seq !== "number" || Number.isNaN(seq)) {
    throw new Error("DELIVERY_NOTE_SEQ_FAILED");
  }
  return { seq, year };
}

export type IssueDeliveryNoteResult = {
  deliveryNoteId: string;
  number: string;
  pdfStoragePath: string;
  signedAt: Date | null;
};

export async function deliveryNoteReissueWouldChangeContent(options: {
  workOrderId: string;
  companyId: string;
}): Promise<boolean> {
  const active = await getActiveDeliveryNote(prisma, options.companyId, options.workOrderId);
  if (!active) return false;
  const order = await lockedOrder(prisma, options.companyId, options.workOrderId);
  const snapshot = await buildCurrentDeliveryNoteSnapshot(prisma, options.companyId, options.workOrderId);
  return deliveryChanged(active, order, hashDocumentContent(snapshot));
}

type IssueOptions = {
  workOrderId: string;
  companyId: string;
  accountUserId: string | null;
  issueKind: "first" | "reissue";
  signature?: DeliverySignatureInput;
  db?: PrismaClient;
};

type Tx = Prisma.TransactionClient;
type Store = (buffer: Buffer) => Promise<string>;
type Signature = Awaited<ReturnType<typeof validateDeliverySignature>>;

/** Serialize all issue/accept paths with each other and with unlocking the order.
 * Roll back the number as well as the outbox if rendering, storage or validation fails. */
async function mutate<T>(
  db: PrismaClient, companyId: string, workOrderId: string,
  action: (tx: Tx, store: Store) => Promise<T>,
) {
  const uploaded: string[] = [];
  let readyToCommit = false;
  try {
    return await db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string; departmentId: string | null }[]>`
        SELECT w.id, w."departmentId" FROM "WorkOrder" w
        JOIN "Customer" c ON c.id = w."customerId" AND c."companyId" = w."companyId"
        JOIN "Company" t ON t.id = w."companyId"
        WHERE w.id = ${workOrderId} AND w."companyId" = ${companyId}
        FOR UPDATE OF w FOR SHARE OF c, t`;
      if (!rows.length) throw new Error("ORDER_NOT_FOUND");
      if (rows[0].departmentId) {
        await tx.$queryRaw`SELECT id FROM "CustomerDepartment"
          WHERE id = ${rows[0].departmentId} AND "companyId" = ${companyId} FOR SHARE`;
      }
      const result = await action(tx, async (buffer) => {
        const path = await savePdf(companyId, "delivery-note", workOrderId, buffer, {
          fileBase: randomUUID(), immutable: true,
        });
        uploaded.push(path);
        return path;
      });
      readyToCommit = true;
      return result;
    }, { timeout: 60_000, maxWait: 10_000 });
  } catch (error) {
    // A lost COMMIT response is ambiguous: never delete a potentially committed archive.
    if (!readyToCommit) await Promise.allSettled(uploaded.map(discardUncommittedPdf));
    throw error;
  }
}

function version(order: WorkOrder, details: Record<string, unknown>) {
  return hashDocumentContent({
    companyId: order.companyId, orderId: order.id, customerId: order.customerId,
    departmentId: order.departmentId, lockedAt: order.lockedAt?.toISOString(),
    lastUnlockedAt: order.lastUnlockedAt?.toISOString(), acceptance: DELIVERY_ACCEPTANCE_TEXT,
    ...details,
  });
}

async function workshopActor(db: Tx, companyId: string, accountUserId: string | null) {
  const key = FEATURE_KEYS.WORK_ORDERS;
  const actor = accountUserId && await db.accountUser.findFirst({
    where: { id: accountUserId, companyId, active: true },
    select: {
      role: true,
      company: { select: {
        blocked: true, deletedAt: true, activeUntil: true,
        features: { where: { key }, select: { enabledForAdmin: true, enabledForWorkshop: true } },
      } },
    },
  });
  if (!actor || actor.company.blocked || actor.company.deletedAt ||
      (actor.company.activeUntil && actor.company.activeUntil <= new Date()) ||
      !isFeatureEnabledForRole(actor.role, { [key]: actor.company.features[0] }, key)) {
    throw new Error("FORBIDDEN");
  }
  return actor;
}

async function issueContext(db: Tx, options: IssueOptions) {
  const { companyId, workOrderId, accountUserId, issueKind } = options;
  const order = await lockedOrder(db, companyId, workOrderId);
  const actor = await workshopActor(db, companyId, accountUserId);
  if (issueKind === "reissue" && actor.role !== "ADMIN") throw new Error("FORBIDDEN");
  const active = await getActiveDeliveryNote(db, companyId, workOrderId);
  return { active, order };
}

async function draft(
  db: Tx, options: IssueOptions, order: WorkOrder, active: DeliveryNote | null, now: Date,
) {
  if (options.issueKind === "first" && active) throw new Error("ALREADY_ISSUED");
  if (options.issueKind === "reissue" && !active) throw new Error("NOTHING_TO_SUPERSEDE");
  const { data, snapshot } = await buildDeliveryNotePdfData(db, order.companyId, order.id, {
    docId: "PREGLED", deliveryNoteAt: now, generatedAt: now, replacesNumber: active?.number,
  });
  const contentHash = hashDocumentContent(snapshot);
  if (active && !deliveryChanged(active, order, contentHash)) throw new Error("SAME_CONTENT");
  const register = await matchingRegister(db, order);
  const token = version(order, {
    channel: "WORKSHOP", actor: options.accountUserId, kind: options.issueKind,
    replaces: active?.id, contentHash, date: formatDateDdMmYyyy(now), registerId: register?.id,
  });
  return { data, snapshot, contentHash, register, token };
}

export async function previewDeliveryNote(options: IssueOptions) {
  const db = options.db ?? prisma;
  const { active, order } = await issueContext(db, options);
  const { data, token, register } = await draft(db, options, order, active, new Date());
  if (!register) throw new Error("STALE_REGISTER");
  return { buffer: await renderDeliveryNotePdfBuffer(data), version: token };
}

async function accept(
  tx: Tx, store: Store, note: DeliveryNote, original: Buffer, signature: Signature,
  channel: "WORKSHOP" | "MOBILE", actorId: string, registerId: string,
) {
  const signedAt = new Date();
  const signed = await signDeliveryPdf(original, note.number, signedAt, signature);
  const signedPdfStoragePath = await store(signed);
  const { order } = await currentDelivery(tx, note.companyId, note.id);
  const register = await matchingRegister(tx, order);
  if (register?.id !== registerId || !register.pdfStoragePath) throw new Error("STALE_REGISTER");
  const registerBytes = await readPdf(register.pdfStoragePath);
  if (registerBytes.subarray(0, 5).toString() !== "%PDF-") throw new Error("PDF_INTEGRITY");
  const updated = await tx.deliveryNote.update({
    where: { id: note.id, companyId: note.companyId, signedAt: null, supersededAt: null },
    data: {
      signedAt, signedPdfStoragePath, signedPdfHash: pdfDigest(signed), originalPdfHash: pdfDigest(original),
      signedByName: signature.signerName, signatureActorId: actorId, signatureChannel: channel,
      signatureRequestHash: signature.requestHash, acceptanceText: DELIVERY_ACCEPTANCE_TEXT,
      signedRegisterIssueId: register.id,
    },
  });
  await enqueueDeliveryMail(tx, {
    companyId: note.companyId, workOrderId: note.workOrderId, deliveryNoteId: note.id, registerIssueId: register.id,
  });
  return updated;
}

export async function issueDeliveryNoteForWorkOrder(options: IssueOptions): Promise<IssueDeliveryNoteResult> {
  const { companyId, workOrderId, accountUserId } = options;
  if (!accountUserId) throw new Error("FORBIDDEN");
  const signature = options.signature === undefined ? null :
    await validateDeliverySignature(options.signature, accountUserId);
  const { note, replay } = await mutate(options.db ?? prisma, companyId, workOrderId, async (tx, store) => {
    const { order, active } = await issueContext(tx, options);
    if (signature && active?.signatureChannel === "WORKSHOP" &&
        active.signatureRequestHash === signature.requestHash) {
      await currentDelivery(tx, companyId, active.id);
      return { note: active, replay: true };
    }
    const issuedAt = new Date();
    const built = await draft(tx, options, order, active, issuedAt);
    if (signature && signature.version !== built.token) throw new Error("STALE_NOTE");
    if (signature && !built.register) throw new Error("STALE_REGISTER");
    const { seq, year } = await nextSequenceInYear(tx, companyId, issuedAt);
    const { number } = buildDeliveryNoteFullNumber(order.company, issuedAt, seq);
    const original = await renderDeliveryNotePdfBuffer({ ...built.data, docId: number });
    const pdfStoragePath = await store(original);
    if (active) {
      await tx.deliveryNote.update({ where: { id: active.id }, data: { supersededAt: issuedAt } });
    }
    const created = await tx.deliveryNote.create({
      data: {
        companyId, workOrderId, number, year, seq, issuedAt, issuedByAccountUserId: accountUserId,
        customerId: order.customerId, departmentId: order.departmentId, replacesNumber: active?.number,
        contentSnapshot: built.snapshot, contentHash: built.contentHash, registerIssueId: built.register?.id,
        pdfStoragePath, originalPdfHash: pdfDigest(original),
        partySnapshot: snapshotJson(
          parsePartySnapshot(order.partySnapshot) ?? await capturePartySnapshot(tx, workOrderId, issuedAt),
        ),
        partySnapshotVersion: PARTY_SNAPSHOT_VERSION,
      },
    });
    const issued = signature && built.register
      ? await accept(tx, store, created, original, signature, "WORKSHOP", accountUserId, built.register.id)
      : created;
    if (!signature) await currentDelivery(tx, companyId, issued.id);
    await tx.documentLog.create({ data: { companyId, workOrderId, docType: "DELIVERY_NOTE_PDF" } });
    return { note: issued, replay: false };
  });
  if (note.signedAt && !replay) await processDeliveryMail(companyId, note.id);
  return {
    deliveryNoteId: note.id, number: note.number, signedAt: note.signedAt, pdfStoragePath: note.pdfStoragePath!,
  };
}

async function signable(db: Tx, companyId: string, noteId: string) {
  const { note, order } = await currentDelivery(db, companyId, noteId);
  if (note.signedAt) throw new Error("ALREADY_SIGNED");
  const register = await matchingRegister(db, order);
  if (!register) throw new Error("STALE_REGISTER");
  return { note, order, register };
}

/** Same business checks as opening and signing, without downloading PDF bytes for the menu. */
export async function canSignDeliveryNote(companyId: string, noteId: string) {
  try {
    await signable(prisma, companyId, noteId);
    return true;
  } catch (error) {
    if (deliveryNoteError(error).status >= 500) throw error;
    return false;
  }
}

export async function listSignableDeliveryNotes(companyId: string, from: Date, until: Date) {
  const candidates = await prisma.deliveryNote.findMany({
    where: {
      companyId, signedAt: null, supersededAt: null, issuedAt: { gte: from, lt: until },
      pdfStoragePath: { not: null }, contentHash: { not: null }, workOrder: { status: "LOCKED", companyId },
    },
    select: { id: true }, orderBy: { issuedAt: "desc" },
  });
  const result = [];
  for (const { id } of candidates) {
    try {
      const { note, order } = await signable(prisma, companyId, id);
      result.push({
        id, number: note.number, issuedAt: note.issuedAt, workOrderId: order.id, orderNumber: order.orderNumber,
        customerName: customerDisplayName(order.customer), department: order.department?.name ?? null,
      });
    } catch (error) {
      if (deliveryNoteError(error).status >= 500) throw error;
    }
  }
  return result;
}

type WorkshopNote = { companyId: string; workOrderId: string; noteId: string; accountUserId: string };

async function signableOriginal(db: Tx, companyId: string, noteId: string, workshop?: WorkshopNote) {
  const { note, order, register } = await signable(db, companyId, noteId);
  if (workshop && note.workOrderId !== workshop.workOrderId) throw new Error("NOTE_NOT_FOUND");
  const buffer = await readDeliveryNotePdf(note);
  const token = version(order, {
    ...(workshop ? {
      channel: "WORKSHOP", actor: workshop.accountUserId, number: note.number, issuedAt: note.issuedAt.toISOString(),
    } : { channel: "MOBILE" }),
    noteId, contentHash: note.contentHash, original: pdfDigest(buffer), registerId: register.id,
  });
  return { note, buffer, token, registerId: register.id };
}

export async function getSignableDeliveryPdf(companyId: string, noteId: string) {
  const { note, buffer, token } = await signableOriginal(prisma, companyId, noteId);
  return { buffer, version: token, number: note.number, issuedAt: note.issuedAt };
}

export async function getWorkshopDeliveryPdf(options: WorkshopNote) {
  const { companyId, workOrderId, noteId } = options;
  const active = await getActiveDeliveryNote(prisma, companyId, workOrderId);
  if (active?.id !== noteId) throw new Error("NOTE_NOT_FOUND");
  const { buffer, token } = await signableOriginal(prisma, companyId, noteId, options);
  return { buffer, version: token };
}

type MobileNote = {
  companyId: string;
  noteId: string;
  accountId: string;
  authorize: (tx: Tx, issuedAt: Date) => Promise<void>;
};

export function acceptMobileDeliverySignature(options: MobileNote & { signature: DeliverySignatureInput }) {
  return acceptExistingDeliverySignature({ ...options, channel: "MOBILE" });
}

export function acceptWorkshopDeliverySignature(options: WorkshopNote & { signature: DeliverySignatureInput }) {
  return acceptExistingDeliverySignature({ ...options, channel: "WORKSHOP" });
}

async function acceptExistingDeliverySignature(options: { signature: DeliverySignatureInput } & (
  (MobileNote & { channel: "MOBILE" }) | (WorkshopNote & { channel: "WORKSHOP" })
)) {
  const { companyId, noteId, channel } = options;
  const workshop = options.channel === "WORKSHOP" ? options : undefined;
  const accountId = options.channel === "WORKSHOP" ? options.accountUserId : options.accountId;
  const signature = await validateDeliverySignature(options.signature, accountId);
  const candidate = await prisma.deliveryNote.findFirst({
    where: { companyId, id: noteId, workOrderId: workshop?.workOrderId }, select: { workOrderId: true },
  });
  if (!candidate) throw new Error("NOTE_NOT_FOUND");
  const { note, replay } = await mutate(prisma, companyId, candidate.workOrderId, async (tx, store) => {
    const active = await getActiveDeliveryNote(tx, companyId, candidate.workOrderId);
    if (!active || active.id !== noteId) throw new Error("STALE_NOTE");
    let result = active;
    if (active.signedAt) {
      if (active.signatureChannel !== channel || active.signatureRequestHash !== signature.requestHash) {
        throw new Error("ALREADY_SIGNED");
      }
      await currentDelivery(tx, companyId, noteId);
    } else {
      const original = await signableOriginal(tx, companyId, noteId, workshop);
      if (original.token !== signature.version) throw new Error("STALE_NOTE");
      result = await accept(tx, store, active, original.buffer, signature, channel, accountId, original.registerId);
    }
    // Recheck access just before commit, including after waiting for a competing request.
    if (options.channel === "MOBILE") await options.authorize(tx, active.issuedAt);
    else await workshopActor(tx, companyId, accountId);
    return { note: result, replay: !!active.signedAt };
  });
  if (!replay) await processDeliveryMail(companyId, note.id);
  return { deliveryNoteId: note.id, number: note.number, signedAt: note.signedAt! };
}

export function deliveryNoteError(error: unknown) {
  const code = error instanceof Error ? error.message : "";
  const messages: Record<string, [number, string]> = {
    INVALID_SIGNATURE: [400, "Provjerite potpis, ime i potvrdu preuzimanja."],
    PDF_SIGNATURE_POSITION: [422, "Na ovoj otpremnici nije pronađeno sigurno mjesto za potpis kupca. Izvorni PDF nije izmijenjen."],
    FORBIDDEN: [403, "Nemate ovlasti za izdavanje otpremnice."],
    ORDER_NOT_FOUND: [404, "Nalog nije pronađen."],
    NOTE_NOT_FOUND: [404, "Otpremnica nije pronađena."],
    NOT_LOCKED: [409, "Nalog mora biti zaključan prije izdavanja otpremnice."],
    WORK_ORDER_NOT_LOCKED: [409, "Nalog više nije zaključan."],
    ALREADY_ISSUED: [409, "Otpremnica je već izdana."],
    NOTHING_TO_SUPERSEDE: [409, "Nema aktivne otpremnice za zamjenu."],
    SAME_CONTENT: [409, "Otpremnica za trenutne podatke je već izdana."],
    ALREADY_SIGNED: [409, "Otpremnica je već potpisana."],
    STALE_NOTE: [409, "Podaci su se promijenili. Ponovno otvorite otpremnicu."],
    STALE_REGISTER: [409, "Upisnik ne odgovara nalogu ili još nije spreman. Provjerite dokumente."],
  };
  const [status, message] = messages[code] ?? [500, "Obrada otpremnice nije uspjela. Provjerite dokumente i pokušajte ponovno."];
  return { status, error: message };
}
