import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { extinguisherSelectionError } from "@/lib/extinguisherSelection";

import { redirectRelative } from "@/lib/httpRedirect";
import { reconcileWorkOrderStock } from "@/lib/workOrderStock";
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string; itemId: string }> }
) {
  const { id, itemId } = await params;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });

  // Drawer šalje fetch-om i očekuje JSON; klasična forma i dalje dobiva redirect.
  const wantsJson = (req.headers.get("accept") ?? "").includes("application/json");

  const form = await req.formData();
  const manufacturerId = String(form.get("manufacturerId") || "").trim();
  const extinguisherTypeId = String(form.get("extinguisherTypeId") || "").trim();
  const serialNumber = String(form.get("serialNumber") || "").trim();
  const productionYearRaw = String(form.get("productionYear") || "").trim();
  const productionYear = Number(productionYearRaw);
  const typeDescription = String(form.get("typeDescription") || "").trim();
  const serviceLocationText = String(form.get("serviceLocationText") || "").trim();

  if (!manufacturerId || !extinguisherTypeId || !serialNumber || !productionYear) {
    return NextResponse.json(
      { error: "Proizvođač, tip aparata, serijski broj i godina proizvodnje su obavezni." },
      { status: 400 }
    );
  }
  if (!/^(19|20)\d{2}$/.test(productionYearRaw)) {
    return NextResponse.json(
      { error: "Godina proizvodnje mora biti u formatu 19xx ili 20xx." },
      { status: 400 }
    );
  }

  const order = await prisma.workOrder.findUnique({ where: { id } });
  if (!order) return NextResponse.json({ error: "Nalog nije pronađen." }, { status: 404 });
  if (order.companyId !== session.companyId) return NextResponse.json({ error: "Nemate ovlasti." }, { status: 403 });
  if (order.status === "LOCKED") {
    return NextResponse.json({ error: "Nalog je zaključan." }, { status: 409 });
  }

  const item = await prisma.workOrderItem.findUnique({
    where: { id: itemId },
    select: {
      id: true, workOrderId: true, companyId: true,
      extinguisher: { select: { id: true, companyId: true, manufacturerId: true, extinguisherTypeId: true } },
    },
  });
  if (!item) return NextResponse.json({ error: "Stavka nije pronađena." }, { status: 404 });
  if (item.workOrderId !== id) return NextResponse.json({ error: "Stavka nije pronađena." }, { status: 404 });
  if (item.companyId !== session.companyId) return NextResponse.json({ error: "Nemate ovlasti." }, { status: 403 });
  const current = item.extinguisher;
  if (!current || current.companyId !== session.companyId) {
    return NextResponse.json({ error: "Stavka nema povezan aparat. Koristi Popuni za unos." }, { status: 400 });
  }

  const error = await extinguisherSelectionError(session.companyId, { manufacturerId, extinguisherTypeId }, current);
  if (error) return NextResponse.json({ error }, { status: 400 });

  await prisma.$transaction(async (tx) => {
    await tx.extinguisher.update({
      where: { id: current.id, companyId: session.companyId },
      data: {
        manufacturerId,
        extinguisherTypeId,
        serialNumber,
        productionYear,
        typeDescription: typeDescription || null,
      },
    });

    await tx.workOrderItem.update({
      where: { id: itemId },
      data: { serviceLocationText: serviceLocationText || null },
    });

    await reconcileWorkOrderStock(tx, { companyId: session.companyId, workOrderId: id });
  });

  if (wantsJson) return NextResponse.json({ ok: true });
  return redirectRelative(`/work-orders/${id}`, 307);
}
