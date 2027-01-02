import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { isValidCroatianOib } from "@/schemas/common";
import { presentOib } from "@/lib/customerIdentity";
import { findCustomersByPresentOib } from "@/lib/customerDuplicates";
import { searchPickerCustomers } from "@/lib/customerPickerSearch";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const oib = presentOib(searchParams.get("oib"));
  const excludeCustomerId = String(searchParams.get("excludeCustomerId") ?? "").trim();

  if (!oib || !isValidCroatianOib(oib)) {
    return NextResponse.json({ error: "OIB nije valjan." }, { status: 400 });
  }

  const matches = await findCustomersByPresentOib(
    prisma,
    session.companyId,
    oib,
    excludeCustomerId || undefined,
  );
  const local = await searchPickerCustomers({ companyId: session.companyId, oib });
  const existingCustomers = local.items.filter((item) => item.id !== excludeCustomerId);
  const buildingGroups = local.buildingGroups;
  const taken = matches.length > 0 || buildingGroups.length > 0;

  return NextResponse.json({
    available: !taken,
    matches,
    existingCustomer: matches[0] ?? existingCustomers[0] ?? null,
    existingCustomers,
    buildingGroups,
  });
}
