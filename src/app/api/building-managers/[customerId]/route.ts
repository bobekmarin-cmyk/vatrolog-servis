import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { buildingErrorResponse, requireCustomersSession } from "@/lib/buildingApi";
import { ensureBuildingManagerProfile, getBuildingManagerDetail, parseInvoiceSuggestion } from "@/lib/buildings";
import { countActiveExtinguishersForCustomer } from "@/lib/extinguisherOwnership";

export async function GET(_req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  const auth = await requireCustomersSession();
  if (auth.error || !auth.session) return auth.error;
  await getSession();
  const { customerId } = await params;

  const foreign = await prisma.customer.findFirst({
    where: { id: customerId },
    select: { companyId: true },
  });
  if (!foreign) return NextResponse.json({ error: "Upravitelj nije pronađen." }, { status: 404 });
  if (foreign.companyId !== auth.session.companyId) {
    return NextResponse.json({ error: "Nemate ovlasti." }, { status: 403 });
  }

  try {
    const detail = await getBuildingManagerDetail(auth.session.companyId, customerId);
    const activeExtinguisherCount = await countActiveExtinguishersForCustomer(auth.session.companyId, customerId);
    return NextResponse.json({
      manager: {
        customerId: detail.profile.customerId,
        name: detail.profile.customer.name,
        oib: detail.profile.customer.oib,
        email: detail.profile.customer.email,
        invoiceSuggestion: detail.profile.invoiceSuggestion,
      },
      buildings: detail.active.map((row) => row.building),
      history: detail.history,
      workOrders: detail.workOrders,
      activeExtinguisherCount,
    });
  } catch (error) {
    return buildingErrorResponse(error) ?? NextResponse.json({ error: "Greška." }, { status: 500 });
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  const auth = await requireCustomersSession();
  if (auth.error || !auth.session) return auth.error;
  await getSession();
  const { customerId } = await params;
  const form = await req.formData();
  try {
    await ensureBuildingManagerProfile(prisma, auth.session.companyId, customerId, {
      invoiceSuggestion: parseInvoiceSuggestion(String(form.get("invoiceSuggestion") ?? "")),
      deliveryEmails: String(form.get("deliveryEmails") ?? "").trim() || null,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return buildingErrorResponse(error) ?? NextResponse.json({ error: "Greška." }, { status: 500 });
  }
}
