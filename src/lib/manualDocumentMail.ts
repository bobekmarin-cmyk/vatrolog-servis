import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readPdf } from "@/lib/pdfStorage";
import { ensureInitialPrimkaIssued } from "@/lib/primkaIssue";
import { ensureRegisterIssuedOnLock } from "@/lib/registerIssue";
import {
  addresses, checkDeliveryOwner, deliverDocument, deliveryDocument, documentLog, DocumentMailError,
  mailOrder, prepareDocumentMail, registerDocument, UNKNOWN_RESULT, type MailDocument,
} from "@/lib/workOrderMail";

const id = z.string().trim().min(1).max(200);
const payload = z.object({
  workOrderId: id,
  kind: z.enum(["primka", "register", "delivery-note"]),
  toEmail: z.string().max(2000).optional(),
  primkaIssueId: id.nullish(),
  registerIssueId: id.nullish(),
  deliveryNoteId: id.nullish(),
});

async function resolveEdition(
  order: Awaited<ReturnType<typeof mailOrder>>, input: z.infer<typeof payload>,
): Promise<MailDocument> {
  const scope = { companyId: order.companyId, workOrderId: order.id };
  if (input.kind !== "primka" && order.status !== "LOCKED") {
    throw new DocumentMailError("Nalog mora biti zaključan.");
  }
  if (input.kind === "delivery-note") {
    const note = await prisma.deliveryNote.findFirst({
      where: {
        ...scope, pdfStoragePath: { not: null },
        ...(input.deliveryNoteId ? { id: input.deliveryNoteId } : { supersededAt: null }),
      },
      orderBy: { issuedAt: "desc" },
    });
    if (!note) throw new DocumentMailError("Otpremnica nije pronađena.", 404);
    checkDeliveryOwner(order, note);
    return deliveryDocument(note);
  }
  if (input.kind === "register") {
    const issueId = input.registerIssueId ?? (await ensureRegisterIssuedOnLock(order.id))?.issueId;
    if (!issueId) throw new DocumentMailError("Upisnik još nije izdan.");
    const issue = await prisma.workOrderRegisterIssue.findFirst({ where: { ...scope, id: issueId } });
    if (!issue) throw new DocumentMailError("Upisnik nije pronađen.", 404);
    return registerDocument(order, issue);
  }
  if (!input.primkaIssueId) await ensureInitialPrimkaIssued(order.id);
  const issue = await prisma.workOrderPrimkaIssue.findFirst({
    where: { ...scope, ...(input.primkaIssueId ? { id: input.primkaIssueId } : {}) },
    orderBy: { version: "desc" },
  });
  const path = issue?.pdfStoragePath;
  if (!issue || !path) throw new DocumentMailError("Primka nije pronađena.", 404);
  const qty = issue.contentKey.split("|").reduce((n, batch) => n + Number(batch.split(":")[1]), 0);
  return {
    id: issue.id, filename: issue.filename ?? `primka_${order.orderNumber}.pdf`,
    itemCount: Number.isFinite(qty) ? qty : undefined, read: () => readPdf(path),
  };
}

export async function sendManualDocument(req: Request, options?: { adminRegisterOnly: true }) {
  const session = await getSession();
  if (!session || (options?.adminRegisterOnly && session.role !== "ADMIN")) {
    return Response.json({ error: "Nedozvoljen pristup." }, { status: 401 });
  }
  const raw = await req.json().catch(() => null);
  const parsed = payload.safeParse(options?.adminRegisterOnly ? { ...raw, kind: "register" } : raw);
  if (!parsed.success) return Response.json({ error: "Neispravni parametri." }, { status: 400 });
  const { workOrderId, kind, toEmail } = parsed.data;
  let sending = false;
  try {
    const order = await mailOrder(session.companyId, workOrderId);
    const doc = await resolveEdition(order, parsed.data);
    const to = toEmail === undefined ? addresses(order.customer.email, order.department?.email) : addresses(toEmail);
    const log = documentLog(order, kind, doc.id, to);
    let result;
    try {
      if (await prisma.documentMailJob.count({
        where: {
          companyId: session.companyId, workOrderId, documentKind: kind, documentId: doc.id,
          status: { in: ["PENDING", "PREPARING", "SENDING"] },
        },
      })) {
        return Response.json({ error: "Automatsko slanje je u tijeku." }, { status: 409 });
      }
      const message = await prepareDocumentMail(order, kind, doc, to, log);
      sending = true;
      result = await deliverDocument(message, log);
    } catch (err) {
      const error = err instanceof DocumentMailError ? err :
        new DocumentMailError(sending ? UNKNOWN_RESULT : "Priprema PDF-a nije uspjela.", 503);
      await prisma.emailLog.create({ data: { ...log, error: error.message } });
      throw error;
    }
    await prisma.emailLog.createMany({ data: result.logs });
    if (result.error) throw new DocumentMailError(result.error, 502);
    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof DocumentMailError) return Response.json({ error: err.message }, { status: err.status });
    return Response.json({ error: sending ? UNKNOWN_RESULT : "Priprema dokumenta nije uspjela." }, { status: 503 });
  }
}
