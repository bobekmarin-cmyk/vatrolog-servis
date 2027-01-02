import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { buildingErrorResponse, requireCustomersSession } from "@/lib/buildingApi";
import { previewBuildingTransfer, transferBuildingManager } from "@/lib/buildings";

export async function POST(req: Request, { params }: { params: Promise<{ buildingId: string }> }) {
  const auth = await requireCustomersSession();
  if (auth.error || !auth.session) return auth.error;
  await getSession();
  const { buildingId } = await params;
  const form = await req.formData();
  const toCustomerId = String(form.get("toCustomerId") ?? "").trim();
  const confirm = String(form.get("confirm") ?? "").trim() === "1";

  try {
    const preview = await previewBuildingTransfer(auth.session.companyId, buildingId, toCustomerId);
    if (!confirm) {
      return NextResponse.json({ error: "Potvrdite prijenos nakon pregleda brojeva.", preview }, { status: 409 });
    }
    const result = await transferBuildingManager(auth.session.companyId, buildingId, toCustomerId);
    return NextResponse.json({ ok: true, preview, result });
  } catch (error) {
    return buildingErrorResponse(error) ?? NextResponse.json({ error: "Greška." }, { status: 500 });
  }
}
