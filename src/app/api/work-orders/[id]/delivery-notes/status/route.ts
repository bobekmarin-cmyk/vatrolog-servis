import { NextResponse } from "next/server";
import { hasRole } from "@/lib/auth";
import { canSignDeliveryNote, deliveryNoteReissueWouldChangeContent, getActiveDeliveryNote } from "@/lib/deliveryNoteIssue";
import { prisma } from "@/lib/prisma";
import { workshopDeliverySession } from "@/lib/workshopDeliverySession";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await workshopDeliverySession();
  if (session instanceof Response) return session;
  const { id: workOrderId } = await params;
  const { companyId } = session;
  const order = await prisma.workOrder.findFirst({
    where: { id: workOrderId, companyId }, select: { status: true },
  });
  if (!order) return NextResponse.json({ error: "Nalog nije pronađen." }, { status: 404 });
  const locked = order.status === "LOCKED";
  const note = await getActiveDeliveryNote(prisma, companyId, workOrderId);
  const canSign = locked && !!note && !note.signedAt && await canSignDeliveryNote(companyId, note.id);
  // A signable issue already matched the current snapshot. Don't build it twice.
  const canReissue = locked && !!note && !canSign && hasRole(session, "ADMIN") &&
    await deliveryNoteReissueWouldChangeContent({ workOrderId, companyId }).catch(() => false);
  return NextResponse.json({
    canIssue: locked && !note,
    canSign,
    canReissue,
    active: note && { id: note.id, number: note.number, signedAt: note.signedAt },
  }, { headers: { "Cache-Control": "private, no-store" } });
}
