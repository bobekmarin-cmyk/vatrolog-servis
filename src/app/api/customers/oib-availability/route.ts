import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { isValidCroatianOib } from "@/schemas/common";
import { presentOib } from "@/lib/customerIdentity";
import { findCustomerByPresentOib } from "@/lib/customerWrite";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const oib = presentOib(searchParams.get("oib"));
  const excludeCustomerId = String(searchParams.get("excludeCustomerId") ?? "").trim();

  if (!oib || !isValidCroatianOib(oib)) {
    return NextResponse.json({ error: "OIB nije valjan." }, { status: 400 });
  }

  const existing = await findCustomerByPresentOib(prisma, session.companyId, oib, excludeCustomerId);

  return NextResponse.json({
    available: !existing,
    existingCustomer: existing ?? null,
  });
}

