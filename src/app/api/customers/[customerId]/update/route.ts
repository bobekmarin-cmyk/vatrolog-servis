import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { redirectRelative } from "@/lib/httpRedirect";
import { CustomerIdentityError, parseCustomerKind } from "@/lib/customerIdentity";
import { parseCustomerCategory } from "@/lib/customerCategory";
import {
  customerWriteErrorBody,
  customerWriteErrorStatus,
  updateTenantCustomerIdentity,
  writeOptionsFromForm,
} from "@/lib/customerWrite";

function wantsJson(req: Request) {
  return (req.headers.get("accept") ?? "").includes("application/json");
}

function redirectWithError(customerId: string, msg: string) {
  return redirectRelative(`/customers/${customerId}?error=${encodeURIComponent(msg)}`, 303);
}

function redirectWithSuccess(customerId: string) {
  return redirectRelative(`/customers/${customerId}?success=1`, 303);
}

export async function POST(req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });

  const { customerId } = await params;
  if (!customerId) return NextResponse.json({ error: "Nedostaje customerId." }, { status: 400 });

  const form = await req.formData();
  const json = wantsJson(req);

  const name = String(form.get("name") ?? "").trim();
  const shortNameRaw = String(form.get("shortName") ?? "").trim();
  const street = String(form.get("street") ?? "").trim();
  const postalCode = String(form.get("postalCode") ?? "").trim();
  const city = String(form.get("city") ?? "").trim();
  const contactPerson = String(form.get("contactPerson") ?? "").trim();
  const phone = String(form.get("phone") ?? "").trim();
  const email = String(form.get("email") ?? "").trim();
  const note = String(form.get("note") ?? "").trim();
  const autoNotify = form.get("autoNotify") === "on" || form.get("autoNotify") === "true";

  function parsePct(field: string): number | null | undefined {
    const raw = String(form.get(field) ?? "").trim().replace(",", ".");
    if (raw === "") return null;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > 100) return undefined;
    return n;
  }
  const discountServicesPct = parsePct("discountServicesPct");
  const discountLabelsPct = parsePct("discountLabelsPct");
  const discountPartsPct = parsePct("discountPartsPct");
  if (discountServicesPct === undefined || discountLabelsPct === undefined || discountPartsPct === undefined) {
    if (json) return NextResponse.json({ error: "Rabat mora biti broj između 0 i 100." }, { status: 400 });
    return redirectWithError(customerId, "Rabat mora biti broj između 0 i 100.");
  }

  const existing = await prisma.customer.findFirst({
    where: { id: customerId, companyId: session.companyId, deletedAt: null },
    select: { id: true, type: true, oib: true, category: true },
  });
  if (!existing) {
    if (json) return NextResponse.json({ error: "Kupac ne postoji." }, { status: 404 });
    return redirectWithError(customerId, "Kupac ne postoji.");
  }

  const category = parseCustomerCategory(String(form.get("category") ?? ""));
  const type = parseCustomerKind(String(form.get("type") ?? existing.type)) ?? existing.type;

  try {
    await prisma.$transaction(async (tx) => {
      await updateTenantCustomerIdentity(
        tx,
        session.companyId,
        customerId,
        {
          type,
          category,
          name,
          firstName: String(form.get("firstName") ?? ""),
          lastName: String(form.get("lastName") ?? ""),
          shortName: shortNameRaw,
          oib: String(form.get("oib") ?? ""),
          existingOib: existing.oib,
          existingCategory: existing.category,
          street,
          postalCode,
          city,
          contactPerson,
          phone,
          email,
          allowIncomplete: String(form.get("allowIncomplete") ?? ""),
        },
        {
          ...writeOptionsFromForm(form),
          actorAccountUserId: session.accountUserId,
          operation: "customers.update",
        },
      );

      await tx.customer.update({
        where: { id: customerId },
        data: {
          contactPerson: contactPerson || null,
          phone: phone || null,
          note: note || null,
          autoNotify,
          discountServicesPct,
          discountLabelsPct,
          discountPartsPct,
        },
      });
    });

    if (json) return NextResponse.json({ ok: true, redirectTo: `/customers/${customerId}?success=1` });
    return redirectWithSuccess(customerId);
  } catch (e: unknown) {
    const body = customerWriteErrorBody(e);
    const status = customerWriteErrorStatus(e);
    if (json && body && status) return NextResponse.json(body, { status });
    if (e instanceof CustomerIdentityError) {
      return redirectWithError(customerId, e.message);
    }
    if (body) return redirectWithError(customerId, body.error);
    return redirectWithError(customerId, "Greška kod spremanja kupca.");
  }
}
