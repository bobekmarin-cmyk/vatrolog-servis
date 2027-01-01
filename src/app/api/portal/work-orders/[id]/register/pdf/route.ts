import { NextResponse } from "next/server";
import { getOwnerSession } from "@/lib/ownerAuth";
import { getActiveOwnerOrgId } from "@/lib/ownerOrg";
import { ownerCanAccessWorkOrder } from "@/lib/ownerPortalData";
import { prisma } from "@/lib/prisma";
import { assertCurrentRegister } from "@/lib/deliveryNoteValidity";
import {
  ensureRegisterIssuedOnLock,
  getLatestRegisterIssue,
  readIssuedRegisterPdf,
} from "@/lib/registerIssue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getOwnerSession();
  if (!session) return new NextResponse("Unauthorized", { status: 401 });

  const { id } = await params;
  const orgId = await getActiveOwnerOrgId(session.ownerId);
  if (!(await ownerCanAccessWorkOrder(orgId, id))) {
    return new NextResponse("Not found", { status: 404 });
  }

  const order = await prisma.workOrder.findUnique({
    where: { id },
    select: { companyId: true, status: true },
  });
  if (!order || order.status !== "LOCKED") {
    return new NextResponse("Upisnik je dostupan tek nakon zaključavanja naloga.", { status: 403 });
  }

  try {
    await ensureRegisterIssuedOnLock(id);
  } catch {
    return new NextResponse("Upisnik još nije spremljen.", { status: 503 });
  }

  const latest = await getLatestRegisterIssue(id);
  if (!latest?.pdfStoragePath) {
    return new NextResponse("Upisnik još nije izdan.", { status: 404 });
  }
  const current = await assertCurrentRegister(order.companyId, id, latest.id).catch(() => null);
  if (!current || !(await ownerCanAccessWorkOrder(orgId, id))) {
    return new NextResponse("Upisnik više nije dostupan.", { status: 404 });
  }

  let body: Buffer;
  try {
    body = await readIssuedRegisterPdf(latest.id);
  } catch {
    return new NextResponse("PDF nije dostupan.", { status: 500 });
  }

  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${latest.filename ?? "upisnik.pdf"}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
