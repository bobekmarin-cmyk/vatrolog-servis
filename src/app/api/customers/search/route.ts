import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ items: [] }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();

  if (q.length < 2) {
    return NextResponse.json({ items: [] });
  }

  const tenant = { companyId: session.companyId, deletedAt: null };
  const select = {
    id: true, name: true, shortName: true, oib: true, type: true, address: true,
    street: true, postalCode: true, city: true, contactPerson: true, phone: true,
  };
  // An exact (short) name must not disappear behind the first 20 substring matches.
  const exact = await prisma.customer.findMany({
    where: {
      ...tenant,
      OR: [
        { name: { equals: q, mode: "insensitive" } },
        { shortName: { equals: q, mode: "insensitive" } },
      ],
    },
    orderBy: { name: "asc" },
    take: 20,
    select,
  });
  if (exact.length === 20) return NextResponse.json({ items: exact });
  const related = await prisma.customer.findMany({
    where: {
      ...tenant,
      id: { notIn: exact.map((item) => item.id) },
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { shortName: { contains: q, mode: "insensitive" } },
        { oib: { contains: q } },
        { contactPerson: { contains: q, mode: "insensitive" } },
        { phone: { contains: q } },
        { email: { contains: q, mode: "insensitive" } },
      ],
    },
    orderBy: { name: "asc" },
    take: 20 - exact.length,
    select,
  });

  return NextResponse.json({ items: [...exact, ...related] });
}
