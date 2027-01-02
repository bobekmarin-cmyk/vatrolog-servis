import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { searchCustomersForPicker } from "@/lib/customerPickerSearch";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ items: [], buildingGroups: [] }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();
  const oib = (searchParams.get("oib") ?? "").trim();
  const buildingPage = Math.max(1, Number.parseInt(searchParams.get("buildingPage") ?? "1", 10) || 1);
  const buildingPageSize = Math.max(1, Number.parseInt(searchParams.get("buildingPageSize") ?? "20", 10) || 20);

  const result = await searchCustomersForPicker(session.companyId, {
    q,
    oib,
    buildingPage,
    buildingPageSize,
  });
  return NextResponse.json(result);
}
