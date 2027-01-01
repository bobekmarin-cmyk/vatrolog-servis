import type { DeliveryNote, Prisma, WorkOrderRegisterIssue } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { customerDisplayName } from "@/lib/customerDisplay";
import { getDefaultTemplate, renderSubject, renderTemplateHtml } from "@/lib/emailTemplates";
import { readDeliveryNotePdf } from "@/lib/deliveryNoteFiles";
import { readPdf } from "@/lib/pdfStorage";
import { countWorkOrderItemsForEmailDoc } from "@/lib/workOrderEmailCounts";
import {
  sendTenantMail,
  TenantMailNotConfiguredError,
  TenantMailPlanNotAllowedError,
  type TenantSendInput,
} from "@/lib/tenantMail";

const templateTypes = {
  primka: "RECEIPT",
  register: "REGISTER",
  "delivery-note": "DELIVERY_NOTE",
} as const;
export type MailDocumentKind = keyof typeof templateTypes;

export class DocumentMailError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export const UNKNOWN_RESULT =
  "Slanje nije potvrđeno. Prije ponavljanja provjerite poslane poruke kako ne biste poslali duplikat.";

export function addresses(...values: (string | null | undefined)[]) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    for (const part of value?.split(/[,;]/) ?? []) {
      const address = part.trim();
      if (!address || seen.has(address.toLowerCase())) continue;
      seen.add(address.toLowerCase());
      result.push(address);
    }
  }
  return result;
}

export async function mailOrder(companyId: string, workOrderId: string) {
  const order = await prisma.workOrder.findFirst({
    where: { id: workOrderId, companyId },
    select: {
      id: true, companyId: true, orderNumber: true, status: true, customerId: true, departmentId: true,
      company: { select: { name: true, activeUntil: true, deletedAt: true, blocked: true } },
      customer: {
        select: { companyId: true, name: true, shortName: true, email: true, deletedAt: true },
      },
      department: { select: { companyId: true, customerId: true, email: true } },
    },
  });
  if (!order || order.customer.companyId !== companyId || order.customer.deletedAt ||
      (order.departmentId && (order.department?.companyId !== companyId ||
        order.department.customerId !== order.customerId))) {
    throw new DocumentMailError("Nalog ili primatelj nije pronađen.", 404);
  }
  const { blocked, deletedAt, activeUntil } = order.company;
  if (blocked || deletedAt || (activeUntil && activeUntil < new Date())) {
    throw new DocumentMailError("Pretplata nije aktivna.", 403);
  }
  return order;
}
type Order = Awaited<ReturnType<typeof mailOrder>>;

export function checkDeliveryOwner(order: Order, note: DeliveryNote) {
  // Za stara izdanja bez pouzdane veze ne pretpostavljaj kupca iz današnjeg naloga.
  if (note.workOrderId !== order.id || note.companyId !== order.companyId ||
      note.customerId !== order.customerId || note.departmentId !== order.departmentId) {
    throw new DocumentMailError("Otpremnica ne odgovara primatelju.", 409);
  }
}

export function deliveryDocument(note: DeliveryNote) {
  return {
    id: note.id,
    filename: `otpremnica_${note.number.replace(/[^a-zA-Z0-9-]+/g, "_")}.pdf`,
    read: () => readDeliveryNotePdf(note),
  };
}

const registerSnapshot = z.object({
  customer: z.object({ id: z.string() }),
  department: z.object({ id: z.string() }).nullable(),
  items: z.array(z.unknown()),
});

export function registerDocument(order: Order, issue: WorkOrderRegisterIssue) {
  const snapshot = registerSnapshot.safeParse(issue.snapshot);
  if (!snapshot.success || issue.companyId !== order.companyId || issue.workOrderId !== order.id ||
      snapshot.data.customer.id !== order.customerId ||
      (snapshot.data.department?.id ?? null) !== order.departmentId) {
    throw new DocumentMailError("Upisnik ne odgovara primatelju.", 409);
  }
  const path = issue.pdfStoragePath;
  if (!path) throw new DocumentMailError("Upisnik još nije spremljen.", 503);
  return {
    id: issue.id,
    filename: issue.filename ?? `upisnik_${order.orderNumber}.pdf`,
    itemCount: snapshot.data.items.length,
    read: () => readPdf(path),
  };
}

export type MailDocument = {
  id: string;
  filename: string;
  itemCount?: number;
  read: () => Promise<Buffer>;
};
export type MailLog = Prisma.EmailLogUncheckedCreateInput;

export function documentLog(order: Order, kind: MailDocumentKind, documentId: string | null, to: string[]): MailLog {
  return {
    companyId: order.companyId, workOrderId: order.id, customerId: order.customerId,
    documentKind: kind, documentId, month: `WO-${order.orderNumber}`,
    toEmail: to.join(", "), subject: templateTypes[kind], status: "FAILED",
  };
}

export async function prepareDocumentMail(
  order: Order, kind: MailDocumentKind, doc: MailDocument, to: string[], log: MailLog,
): Promise<TenantSendInput> {
  if (!to.length) throw new DocumentMailError("Nedostaje e-mail adresa primatelja.");
  if (!to.every((address) => z.email().safeParse(address).success)) {
    throw new DocumentMailError("Provjerite e-mail adrese primatelja.");
  }
  const companyId = order.companyId;
  const type = templateTypes[kind];
  const template = await prisma.emailTemplate.findUnique({ where: { companyId_type: { companyId, type } } })
    ?? getDefaultTemplate(type);
  const itemCount = doc.itemCount ?? await countWorkOrderItemsForEmailDoc(companyId, order.id, kind);
  const vars = {
    mjesec: "", broj: itemCount, kupac: customerDisplayName(order.customer),
    tvrtka: order.company.name, nalog: order.orderNumber,
  };
  const subject = renderSubject(template, vars);
  const html = renderTemplateHtml(template, vars);
  Object.assign(log, { subject, htmlBody: html, itemCount });
  const data = await doc.read();
  if (data.subarray(0, 5).toString() !== "%PDF-") throw new DocumentMailError("PDF nije ispravan.", 503);
  const filename = doc.filename.replace(/["\\\r\n]/g, "_");
  return { companyId, to: to.join(", "), subject, html, attachment: { filename, mimeType: "application/pdf", data } };
}

/** SMTP djelomični uspjeh zapisujemo odvojeno: ponavljanje preskače prihvaćene adrese. */
export async function deliverDocument(message: TenantSendInput, log: MailLog) {
  const result = await sendTenantMail(message).catch((err: unknown) => {
    if (err instanceof TenantMailNotConfiguredError || err instanceof TenantMailPlanNotAllowedError) {
      throw new DocumentMailError(err.message, err instanceof TenantMailPlanNotAllowedError ? 403 : 400);
    }
    throw new DocumentMailError(UNKNOWN_RESULT, 502);
  });
  const all = addresses(message.to);
  const accepted = new Set((result.accepted ?? all).map((email) => email.toLowerCase()));
  const sent = all.filter((email) => accepted.has(email.toLowerCase()));
  const rejected = all.filter((email) => !accepted.has(email.toLowerCase()));
  const common = {
    ...log, sentAt: new Date(), transport: result.provider === "GMAIL" ? "TENANT_GMAIL" : "SMTP",
    messageId: result.messageId,
  };
  const logs: MailLog[] = [];
  if (sent.length) logs.push({ ...common, toEmail: sent.join(", "), status: "SENT" });
  const error = rejected.length ? `Poslužitelj nije prihvatio: ${rejected.join(", ")}.` : null;
  if (error) logs.push({ ...common, toEmail: rejected.join(", "), status: "FAILED", error });
  return { logs, error };
}
