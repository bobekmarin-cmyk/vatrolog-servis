import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { buildingErrorResponse, requireCustomersSession } from "@/lib/buildingApi";
import { previewBuildingTransfer } from "@/lib/buildings";

export async function GET(req: Request, { params }: { params: Promise<{ buildingId: string }> }) {
  const auth = await requireCustomersSession();
  if (auth.error || !auth.session) return auth.error;
  await getSession();
  const { buildingId } = await params;
  const toManagerId = new URL(req.url).searchParams.get("toCustomerId");
  try {
    const preview = await previewBuildingTransfer(auth.session.companyId, buildingId, toManagerId);
    return NextResponse.json(preview);
  } catch (error) {
    return buildingErrorResponse(error) ?? NextResponse.json({ error: "Greška." }, { status: 500 });
  }
}
