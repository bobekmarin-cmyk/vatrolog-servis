import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { emptyPickerSearch } from "@/lib/customerPickerContract";
import { searchPickerCustomers } from "@/lib/customerPickerSearch";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json(emptyPickerSearch(), { status: 401 });

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();
  const oib = (searchParams.get("oib") ?? "").trim();
  const buildingPage = Math.max(1, Number.parseInt(searchParams.get("buildingPage") ?? "1", 10) || 1);
  const buildingPageSize = Math.max(1, Number.parseInt(searchParams.get("buildingPageSize") ?? "20", 10) || 20);

  try {
    const payload = await searchPickerCustomers({
      companyId: session.companyId,
      q,
      oib,
      buildingPage,
      buildingPageSize,
    });
    return NextResponse.json(payload);
  } catch {
    return NextResponse.json({ error: "Ne mogu pretražiti kupce." }, { status: 500 });
  }
}
