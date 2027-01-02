import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { reconcileWorkOrderStock } from "@/lib/workOrderStock";
import { logAudit, extractAuditMeta } from "@/lib/auditLog";
import { workOrderLockBlockMessage } from "@/lib/workOrderLockGuard";
import { ensureRegisterIssuedOnLock } from "@/lib/registerIssue";

import { redirectRelative } from "@/lib/httpRedirect";
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });
  const wantsJson = (req.headers.get("accept") ?? "").includes("application/json");

  const order = await prisma.workOrder.findUnique({
    where: { id },
    select: {
      id: true,
      companyId: true,
      status: true,
      buildingId: true,
      invoiceTo: true,
    },
  });
  if (!order) return NextResponse.json({ error: "Nalog nije pronađen." }, { status: 404 });
  if (order.companyId !== session.companyId) return NextResponse.json({ error: "Nemate ovlasti." }, { status: 403 });

  if (order.status === "LOCKED") {
    try {
      await ensureRegisterIssuedOnLock(id);
    } catch {
      // Nalog je već zaključan; izdavanje upisnika ponovit će izbornik.
    }
    return wantsJson
      ? NextResponse.json({ ok: true, alreadyLocked: true })
      : redirectRelative(`/work-orders/${id}`, 307);
  }

  if (order.buildingId && order.invoiceTo !== "BUILDING" && order.invoiceTo !== "MANAGER") {
    const message = "Prije zaključavanja potvrdite na koga glasi račun.";
    return NextResponse.json({ error: message, reason: "invoice_to_required" }, { status: 409 });
  }

  const items = await prisma.workOrderItem.findMany({
    where: { workOrderId: id, companyId: session.companyId },
    select: {
      isPlaceholder: true,
      extinguisherId: true,
      servicedAt: true,
      extinguisher: { select: { status: true, scrapReason: true, scrappedAt: true } },
    },
  });
  const blockMessage = workOrderLockBlockMessage(items);
  if (blockMessage) {
    if (wantsJson) {
      return NextResponse.json({ error: blockMessage, reason: "not_ready" }, { status: 409 });
    }
    return NextResponse.json({ error: blockMessage, reason: "not_ready" }, { status: 409 });
  }

  const now = new Date();

  const { stockResult, labelResult } = await prisma.$transaction(async (tx) => {
    await tx.workOrder.update({
      where: { id },
      data: {
        status: "LOCKED",
        lockedAt: now,
        finishedAt: now,
      },
    });
    const reconciled = await reconcileWorkOrderStock(tx, {
      companyId: session.companyId,
      workOrderId: id,
    });
    return {
      stockResult: reconciled.parts,
      labelResult: reconciled.labels,
    };
  });

  const audit = extractAuditMeta(req);
  await logAudit({
    companyId: session.companyId,
    actorId: session.accountUserId,
    actorType: "ACCOUNT_USER",
    action: "workOrder.lock",
    entity: "WorkOrder",
    entityId: id,
    meta: {
      decremented: stockResult.decremented,
      lowStockCount: stockResult.lowStock.length,
      labelsConsumed: labelResult.consumed,
      labelRows: labelResult.rows.length,
    },
    ip: audit.ip,
    userAgent: audit.userAgent,
  });

  let registerIssued = false;
  try {
    const issued = await ensureRegisterIssuedOnLock(id);
    registerIssued = !!issued;
  } catch {
    registerIssued = false;
  }

  if (wantsJson) return NextResponse.json({ ok: true, registerIssued });
  return redirectRelative(`/work-orders/${id}`, 307);
}
