import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { reconcileWorkOrderStock } from "@/lib/workOrderStock";
import { logAudit, extractAuditMeta } from "@/lib/auditLog";
import { workOrderLockBlockMessage } from "@/lib/workOrderLockGuard";
import { ensureRegisterIssuedOnLock } from "@/lib/registerIssue";
import { assessWorkOrderCompleteness, loadWorkOrderParty } from "@/lib/workOrderParty";
import { capturePartySnapshot, snapshotJson, PARTY_SNAPSHOT_VERSION } from "@/lib/partySnapshot";

import { redirectRelative } from "@/lib/httpRedirect";

class LockRejected extends Error {
  constructor(
    readonly payload: Record<string, unknown>,
    readonly status: number,
  ) {
    super(String(payload.error ?? "Zaključavanje nije moguće."));
  }
}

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

  const now = new Date();

  let stockResult;
  let labelResult;
  try {
    const locked = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "WorkOrder" WHERE id = ${id} AND "companyId" = ${session.companyId} FOR UPDATE`;

      const current = await tx.workOrder.findFirst({
        where: { id, companyId: session.companyId },
        select: { id: true, status: true, partySnapshot: true, buildingId: true, invoiceTo: true },
      });
      if (!current) throw new LockRejected({ error: "Nalog nije pronađen." }, 404);
      if (current.status === "LOCKED") {
        return { alreadyLocked: true as const };
      }

      const items = await tx.workOrderItem.findMany({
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
        throw new LockRejected({ error: blockMessage, reason: "not_ready" }, 409);
      }

      const party = await loadWorkOrderParty(tx, session.companyId, id);
      if (!party) throw new LockRejected({ error: "Nalog nije pronađen." }, 404);
      if (current.buildingId && current.invoiceTo !== "BUILDING" && current.invoiceTo !== "MANAGER") {
        throw new LockRejected({
          error: "Prije zaključavanja potvrdite na koga glasi račun.",
          reason: "invoice_to_required",
        }, 409);
      }
      const completeness = assessWorkOrderCompleteness(party, true);
      if (!completeness.complete) {
        throw new LockRejected({
          error: "Nalog se ne može zaključati: nepotpuni podaci kupca.",
          reason: "incomplete_customer",
          missing: completeness.missing,
          customerId: party.customerId,
          workOrderId: party.id,
        }, 409);
      }

      const snapshot = await capturePartySnapshot(tx, id, now);
      await tx.workOrder.update({
        where: { id },
        data: {
          status: "LOCKED",
          lockedAt: now,
          finishedAt: now,
          partySnapshot: snapshotJson(snapshot),
          partySnapshotVersion: PARTY_SNAPSHOT_VERSION,
        },
      });
      const reconciled = await reconcileWorkOrderStock(tx, {
        companyId: session.companyId,
        workOrderId: id,
      });
      return {
        alreadyLocked: false as const,
        stockResult: reconciled.parts,
        labelResult: reconciled.labels,
      };
    });

    if (locked.alreadyLocked) {
      try {
        await ensureRegisterIssuedOnLock(id);
      } catch {
        // Nalog je već zaključan; izdavanje upisnika ponovit će izbornik.
      }
      return wantsJson
        ? NextResponse.json({ ok: true, alreadyLocked: true })
        : redirectRelative(`/work-orders/${id}`, 307);
    }
    stockResult = locked.stockResult;
    labelResult = locked.labelResult;
  } catch (err) {
    if (err instanceof LockRejected) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    throw err;
  }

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
