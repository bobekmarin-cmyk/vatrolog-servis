import type { DocumentMailJob, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logWarn } from "@/lib/logger";
import { assertCurrentDeliveryNote, assertCurrentRegister } from "@/lib/deliveryNoteValidity";
import {
  addresses, checkDeliveryOwner, deliverDocument, deliveryDocument, documentLog, DocumentMailError,
  mailOrder, prepareDocumentMail, registerDocument, UNKNOWN_RESULT, type MailLog,
} from "@/lib/workOrderMail";
import {
  asDeliveryOrder, haltJobsAwaitingConfirmation, HISTORICAL_SEND_CONFIRM, loadDeliveryOrder,
  resolveDocumentRecipients,
} from "@/lib/documentDeliveryRule";

type Acceptance = {
  companyId: string;
  workOrderId: string;
  deliveryNoteId: string;
  registerIssueId: string | null;
};

/** Samo DB rad u transakciji potpisa. Ništa izvan transakcije ne vidi nepotpisani dokument. */
export async function enqueueDeliveryMail(tx: Prisma.TransactionClient, input: Acceptance): Promise<void> {
  const { companyId, workOrderId, deliveryNoteId, registerIssueId } = input;
  const note = await tx.deliveryNote.findFirst({
    where: { id: deliveryNoteId, companyId, workOrderId, signedAt: { not: null }, supersededAt: null },
    select: {
      signedAt: true, signedRegisterIssueId: true,
      workOrder: {
        select: {
          companyId: true, customerId: true, departmentId: true, buildingId: true,
          customer: {
            select: {
              companyId: true, email: true, deletedAt: true,
              managerProfile: { select: { deliveryEmails: true } },
            },
          },
          department: { select: { companyId: true, customerId: true, email: true } },
        },
      },
    },
  });
  if (!note?.signedAt || note.workOrder.companyId !== companyId) return;
  const { customerId, departmentId, customer, department } = note.workOrder;
  const resolved = resolveDocumentRecipients({
    id: workOrderId,
    companyId,
    customerId,
    departmentId,
    buildingId: note.workOrder.buildingId,
    customer,
    department,
    managerProfile: customer.managerProfile,
  });
  const recipients = resolved.ok ? resolved.recipients.join(", ") : "";
  const common = {
    companyId, workOrderId, customerId, departmentId, deliveryNoteId, recipients,
    managerCustomerId: customerId,
  };
  await tx.documentMailJob.createMany({
    data: [
      { ...common, documentKind: "delivery-note", documentId: deliveryNoteId },
      { ...common, documentKind: "register",
        documentId: registerIssueId === note.signedRegisterIssueId ? registerIssueId : null },
    ],
    skipDuplicates: true,
  });
}

function jobLog(job: DocumentMailJob): MailLog {
  return {
    companyId: job.companyId, workOrderId: job.workOrderId, customerId: job.customerId,
    documentKind: job.documentKind, documentId: job.documentId, documentMailJobId: job.id,
    toEmail: job.recipients, subject: job.documentKind === "register" ? "Upisnik" : "Otpremnica",
    status: "FAILED",
  };
}

// attempts je ujedno broj preuzimanja posla: radnik s isteklim zakupom ne može poslati
// poruku ni prepisati rezultat novijeg pokušaja. Mrežni pozivi nisu unutar transakcije.
function claimKey(job: DocumentMailJob) {
  return { id: job.id, companyId: job.companyId, attempts: job.attempts, status: job.status };
}

async function finish(job: DocumentMailJob, logs: MailLog[], error: string | null) {
  await prisma.$transaction(async (tx) => {
    const updated = await tx.documentMailJob.updateMany({
      where: claimKey(job),
      data: { status: error ? "FAILED" : "SENT", error, recipients: job.recipients },
    });
    if (updated.count && logs.length) await tx.emailLog.createMany({ data: logs });
  });
}

const STALE = "Dokument ili primatelj više ne odgovara potpisanoj otpremnici. Provjerite izdanja.";

async function prepareJob(job: DocumentMailJob, retry: boolean, log: MailLog) {
  const { companyId, workOrderId, customerId, departmentId, deliveryNoteId, documentId } = job;
  const order = await mailOrder(companyId, workOrderId);
  const kind = job.documentKind;
  if (order.status !== "LOCKED" || order.customerId !== customerId || order.departmentId !== departmentId ||
      (kind !== "delivery-note" && kind !== "register")) {
    throw new DocumentMailError(STALE, 409);
  }
  const delivery = await loadDeliveryOrder(prisma, companyId, workOrderId);
  if (!delivery) throw new DocumentMailError(STALE, 409);
  const resolved = resolveDocumentRecipients(asDeliveryOrder(delivery));
  if (!resolved.ok) throw new DocumentMailError(resolved.error, resolved.status);
  const current = resolved.recipients;
  await haltJobsAwaitingConfirmation(prisma, {
    companyId, workOrderId, currentManagerId: order.customerId, currentRecipients: current,
  });
  const fresh = await prisma.documentMailJob.findFirst({ where: { id: job.id, companyId } });
  if (fresh?.awaitingConfirmation && !job.confirmedAt) {
    throw new DocumentMailError(HISTORICAL_SEND_CONFIRM, 409);
  }
  if (!retry && current.join(", ").toLowerCase() !== job.recipients.toLowerCase()) {
    throw new DocumentMailError("Adresa primatelja je promijenjena. Provjerite je prije ponavljanja.", 409);
  }
  job.recipients = current.join(", ");
  const accepted = await prisma.emailLog.findMany({
    where: { companyId, workOrderId, documentMailJobId: job.id, status: "SENT" },
    select: { toEmail: true },
  });
  const skip = new Set(addresses(...accepted.map((row) => row.toEmail)).map((email) => email.toLowerCase()));
  const to = current.filter((address) => !skip.has(address.toLowerCase()));
  Object.assign(log, documentLog(order, kind, documentId, to));

  const opts = { allowEmailCorrection: true };
  const stale = (): never => { throw new DocumentMailError(STALE, 409); };
  const note = await assertCurrentDeliveryNote(companyId, deliveryNoteId, opts).catch(stale);
  checkDeliveryOwner(order, note);
  if (!note.signedAt || note.supersededAt || note.id !== deliveryNoteId ||
      !documentId || documentId !== (kind === "register" ? note.signedRegisterIssueId : note.id)) {
    throw new DocumentMailError(STALE, 409);
  }
  const doc = kind === "delivery-note"
    ? deliveryDocument(note)
    : registerDocument(order, await assertCurrentRegister(companyId, workOrderId, documentId, opts).catch(stale));
  if (doc.id !== documentId) throw new DocumentMailError(STALE, 409);
  if (current.length && !to.length) return null; // svi preostali primatelji već prihvaćeni
  return prepareDocumentMail(order, kind, doc, to, log);
}

async function runJob(candidate: DocumentMailJob) {
  const claimed = await prisma.documentMailJob.updateMany({
    where: claimKey(candidate),
    data: { status: "PREPARING", attempts: { increment: 1 }, error: null },
  });
  if (!claimed.count) return "Slanje je već pokrenuto.";
  const job = { ...candidate, status: "PREPARING", attempts: candidate.attempts + 1 };
  const log = jobLog(job);
  let result: { logs: MailLog[]; error: string | null } = { logs: [], error: null };
  try {
    const message = await prepareJob(job, candidate.status === "FAILED", log);
    if (message) {
      // Ponovno provjeri vezu neposredno prije predaje poruke, nakon čitanja PDF-a.
      const sending = await prisma.documentMailJob.updateMany({
        where: {
          ...claimKey(job),
          workOrder: {
            id: job.workOrderId, companyId: job.companyId, status: "LOCKED",
            customerId: job.customerId, departmentId: job.departmentId,
            deliveryNotes: { some: {
              id: job.deliveryNoteId, companyId: job.companyId, signedAt: { not: null }, supersededAt: null,
              ...(job.documentKind === "register" ? { signedRegisterIssueId: job.documentId } : {}),
            } },
          },
        },
        data: { status: "SENDING", recipients: job.recipients },
      });
      if (!sending.count) throw new DocumentMailError(STALE, 409);
      job.status = "SENDING";
      result = await deliverDocument(message, log);
    }
  } catch (err) {
    const error = err instanceof DocumentMailError ? err.message :
      job.status === "SENDING" ? UNKNOWN_RESULT : "Priprema dokumenta za slanje nije uspjela.";
    result = { logs: [{ ...log, error }], error };
  }
  // Ako upis rezultata padne, SENDING ostaje neizvjestan. Ne vraćati u PENDING.
  await finish(job, result.logs, result.error);
  return result.error;
}

async function processSafely(job: DocumentMailJob) {
  try {
    if (job.status === "SENDING") {
      await finish(job, [{ ...jobLog(job), error: UNKNOWN_RESULT }], UNKNOWN_RESULT);
    } else {
      await runJob(job);
    }
  } catch {
    logWarn("document_mail_job_interrupted", { jobId: job.id });
  }
}

/** Best effort nakon commita. Prekid izvršavanja ne poništava potpis ni drugi posao. */
export async function processDeliveryMail(companyId: string, deliveryNoteId: string): Promise<void> {
  try {
    const jobs = await prisma.documentMailJob.findMany({
      where: { companyId, deliveryNoteId, status: "PENDING" },
      orderBy: { documentKind: "asc" },
    });
    for (const job of jobs) await processSafely(job);
  } catch {
    logWarn("document_mail_queue_interrupted", { companyId, deliveryNoteId });
  }
}

export async function recoverDocumentMail() {
  const jobs = await prisma.documentMailJob.findMany({
    where: {
      OR: [
        { status: "PENDING" },
        { status: { in: ["PREPARING", "SENDING"] }, updatedAt: { lt: new Date(Date.now() - 15 * 60_000) } },
      ],
    },
    orderBy: { updatedAt: "asc" }, take: 20,
  });
  for (const job of jobs) await processSafely(job);
  return jobs.length;
}

export async function retryDocumentMail(
  companyId: string,
  workOrderId: string,
  id: string,
  confirmHistorical = false,
  actorAccountUserId?: string | null,
) {
  const job = await prisma.documentMailJob.findFirst({
    where: { companyId, workOrderId, id, status: { in: ["FAILED", "PENDING"] } },
  });
  if (!job) throw new DocumentMailError("Slanje nije moguće ponoviti.", 409);
  if (job.awaitingConfirmation && !confirmHistorical) {
    throw new DocumentMailError(HISTORICAL_SEND_CONFIRM, 409);
  }
  if (job.awaitingConfirmation && confirmHistorical) {
    await prisma.documentMailJob.update({
      where: { id: job.id },
      data: {
        awaitingConfirmation: false,
        confirmedAt: new Date(),
        confirmedByAccountUserId: actorAccountUserId ?? null,
        status: "FAILED",
      },
    });
    await prisma.customerDecision.create({
      data: {
        companyId, workOrderId, customerId: job.customerId, kind: "HISTORICAL_SEND",
        actorAccountUserId: actorAccountUserId ?? null,
        payload: { jobId: job.id, recipients: job.recipients },
      },
    });
    job.awaitingConfirmation = false;
    job.confirmedAt = new Date();
    job.status = "FAILED";
  }
  const error = await runJob(job);
  if (error) throw new DocumentMailError(error, 409);
}
