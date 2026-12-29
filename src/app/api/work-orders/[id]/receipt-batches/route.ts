import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  createAdditionalReceiptBatch,
  dayKeyFromDate,
  ensureInitialReceiptBatch,
  getInitialReceiptQty,
  listReceiptBatches,
  noonFromDayKey,
} from "@/lib/workOrderReceiptBatches";
import { formatDateDdMmYyyy } from "@/lib/dateFormat";
import { issuePrimka } from "@/lib/primkaIssue";
import { logAudit, extractAuditMeta } from "@/lib/auditLog";

function serializeBatches(
  batches: Awaited<ReturnType<typeof listReceiptBatches>>,
) {
  return batches.map((b) => ({
    id: b.id,
    receivedAt: dayKeyFromDate(b.receivedAt),
    receivedAtLabel: formatDateDdMmYyyy(b.receivedAt),
    qty: b.qty,
    isInitial: b.isInitial,
    note: b.note,
  }));
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });

  const { id } = await params;
  const order = await prisma.workOrder.findFirst({
    where: { id, companyId: session.companyId },
    select: {
      id: true,
      companyId: true,
      status: true,
      receivedAt: true,
      receivedQty: true,
      _count: { select: { items: true } },
    },
  });
  if (!order) return NextResponse.json({ error: "Nalog nije pronađen." }, { status: 404 });

  await ensureInitialReceiptBatch(prisma, {
    companyId: order.companyId,
    workOrderId: order.id,
    receivedAt: order.receivedAt,
    qty: order.receivedQty,
  });

  const batches = await listReceiptBatches(prisma, order.id);
  const initialQty = await getInitialReceiptQty(prisma, order.id, order.receivedQty);
  return NextResponse.json({
    ok: true,
    itemCount: order._count.items,
    receivedQty: batches.reduce((s, b) => s + b.qty, 0),
    initialQty,
    locked: order.status === "LOCKED",
    batches: serializeBatches(batches),
  });
}

/** Dodaj količinu: nova primka, placeholderi i zamrznuti PDF. Inicijalna primka ostaje ista. */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });

  const { id } = await params;
  const order = await prisma.workOrder.findFirst({
    where: { id, companyId: session.companyId },
    select: {
      id: true,
      companyId: true,
      status: true,
      receivedAt: true,
      receivedQty: true,
    },
  });
  if (!order) return NextResponse.json({ error: "Nalog nije pronađen." }, { status: 404 });
  if (order.status === "LOCKED") {
    return NextResponse.json({ error: "Nalog je zaključan." }, { status: 409 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    qty?: unknown;
    note?: unknown;
    receivedAt?: unknown;
  };
  const qty = Math.floor(Number(body.qty));
  if (!Number.isFinite(qty) || qty < 1 || qty > 200) {
    return NextResponse.json({ error: "Količina mora biti broj između 1 i 200." }, { status: 400 });
  }
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (note.length > 500) {
    return NextResponse.json({ error: "Napomena može imati najviše 500 znakova." }, { status: 400 });
  }

  let receivedAt = new Date();
  if (typeof body.receivedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.receivedAt.trim())) {
    receivedAt = noonFromDayKey(body.receivedAt.trim());
  }

  await ensureInitialReceiptBatch(prisma, {
    companyId: order.companyId,
    workOrderId: order.id,
    receivedAt: order.receivedAt,
    qty: order.receivedQty,
  });

  const initialBefore = await prisma.workOrderReceiptBatch.findFirst({
    where: { workOrderId: order.id, isInitial: true },
    select: { id: true, qty: true, receivedAt: true },
  });

  try {
    await prisma.$transaction(async (tx) => {
      await tx.workOrderItem.createMany({
        data: Array.from({ length: qty }).map(() => ({
          companyId: session.companyId,
          workOrderId: order.id,
          isPlaceholder: true,
          fromInitialReceipt: false,
        })),
      });
      await createAdditionalReceiptBatch(tx, {
        companyId: session.companyId,
        workOrderId: order.id,
        receivedAt,
        qty,
        note: note || null,
      });
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "";
    if (msg === "QTY_INVALID") {
      return NextResponse.json({ error: "Količina mora biti broj između 1 i 200." }, { status: 400 });
    }
    return NextResponse.json({ error: "Dodavanje količine nije uspjelo." }, { status: 500 });
  }

  const initialAfter = await prisma.workOrderReceiptBatch.findFirst({
    where: { workOrderId: order.id, isInitial: true },
    select: { id: true, qty: true, receivedAt: true },
  });
  if (
    initialBefore &&
    initialAfter &&
    (initialBefore.qty !== initialAfter.qty ||
      initialBefore.receivedAt.getTime() !== initialAfter.receivedAt.getTime())
  ) {
    return NextResponse.json(
      { error: "Inicijalna primka se ne smije mijenjati." },
      { status: 500 },
    );
  }

  let issue: { issueId: string; version: number } | null = null;
  try {
    const issued = await issuePrimka(order.id, { forceNew: true });
    issue = { issueId: issued.issueId, version: issued.version };
  } catch {
    return NextResponse.json(
      { error: "Količina je dodana, ali izdavanje primke nije uspjelo. Otvori Dokumente i pokušaj ponovno." },
      { status: 500 },
    );
  }

  const audit = extractAuditMeta(req);
  await logAudit({
    companyId: session.companyId,
    actorId: session.accountUserId,
    actorType: "ACCOUNT_USER",
    action: "workOrder.receipt.add",
    entity: "WorkOrder",
    entityId: order.id,
    meta: { qty, note: note || null, version: issue.version },
    ip: audit.ip,
    userAgent: audit.userAgent,
  });

  const batches = await listReceiptBatches(prisma, order.id);
  return NextResponse.json({
    ok: true,
    added: qty,
    receivedQty: batches.reduce((s, b) => s + b.qty, 0),
    initialQty: initialAfter?.qty ?? order.receivedQty,
    issueId: issue.issueId,
    version: issue.version,
    batches: serializeBatches(batches),
  });
}

export async function PUT() {
  return NextResponse.json(
    { error: "Primke se ne uređuju naknadno. Za dodatne aparate dodaj količinu i kreiraj novu primku." },
    { status: 409 },
  );
}
