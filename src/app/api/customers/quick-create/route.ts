import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { CustomerIdentityError } from "@/lib/customerIdentity";
import {
  createTenantCustomer,
  customerWriteErrorBody,
  customerWriteErrorStatus,
  writeOptionsFromBody,
} from "@/lib/customerWrite";
import { customerCreateSchema } from "@/schemas/customer";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });

  const raw = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!raw) return NextResponse.json({ error: "Neispravan payload." }, { status: 400 });

  const parsed = customerCreateSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Neispravan payload." }, { status: 400 });
  }
  const body = parsed.data;
  if (!body.category && !body.type) {
    return NextResponse.json({ error: "Odaberi kategoriju kupca." }, { status: 400 });
  }

  try {
    const customer = await createTenantCustomer(
      prisma,
      session.companyId,
      {
        type: body.type,
        category: body.category,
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
        allowIncomplete: body.allowIncomplete,
      },
      {
        ...writeOptionsFromBody(raw),
        actorAccountUserId: session.accountUserId,
        operation: "customers.quick-create",
      },
    );
    return NextResponse.json({ customer }, { status: 201 });
  } catch (e: unknown) {
    const errorBody = customerWriteErrorBody(e);
    const status = customerWriteErrorStatus(e);
    if (errorBody && status) return NextResponse.json(errorBody, { status });
    if (e instanceof CustomerIdentityError) {
      return NextResponse.json({ error: e.message }, { status: e.message.includes("već postoji") ? 409 : 400 });
    }
    return NextResponse.json({ error: "Greška kod brzog kreiranja kupca." }, { status: 500 });
  }
}
