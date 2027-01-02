import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { buildingErrorResponse, requireCustomersSession } from "@/lib/buildingApi";
import { setBuildingInvoiceTo } from "@/lib/buildings";

export async function PATCH(req: Request, { params }: { params: Promise<{ buildingId: string }> }) {
  const auth = await requireCustomersSession();
  if (auth.error || !auth.session) return auth.error;
  await getSession();
  const { buildingId } = await params;

  const contentType = req.headers.get("content-type") ?? "";
  let invoiceTo = "";
  if (contentType.includes("application/json")) {
    const body = (await req.json().catch(() => ({}))) as { invoiceTo?: string };
    invoiceTo = String(body.invoiceTo ?? "");
  } else {
    const form = await req.formData();
    invoiceTo = String(form.get("invoiceTo") ?? "");
  }

  try {
    const building = await setBuildingInvoiceTo(prisma, auth.session.companyId, buildingId, invoiceTo);
    return NextResponse.json({ ok: true, building });
  } catch (error) {
    return buildingErrorResponse(error) ?? NextResponse.json({ error: "Greška." }, { status: 500 });
  }
}
