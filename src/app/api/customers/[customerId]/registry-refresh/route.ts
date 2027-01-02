import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import {
  applyRefreshProposal,
  knownRefreshSource,
  loadRegistryRefreshProposal,
  REFRESHABLE_FIELDS,
  type RefreshableField,
} from "@/lib/customerRegistryRefresh";

async function loadCustomer(companyId: string, customerId: string) {
  return prisma.customer.findFirst({
    where: { id: customerId, companyId, deletedAt: null },
    select: {
      id: true,
      type: true,
      dataSource: true,
      sourceRecordKey: true,
      oib: true,
      name: true,
      shortName: true,
      street: true,
      postalCode: true,
      city: true,
      updatedAt: true,
      categoryManuallySet: true,
    },
  });
}

export async function GET(_req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });
  const { customerId } = await params;
  const customer = await loadCustomer(session.companyId, customerId);
  if (!customer) return NextResponse.json({ error: "Kupac ne postoji." }, { status: 404 });
  if (customer.type === "PERSON" || !knownRefreshSource(customer.dataSource)) {
    return NextResponse.json({ available: false });
  }
  const proposal = await loadRegistryRefreshProposal(customer);
  if (proposal.kind === "unavailable") {
    return NextResponse.json({ available: true, error: proposal.error }, { status: 503 });
  }
  return NextResponse.json({
    available: true,
    updatedAt: customer.updatedAt.toISOString(),
    diffs: proposal.kind === "ready" ? proposal.diffs : [],
    proposed: proposal.kind === "ready" ? proposal.proposed : {},
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });
  const { customerId } = await params;
  const body = await req.json().catch(() => null) as { updatedAt?: string; proposed?: Record<string, string> } | null;
  const customer = await loadCustomer(session.companyId, customerId);
  if (!customer) return NextResponse.json({ error: "Kupac ne postoji." }, { status: 404 });
  if (customer.type === "PERSON" || !knownRefreshSource(customer.dataSource)) {
    return NextResponse.json({ error: "Osvježavanje nije dostupno za ovu karticu." }, { status: 400 });
  }
  if (!body?.updatedAt || customer.updatedAt.toISOString() !== body.updatedAt) {
    return NextResponse.json({ error: "Kartica je u međuvremenu uređena. Osvježi prikaz i pokušaj ponovno." }, { status: 409 });
  }

  const proposed: Partial<Record<RefreshableField, string>> = {};
  for (const field of REFRESHABLE_FIELDS) {
    const value = String(body.proposed?.[field] ?? "").trim();
    if (value) proposed[field] = value;
  }
  const next = applyRefreshProposal(customer, proposed);
  await prisma.customer.update({
    where: { id: customer.id },
    data: {
      name: next.name,
      shortName: next.shortName,
      street: next.street,
      postalCode: next.postalCode,
      city: next.city,
      address: next.address,
      lastVerifiedAt: new Date(),
    },
  });
  return NextResponse.json({ ok: true });
}
