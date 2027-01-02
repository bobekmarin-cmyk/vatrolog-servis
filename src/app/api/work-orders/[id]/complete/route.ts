import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { buildingErrorResponse } from "@/lib/buildingApi";
import { parseInvoiceTo, updateBuildingDetails } from "@/lib/buildings";
import { CustomerIdentityError } from "@/lib/customerIdentity";
import { customerWriteErrorBody, customerWriteErrorStatus, updateTenantCustomerIdentity } from "@/lib/customerWrite";
import { loadWorkOrderParty } from "@/lib/workOrderParty";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });
  const { id } = await params;
  const form = await req.formData();

  const order = await loadWorkOrderParty(prisma, session.companyId, id);
  if (!order) return NextResponse.json({ error: "Nalog nije pronađen." }, { status: 404 });
  if (order.status === "LOCKED") {
    return NextResponse.json({ error: "Nalog je zaključan." }, { status: 409 });
  }

  try {
    await prisma.$transaction(async (tx) => {
      if (order.buildingId) {
        await updateBuildingDetails(tx, session.companyId, order.buildingId, {
          name: String(form.get("buildingName") ?? ""),
          street: String(form.get("buildingStreet") ?? ""),
          postalCode: String(form.get("buildingPostalCode") ?? ""),
          city: String(form.get("buildingCity") ?? ""),
          oib: String(form.get("buildingOib") ?? ""),
          representativeName: String(form.get("representativeName") ?? ""),
          representativePhone: String(form.get("representativePhone") ?? ""),
          representativeEmail: String(form.get("representativeEmail") ?? ""),
        });
        const invoiceTo = parseInvoiceTo(String(form.get("invoiceTo") ?? ""));
        if (invoiceTo) {
          await tx.workOrder.update({
            where: { id: order.id },
            data: { invoiceTo },
          });
        }
      }

      const manager = order.management?.manager ?? order.customer;
      await updateTenantCustomerIdentity(
        tx,
        session.companyId,
        manager.id,
        {
          category: manager.category,
          type: manager.type,
          name: String(form.get("managerName") ?? manager.name),
          shortName: manager.shortName,
          oib: String(form.get("managerOib") ?? manager.oib ?? ""),
          street: String(form.get("managerStreet") ?? manager.street ?? ""),
          postalCode: String(form.get("managerPostalCode") ?? manager.postalCode ?? ""),
          city: String(form.get("managerCity") ?? manager.city ?? ""),
          contactPerson: manager.contactPerson,
          phone: manager.phone,
          email: String(form.get("managerEmail") ?? manager.email ?? ""),
          existingOib: manager.oib,
          existingCategory: manager.category,
          allowIncomplete: true,
        },
        { allowIncomplete: true, actorAccountUserId: session.accountUserId, operation: "work-orders.complete" },
      );
    });
    return NextResponse.json({ ok: true, returnTo: `/work-orders/${order.id}` });
  } catch (error) {
    const building = buildingErrorResponse(error);
    if (building) return building;
    const writeBody = customerWriteErrorBody(error);
    const writeStatus = customerWriteErrorStatus(error);
    if (writeBody && writeStatus) return NextResponse.json(writeBody, { status: writeStatus });
    if (error instanceof CustomerIdentityError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ error: "Dopuna nije spremljena." }, { status: 500 });
  }
}
