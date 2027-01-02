import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buildingErrorResponse, requireCustomersSession } from "@/lib/buildingApi";
import { buildingInputFromForm, createBuildingWithManager, resolveOrCreateManager } from "@/lib/buildings";
import { redirectRelative } from "@/lib/httpRedirect";

export async function GET(req: Request) {
  const auth = await requireCustomersSession();
  if (auth.error || !auth.session) return auth.error;
  const { searchParams } = new URL(req.url);
  const managerId = (searchParams.get("managerId") ?? "").trim();
  const q = (searchParams.get("q") ?? "").trim();

  const rows = await prisma.buildingManagement.findMany({
    where: {
      companyId: auth.session.companyId,
      endedAt: null,
      building: {
        deletedAt: null,
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { address: { contains: q, mode: "insensitive" } },
                { city: { contains: q, mode: "insensitive" } },
                { oib: { contains: q } },
              ],
            }
          : {}),
      },
      ...(managerId ? { managerCustomerId: managerId } : {}),
    },
    include: {
      building: true,
      manager: { select: { id: true, name: true, shortName: true, oib: true } },
    },
    orderBy: { building: { name: "asc" } },
  });

  return NextResponse.json({
    items: rows.map((row) => ({
      ...row.building,
      managerId: row.manager.id,
      managerName: row.manager.shortName ?? row.manager.name,
      managerOib: row.manager.oib,
    })),
  });
}

export async function POST(req: Request) {
  const auth = await requireCustomersSession();
  if (auth.error || !auth.session) return auth.error;
  const form = await req.formData();
  try {
    const created = await prisma.$transaction(async (tx) => {
      const manager = await resolveOrCreateManager(tx, auth.session!.companyId, {
        customerId: String(form.get("managerCustomerId") ?? form.get("customerId") ?? "").trim() || null,
        name: String(form.get("managerName") ?? "").trim() || null,
        category: String(form.get("managerCategory") ?? "MANAGER").trim() || "MANAGER",
        oib: String(form.get("managerOib") ?? "").trim() || null,
        street: String(form.get("managerStreet") ?? "").trim() || null,
        postalCode: String(form.get("managerPostalCode") ?? "").trim() || null,
        city: String(form.get("managerCity") ?? "").trim() || null,
      });
      return createBuildingWithManager(tx, auth.session!.companyId, manager.customer.id, buildingInputFromForm(form));
    });
    const wantsJson = (req.headers.get("accept") ?? "").includes("application/json");
    const managerId = String(form.get("managerCustomerId") ?? form.get("customerId") ?? "").trim();
    if (!wantsJson) {
      return redirectRelative(
        `/customers?managerSettings=${encodeURIComponent(managerId || created.management.managerCustomerId)}`,
        303,
      );
    }
    return NextResponse.json({ ok: true, buildingId: created.building.id, managementId: created.management.id });
  } catch (error) {
    return buildingErrorResponse(error) ?? NextResponse.json({ error: "Greška." }, { status: 500 });
  }
}
