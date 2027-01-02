import { NextResponse } from "next/server";
import { getOwnerSession } from "@/lib/ownerAuth";
import { getActiveOwnerOrgId } from "@/lib/ownerOrg";
import { ownerCanAccessWorkOrder } from "@/lib/ownerPortalData";
import { prisma } from "@/lib/prisma";
import { readIssuedPrimkaPdf } from "@/lib/primkaIssue";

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

  const latest = await prisma.workOrderPrimkaIssue.findFirst({
    where: { workOrderId: id, pdfStoragePath: { not: null } },
    orderBy: { version: "desc" },
    select: { id: true, filename: true, pdfStoragePath: true },
  });
  if (!latest?.pdfStoragePath) {
    return new NextResponse("Izvorno izdanje primke nije dostupno.", { status: 404 });
  }

  try {
    const body = await readIssuedPrimkaPdf(latest.id);
    return new NextResponse(new Uint8Array(body), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${latest.filename ?? "primka.pdf"}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new NextResponse("Izvorno izdanje primke nije dostupno.", { status: 404 });
  }
}
