import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { isValidCroatianOib } from "@/schemas/common";
import { presentOib } from "@/lib/customerIdentity";
import { findCustomersByPresentOib } from "@/lib/customerDuplicates";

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

  return NextResponse.json({
    available: matches.length === 0,
    matches,
    existingCustomer: matches[0] ?? null,
  });
}
