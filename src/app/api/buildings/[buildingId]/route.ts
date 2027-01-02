import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { buildingErrorResponse } from "@/lib/buildingApi";
import {
  buildingInputFromForm,
  getActiveManagement,
  loadBuildingForTenant,
  refuseDeleteUsedBuilding,
  suggestedInvoiceSource,
  suggestInvoiceTo,
  updateBuildingDetails,
} from "@/lib/buildings";

export async function GET(_req: Request, { params }: { params: Promise<{ buildingId: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });
  const { buildingId } = await params;
  try {
    await loadBuildingForTenant(prisma, session.companyId, buildingId);
    const management = await getActiveManagement(prisma, session.companyId, buildingId);
    if (!management) return NextResponse.json({ error: "Zgrada nema aktivnog upravitelja." }, { status: 409 });
    const profile = await prisma.buildingManager.findFirst({
      where: { companyId: session.companyId, customerId: management.managerCustomerId },
      select: { invoiceSuggestion: true },
    });
    return NextResponse.json({
      building: {
        id: management.building.id,
        name: management.building.name,
        address: management.building.address,
        city: management.building.city,
        oib: management.building.oib,
      },
      manager: {
        id: management.manager.id,
        name: management.manager.name,
        shortName: management.manager.shortName,
        oib: management.manager.oib,
      },
      invoiceSuggestion: profile?.invoiceSuggestion ?? null,
      buildingInvoiceTo: management.building.invoiceTo ?? null,
      suggestedInvoiceTo: suggestInvoiceTo({
        buildingInvoiceTo: management.building.invoiceTo ?? null,
        suggestion: profile?.invoiceSuggestion ?? null,
        buildingOib: management.building.oib,
      }),
      suggestedInvoiceSource: suggestedInvoiceSource({
        buildingInvoiceTo: management.building.invoiceTo ?? null,
        suggestion: profile?.invoiceSuggestion ?? null,
        buildingOib: management.building.oib,
      }),
    });
  } catch (error) {
    return buildingErrorResponse(error) ?? NextResponse.json({ error: "Greška." }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ buildingId: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });
  const { buildingId } = await params;
  const form = await req.formData();
  try {
    const building = await updateBuildingDetails(
      prisma,
      session.companyId,
      buildingId,
      buildingInputFromForm(form, ""),
    );
    return NextResponse.json({ building });
  } catch (error) {
    return buildingErrorResponse(error) ?? NextResponse.json({ error: "Greška." }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ buildingId: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });
  const { buildingId } = await params;
  try {
    await refuseDeleteUsedBuilding(session.companyId, buildingId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return buildingErrorResponse(error) ?? NextResponse.json({ error: "Greška." }, { status: 500 });
  }
}
