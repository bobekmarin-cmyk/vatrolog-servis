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

  const existing = await prisma.customer.findFirst({
    where: { id: customerId, companyId: session.companyId, deletedAt: null },
    select: {
      id: true,
      type: true,
      oib: true,
      category: true,
      name: true,
      shortName: true,
      street: true,
      postalCode: true,
      city: true,
      contactPerson: true,
      phone: true,
      email: true,
      note: true,
      autoNotify: true,
      discountServicesPct: true,
      discountLabelsPct: true,
      discountPartsPct: true,
    },
  });
  if (!existing) {
    if (json) return NextResponse.json({ error: "Kupac ne postoji." }, { status: 404 });
    return redirectWithError(customerId, "Kupac ne postoji.");
  }

  const readOrKeep = (field: string, fallback: string | null | undefined) =>
    form.has(field) ? String(form.get(field) ?? "").trim() : String(fallback ?? "").trim();

  const name = readOrKeep("name", existing.name);
  const shortNameRaw = readOrKeep("shortName", existing.shortName);
  const street = readOrKeep("street", existing.street);
  const postalCode = readOrKeep("postalCode", existing.postalCode);
  const city = readOrKeep("city", existing.city);
  const contactPerson = readOrKeep("contactPerson", existing.contactPerson);
  const phone = readOrKeep("phone", existing.phone);
  const email = readOrKeep("email", existing.email);
  const note = readOrKeep("note", existing.note);
  const autoNotify = form.has("autoNotify") || form.has("note")
    ? form.get("autoNotify") === "on" || form.get("autoNotify") === "true"
    : existing.autoNotify;

  function parsePct(field: string, fallback: unknown): number | null | undefined {
    if (!form.has(field)) {
      if (fallback == null || fallback === "") return null;
      const kept = Number(fallback);
      return Number.isFinite(kept) ? kept : null;
    }
    const raw = String(form.get(field) ?? "").trim().replace(",", ".");
    if (raw === "") return null;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > 100) return undefined;
    return n;
  }
  const discountServicesPct = parsePct("discountServicesPct", existing.discountServicesPct);
  const discountLabelsPct = parsePct("discountLabelsPct", existing.discountLabelsPct);
  const discountPartsPct = parsePct("discountPartsPct", existing.discountPartsPct);
  if (discountServicesPct === undefined || discountLabelsPct === undefined || discountPartsPct === undefined) {
    if (json) return NextResponse.json({ error: "Rabat mora biti broj između 0 i 100." }, { status: 400 });
    return redirectWithError(customerId, "Rabat mora biti broj između 0 i 100.");
  }

  const category = parseCustomerCategory(String(form.get("category") ?? ""));
  const type = parseCustomerKind(String(form.get("type") ?? existing.type)) ?? existing.type;
  const categoryConfirmed = String(form.get("categoryConfirmed") ?? "") === "1" || Boolean(category);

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
          allowIncomplete: String(form.get("allowIncomplete") ?? "1"),
        },
        {
          ...writeOptionsFromForm(form),
          allowIncomplete: true,
          categoryConfirmed,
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
