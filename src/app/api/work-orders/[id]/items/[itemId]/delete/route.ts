import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

import { redirectRelative } from "@/lib/httpRedirect";
import { reconcileWorkOrderStock } from "@/lib/workOrderStock";
import { decideWorkOrderItemDelete } from "@/lib/workOrderItemDelete";
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string; itemId: string }> }
) {
  const { id, itemId } = await params;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });

  const order = await prisma.workOrder.findUnique({
    where: { id },
    select: { id: true, status: true, companyId: true },
  });

  if (!order) return NextResponse.json({ error: "Nalog nije pronađen." }, { status: 404 });
  if (order.companyId !== session.companyId) return NextResponse.json({ error: "Nemate ovlasti." }, { status: 403 });

  const item = await prisma.workOrderItem.findUnique({
    where: { id: itemId },
    select: { id: true, workOrderId: true, companyId: true, isPlaceholder: true, servicedAt: true },
  });

  if (!item || item.workOrderId !== id || item.companyId !== session.companyId) {
    return NextResponse.json({ error: "Stavka nije pronađena." }, { status: 404 });
  }

  const decision = decideWorkOrderItemDelete({
    role: session.role,
    orderStatus: order.status,
    isPlaceholder: item.isPlaceholder,
    servicedAt: item.servicedAt,
  });
  if (!decision.allowed) {
    return NextResponse.json({ error: decision.error }, { status: decision.status });
  }

  await prisma.$transaction(async (tx) => {
    await tx.workOrderItem.delete({ where: { id: itemId } });
    await reconcileWorkOrderStock(tx, { companyId: session.companyId, workOrderId: id });
  });

  const wantsJson = (req.headers.get("accept") ?? "").includes("application/json");
  if (wantsJson) return NextResponse.json({ ok: true });
  return redirectRelative(`/work-orders/${id}`, 307);
}
