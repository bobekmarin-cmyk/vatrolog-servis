import { NextResponse } from "next/server";
import { getSession, hasRole } from "@/lib/auth";
import { deliveryNoteReissueWouldChangeContent, getActiveDeliveryNote } from "@/lib/deliveryNoteIssue";
import { prisma } from "@/lib/prisma";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });
  const { id: workOrderId } = await params;
  const { companyId } = session;
  const order = await prisma.workOrder.findFirst({
    where: { id: workOrderId, companyId }, select: { status: true },
  });
  if (!order) return NextResponse.json({ error: "Nalog nije pronađen." }, { status: 404 });
  const locked = order.status === "LOCKED";
  const note = await getActiveDeliveryNote(prisma, companyId, workOrderId);
  return NextResponse.json({
    canIssue: locked && !note,
    canReissue: locked && !!note && hasRole(session, "ADMIN") &&
      await deliveryNoteReissueWouldChangeContent({ workOrderId, companyId }),
    active: note && { id: note.id, number: note.number, signedAt: note.signedAt },
  }, { headers: { "Cache-Control": "private, no-store" } });
}
