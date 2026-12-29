import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { CustomerIdentityError, parseCustomerKind } from "@/lib/customerIdentity";
import { createTenantCustomer } from "@/lib/customerWrite";

type QuickCreateBody = {
  type?: string;
  oib?: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  shortName?: string;
  street?: string;
  postalCode?: string;
  city?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
};

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });

  const body = (await req.json().catch(() => null)) as QuickCreateBody | null;
  if (!body) return NextResponse.json({ error: "Neispravan payload." }, { status: 400 });

  const type = parseCustomerKind(body.type);
  if (!type) {
    return NextResponse.json({ error: "Odaberi vrstu kupca." }, { status: 400 });
  }

  try {
    const customer = await createTenantCustomer(prisma, session.companyId, {
      type,
      name: body.name,
      firstName: body.firstName,
      lastName: body.lastName,
      shortName: body.shortName,
      oib: body.oib,
      street: body.street,
      postalCode: body.postalCode,
      city: body.city,
      contactPerson: body.contactPerson,
      phone: body.phone,
      email: body.email,
    });
    return NextResponse.json({ customer }, { status: 201 });
  } catch (e: unknown) {
    if (e instanceof CustomerIdentityError) {
      return NextResponse.json({ error: e.message }, { status: e.message.includes("već postoji") ? 409 : 400 });
    }
    if (e && typeof e === "object" && "code" in e && (e as { code: string }).code === "P2002") {
      return NextResponse.json({ error: "Kupac s tim OIB-om već postoji." }, { status: 409 });
    }
    return NextResponse.json({ error: "Greška kod brzog kreiranja kupca." }, { status: 500 });
  }
}
