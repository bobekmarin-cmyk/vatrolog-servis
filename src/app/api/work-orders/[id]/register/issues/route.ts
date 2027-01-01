import { NextResponse } from "next/server";
import { getSession, hasRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ensureRegisterIssuedOnLock, listRegisterIssues } from "@/lib/registerIssue";
import {
  deliveryNoteReissueWouldChangeContent,
  listIssuedDeliveryNotes,
} from "@/lib/deliveryNoteIssue";
import { formatDateDdMmYyyy } from "@/lib/dateFormat";
import { issuedDocumentsAccessible } from "@/lib/documentContentHash";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });

  const { id } = await params;
  const order = await prisma.workOrder.findFirst({
    where: { id, companyId: session.companyId },
    select: { id: true, status: true, companyId: true },
  });
  if (!order) return NextResponse.json({ error: "Nalog nije pronađen." }, { status: 404 });

  let registerIssueFailed = false;
  if (order.status === "LOCKED") {
    try {
      await ensureRegisterIssuedOnLock(id);
    } catch {
      registerIssueFailed = true;
    }
  }

  const issues = await listRegisterIssues(id);
  const notes = await listIssuedDeliveryNotes(id);
  const locked = issuedDocumentsAccessible(order.status);

  let canReissueDeliveryNote = false;
  if (locked && hasRole(session, "ADMIN") && notes.some((n) => !n.supersededAt)) {
    try {
      canReissueDeliveryNote = await deliveryNoteReissueWouldChangeContent({
        workOrderId: id,
        companyId: session.companyId,
      });
    } catch {
      canReissueDeliveryNote = false;
    }
  }

  return NextResponse.json({
    ok: true,
    locked,
    registerIssueFailed,
    registerIssues: issues.map((i) => ({
      id: i.id,
      version: i.version,
      issuedAtLabel: i.issuedAtLabel,
      hasPdf: i.hasPdf,
    })),
    deliveryNotes: notes.map((n) => ({
      id: n.id,
      number: n.number,
      signedAt: n.signedAt,
      issuedAtLabel: formatDateDdMmYyyy(n.issuedAt),
      superseded: !!n.supersededAt,
      hasPdf: !!n.pdfStoragePath,
    })),
    canReissueDeliveryNote,
    hasActiveDeliveryNote: notes.some((n) => !n.supersededAt),
  });
}
