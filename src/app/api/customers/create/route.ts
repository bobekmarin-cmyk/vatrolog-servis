// src/app/api/customers/create/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { logAudit, extractAuditMeta } from "@/lib/auditLog";
import { redirectRelative } from "@/lib/httpRedirect";
import { CustomerIdentityError } from "@/lib/customerIdentity";
import { createTenantCustomer, identityFromForm } from "@/lib/customerWrite";
import { EmailListError, normalizeEmailList } from "@/lib/emailAddresses";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });

  const form = await req.formData();
  const autoNotify = form.get("autoNotify") === "on" || form.get("autoNotify") === "true";
  const from = String(form.get("from") ?? "").trim();

  const deptNames = (form.getAll("deptName") as unknown[]).map((x) => String(x ?? "").trim());
  const deptContactPeople = (form.getAll("deptContactPerson") as unknown[]).map((x) => String(x ?? "").trim());
  const deptPhones = (form.getAll("deptPhone") as unknown[]).map((x) => String(x ?? "").trim());
  const deptEmails = (form.getAll("deptEmail") as unknown[]).map((x) => String(x ?? "").trim());

  try {
    let createdId = "";
    let createdName = "";
    let createdOib: string | null = null;
    await prisma.$transaction(async (tx) => {
      const c = await createTenantCustomer(tx, session.companyId, identityFromForm(form), { autoNotify });
      createdId = c.id;
      createdName = c.name;
      createdOib = c.oib;

      const rows = deptNames
        .map((dn, idx) => ({
          name: dn,
          contactPerson: deptContactPeople[idx] ?? "",
          phone: deptPhones[idx] ?? "",
          email: deptEmails[idx] ?? "",
        }))
        .filter((r) => r.name.trim().length > 0);

      if (rows.length > 0) {
        await tx.customerDepartment.createMany({
          data: rows.map((r) => ({
            companyId: session.companyId,
            customerId: c.id,
            name: r.name,
            contactPerson: r.contactPerson.trim() ? r.contactPerson.trim() : null,
            phone: r.phone.trim() ? r.phone.trim() : null,
            email: normalizeEmailList(r.email),
          })),
          skipDuplicates: true,
        });
      }
    });

    const audit = extractAuditMeta(req);
    await logAudit({
      companyId: session.companyId,
      actorId: session.accountUserId,
      actorType: "ACCOUNT_USER",
      action: "customer.create",
      entity: "Customer",
      entityId: createdId,
      meta: { name: createdName, oib: createdOib },
      ip: audit.ip,
      userAgent: audit.userAgent,
    });

    if (from === "work-order-new") {
      return redirectRelative(`/work-orders/new?customerId=${encodeURIComponent(createdId)}&created=1`, 303);
    }

    return redirectRelative("/customers?created=1", 303);
  } catch (e: unknown) {
    if (e instanceof CustomerIdentityError || e instanceof EmailListError) {
      return NextResponse.json({ error: e.message }, { status: e.message.includes("već postoji") ? 409 : 400 });
    }
    if (e && typeof e === "object" && "code" in e && (e as { code: string }).code === "P2002") {
      return NextResponse.json({ error: "Kupac s tim OIB-om već postoji u tvrtki." }, { status: 409 });
    }
    return NextResponse.json({ error: "Greška kod kreiranja kupca." }, { status: 400 });
  }
}
