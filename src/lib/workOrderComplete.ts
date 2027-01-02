import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseInvoiceTo, updateBuildingDetails } from "@/lib/buildings";
import { parseCustomerCategory } from "@/lib/customerCategory";
import { presentOib, splitPersonName } from "@/lib/customerIdentity";
import { updateTenantCustomerIdentity } from "@/lib/customerWrite";
import { assessWorkOrderCompleteness, loadWorkOrderParty } from "@/lib/workOrderParty";

type Db = Prisma.TransactionClient | typeof prisma;

export class WorkOrderCompleteError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "WorkOrderCompleteError";
    this.status = status;
  }
}

function formText(form: FormData, ...keys: string[]): string {
  for (const key of keys) {
    if (form.has(key)) return String(form.get(key) ?? "").trim();
  }
  return "";
}

function hasAny(form: FormData, ...keys: string[]): boolean {
  return keys.some((key) => form.has(key));
}

/**
 * Parcijalna dopuna s naloga. Ne dira kontakte, rabate, napomene ni postavke kartice.
 * Zaključani OIB ostaje. Kategorija se potvrđuje samo izričitim izborom.
 */
export async function completeWorkOrderPartyFromForm(
  db: Db,
  input: {
    companyId: string;
    workOrderId: string;
    actorAccountUserId?: string | null;
    form: FormData;
  },
) {
  const order = await loadWorkOrderParty(db, input.companyId, input.workOrderId);
  if (!order) throw new WorkOrderCompleteError("Nalog nije pronađen.", 404);
  if (order.status === "LOCKED") throw new WorkOrderCompleteError("Nalog je zaključan.", 409);

  const manager = order.management?.manager ?? order.customer;
  const requestedCategory = parseCustomerCategory(formText(input.form, "category", "managerCategory"));
  if (order.buildingId && requestedCategory === "PERSON") {
    throw new WorkOrderCompleteError("Upravitelj mora biti pravni ili javni subjekt.");
  }

  const lockedOib = presentOib(manager.oib);
  const incomingOib = presentOib(formText(input.form, "oib", "managerOib"));
  if (lockedOib && incomingOib && incomingOib !== lockedOib) {
    throw new WorkOrderCompleteError("OIB se ne može mijenjati.");
  }

  const nextName = hasAny(input.form, "name", "managerName", "firstName", "lastName")
    ? formText(input.form, "name", "managerName") ||
      [formText(input.form, "firstName"), formText(input.form, "lastName")].filter(Boolean).join(" ")
    : manager.name;
  const person = splitPersonName(nextName);

  const run = async (tx: Prisma.TransactionClient) => {
    const current = await loadWorkOrderParty(tx, input.companyId, input.workOrderId);
    if (!current) throw new WorkOrderCompleteError("Nalog nije pronađen.", 404);
    if (current.status === "LOCKED") throw new WorkOrderCompleteError("Nalog je zaključan.", 409);

    if (current.buildingId && current.building) {
      await updateBuildingDetails(tx, input.companyId, current.buildingId, {
        name: hasAny(input.form, "buildingName") ? formText(input.form, "buildingName") : current.building.name,
        street: hasAny(input.form, "buildingStreet") ? formText(input.form, "buildingStreet") : current.building.street,
        postalCode: hasAny(input.form, "buildingPostalCode")
          ? formText(input.form, "buildingPostalCode")
          : current.building.postalCode,
        city: hasAny(input.form, "buildingCity") ? formText(input.form, "buildingCity") : current.building.city,
        oib: hasAny(input.form, "buildingOib") ? formText(input.form, "buildingOib") : current.building.oib,
        representativeName: current.building.representativeName,
        representativePhone: current.building.representativePhone,
        representativeEmail: current.building.representativeEmail,
      });
      const invoiceTo = parseInvoiceTo(formText(input.form, "invoiceTo"));
      if (invoiceTo) {
        await tx.workOrder.update({
          where: { id: current.id },
          data: { invoiceTo },
        });
      }
    }

    const party = current.management?.manager ?? current.customer;
    await updateTenantCustomerIdentity(
      tx,
      input.companyId,
      party.id,
      {
        category: requestedCategory ?? party.category ?? null,
        type: requestedCategory ? undefined : party.type,
        name: nextName || party.name,
        firstName: formText(input.form, "firstName") || person.firstName,
        lastName: formText(input.form, "lastName") || person.lastName,
        shortName: party.shortName,
        oib: lockedOib ?? incomingOib ?? "",
        street: hasAny(input.form, "street", "managerStreet")
          ? formText(input.form, "street", "managerStreet")
          : party.street,
        postalCode: hasAny(input.form, "postalCode", "managerPostalCode")
          ? formText(input.form, "postalCode", "managerPostalCode")
          : party.postalCode,
        city: hasAny(input.form, "city", "managerCity") ? formText(input.form, "city", "managerCity") : party.city,
        contactPerson: party.contactPerson,
        phone: party.phone,
        email: party.email,
        existingOib: party.oib,
        existingCategory: party.category,
        allowIncomplete: true,
      },
      {
        allowIncomplete: true,
        categoryConfirmed: Boolean(requestedCategory),
        actorAccountUserId: input.actorAccountUserId,
        operation: "work-orders.complete",
        requestKey: formText(input.form, "requestKey") || null,
      },
    );
  };

  if ("$transaction" in db && typeof db.$transaction === "function") {
    await db.$transaction((tx) => run(tx));
  } else {
    await run(db as Prisma.TransactionClient);
  }

  const after = await loadWorkOrderParty(db, input.companyId, input.workOrderId);
  if (!after) throw new WorkOrderCompleteError("Nalog nije pronađen.", 404);
  const completeness = assessWorkOrderCompleteness(after, true);
  return {
    ok: true as const,
    complete: completeness.complete,
    missing: completeness.missing,
  };
}
