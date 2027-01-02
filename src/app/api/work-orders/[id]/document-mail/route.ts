import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { retryDocumentMail } from "@/lib/documentMail";
import { addresses, DocumentMailError, UNKNOWN_RESULT } from "@/lib/workOrderMail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
type Status = {
  kind: string;
  documentId: string | null;
  status: "SENT" | "FAILED" | "PENDING";
  recipients: string[];
  at: Date;
  error: string | null;
  retryJobId: string | null;
};

export async function GET(_req: Request, { params }: Context) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Niste prijavljeni." }, { status: 401 });
  const { id: workOrderId } = await params;
  const { companyId } = session;
  const order = await prisma.workOrder.findFirst({
    where: { companyId, id: workOrderId },
    select: {
      customerId: true, departmentId: true, status: true,
      registerIssues: {
        where: { companyId }, orderBy: { version: "desc" }, take: 1, select: { id: true },
      },
      deliveryNotes: {
        where: { companyId, signedAt: { not: null }, supersededAt: null },
        select: { id: true, signedRegisterIssueId: true },
      },
    },
  });
  if (!order) return Response.json({ error: "Nalog nije pronađen." }, { status: 404 });
  const scope = { companyId, workOrderId, customerId: order.customerId };
  const [jobs, manual] = await Promise.all([
    prisma.documentMailJob.findMany({ where: { ...scope, departmentId: order.departmentId } }),
    prisma.emailLog.findMany({
      where: { ...scope, documentMailJobId: null, documentKind: { not: null } },
      select: { documentKind: true, documentId: true, status: true, sentAt: true, toEmail: true, error: true },
    }),
  ]);
  const latest = new Map<string, Status>();
  function record(row: Status) {
    const key = `${row.kind}:${row.documentId}`;
    const existing = latest.get(key);
    if (!existing || existing.at < row.at || (existing.at.getTime() === row.at.getTime() && row.status === "FAILED")) {
      latest.set(key, row);
    }
  }
  for (const job of jobs) {
    const active = order.deliveryNotes.find((note) => note.id === job.deliveryNoteId);
    const paired = job.documentKind === "register" ? active?.signedRegisterIssueId : active?.id;
    const current = job.documentKind !== "register" || job.documentId === order.registerIssues[0]?.id;
    if (!active && job.documentKind === "register" && order.deliveryNotes.some(
      (note) => note.signedRegisterIssueId === job.documentId,
    )) continue;
    record({
      kind: job.documentKind, documentId: job.documentId,
      status: job.status === "SENT" || job.status === "FAILED" ? job.status : "PENDING",
      recipients: addresses(job.recipients), at: job.updatedAt, error: job.error,
      retryJobId: job.status === "FAILED" && order.status === "LOCKED" && current && paired && paired === job.documentId
        ? job.id : null,
    });
  }
  for (const log of manual) {
    if (log.documentKind && (log.status === "SENT" || log.status === "FAILED")) {
      record({
        kind: log.documentKind, documentId: log.documentId, status: log.status,
        recipients: addresses(log.toEmail), at: log.sentAt, error: log.error, retryJobId: null,
      });
    }
  }
  return Response.json({ documents: [...latest.values()] }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request, { params }: Context) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Niste prijavljeni." }, { status: 401 });
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (typeof body?.retryJobId !== "string" || !body.retryJobId) {
    return Response.json({ error: "Nedostaje oznaka slanja." }, { status: 400 });
  }
  try {
    await retryDocumentMail(session.companyId, id, body.retryJobId, body.confirmHistorical === true, session.accountUserId);
    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof DocumentMailError) return Response.json({ error: err.message }, { status: err.status });
    return Response.json({ error: UNKNOWN_RESULT }, { status: 503 });
  }
}
