import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { parseInvoiceTo } from "@/lib/buildings";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });
  const { id } = await params;
  const form = await req.formData();
  const invoiceTo = parseInvoiceTo(String(form.get("invoiceTo") ?? ""));
  if (!invoiceTo) {
    return NextResponse.json({ error: "Odaberite na koga glasi račun." }, { status: 400 });
  }

  const order = await prisma.workOrder.findFirst({
    where: { id },
    select: { id: true, companyId: true, status: true, buildingId: true },
  });
  if (!order) return NextResponse.json({ error: "Nalog nije pronađen." }, { status: 404 });
  if (order.companyId !== session.companyId) {
    return NextResponse.json({ error: "Nemate ovlasti." }, { status: 403 });
  }
  if (order.status === "LOCKED") {
    return NextResponse.json({ error: "Nalog je zaključan." }, { status: 409 });
  }
  if (!order.buildingId) {
    return NextResponse.json({ error: "Izbor računa vrijedi samo za nalog zgrade." }, { status: 400 });
  }

  await prisma.workOrder.update({
    where: { id: order.id },
    data: { invoiceTo },
  });
  return NextResponse.json({ ok: true, invoiceTo });
}
