import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buildingErrorResponse, requireCustomersSession } from "@/lib/buildingApi";
import { listBuildingManagers, resolveOrCreateManager } from "@/lib/buildings";
import { isBuildingError } from "@/lib/buildingErrors";
import { redirectRelative } from "@/lib/httpRedirect";

export async function GET(req: Request) {
  const auth = await requireCustomersSession();
  if (auth.error || !auth.session) return auth.error;
  const { searchParams } = new URL(req.url);
  const items = await listBuildingManagers(auth.session.companyId, searchParams.get("q") ?? undefined);
  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const auth = await requireCustomersSession();
  if (auth.error || !auth.session) return auth.error;

  const contentType = req.headers.get("content-type") ?? "";
  let input: Record<string, string> = {};
  if (contentType.includes("application/json")) {
    input = (await req.json().catch(() => ({}))) as Record<string, string>;
  } else {
    const form = await req.formData();
    for (const [key, value] of form.entries()) input[key] = String(value ?? "");
  }

  try {
    const result = await prisma.$transaction((tx) =>
      resolveOrCreateManager(tx, auth.session!.companyId, {
        customerId: input.customerId,
        name: input.name,
        category: input.category || "MANAGER",
        shortName: input.shortName,
        oib: input.oib,
        street: input.street,
        postalCode: input.postalCode,
        city: input.city,
        email: input.email,
        invoiceSuggestion: input.invoiceSuggestion,
        deliveryEmails: input.deliveryEmails,
      }),
    );
    const wantsJson = (req.headers.get("accept") ?? "").includes("application/json");
    if (!wantsJson && !contentType.includes("application/json")) {
      return redirectRelative(`/customers?managerSettings=${encodeURIComponent(result.customer.id)}`, 303);
    }
    return NextResponse.json({ ok: true, customerId: result.customer.id, created: result.created });
  } catch (error) {
    const mapped = buildingErrorResponse(error);
    if (mapped) return mapped;
    if (isBuildingError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
