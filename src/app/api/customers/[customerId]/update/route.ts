import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { redirectRelative } from "@/lib/httpRedirect";
import { CustomerIdentityError, parseCustomerKind } from "@/lib/customerIdentity";
import { updateTenantCustomerIdentity } from "@/lib/customerWrite";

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
    return redirectWithError(customerId, "Rabat mora biti broj između 0 i 100.");
  }

  const existing = await prisma.customer.findFirst({
    where: { id: customerId, companyId: session.companyId },
    select: { id: true, type: true, oib: true },
  });
  if (!existing) return redirectWithError(customerId, "Kupac ne postoji.");

  const type = parseCustomerKind(String(form.get("type") ?? existing.type)) ?? existing.type;

  try {
    const identity = await updateTenantCustomerIdentity(prisma, session.companyId, customerId, {
      type,
      name,
      firstName: String(form.get("firstName") ?? ""),
      lastName: String(form.get("lastName") ?? ""),
      shortName: shortNameRaw,
      oib: String(form.get("oib") ?? ""),
      existingOib: existing.oib,
      street,
      postalCode,
      city,
      contactPerson,
      phone,
      email,
    });

    await prisma.customer.update({
      where: { id: customerId },
      data: {
        type: identity.type,
        name: identity.name,
        shortName: identity.shortName,
        oib: identity.oib,
        street: identity.street,
        postalCode: identity.postalCode,
        city: identity.city,
        address: identity.address,
        contactPerson: contactPerson || null,
        phone: phone || null,
        email: identity.email,
        note: note || null,
        autoNotify,
        discountServicesPct,
        discountLabelsPct,
        discountPartsPct,
      },
    });

    return redirectWithSuccess(customerId);
  } catch (e: unknown) {
    if (e instanceof CustomerIdentityError) {
      return redirectWithError(customerId, e.message);
    }
    if (e && typeof e === "object" && "code" in e && (e as { code: string }).code === "P2002") {
      return redirectWithError(customerId, "Kupac s tim OIB-om već postoji.");
    }
    return redirectWithError(customerId, "Greška kod spremanja kupca.");
  }
}

