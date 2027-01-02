import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { makeOrderNumber, ymKey } from "@/lib/numbers";
import { ReceiptDeliveryMode } from "@prisma/client";
import { parseOptionalReceiptDeliveryMode } from "@/lib/workOrderDeliveryMode";
import { apiErrorMessage } from "@/lib/apiErrors";
import { logAudit, extractAuditMeta } from "@/lib/auditLog";
import { CustomerIdentityError, presentOib } from "@/lib/customerIdentity";
import {
  createTenantCustomer,
  customerWriteErrorBody,
  customerWriteErrorStatus,
  identityFromForm,
  writeOptionsFromForm,
} from "@/lib/customerWrite";
import { ensureInitialPrimkaIssued } from "@/lib/primkaIssue";
import { isBuildingError } from "@/lib/buildingErrors";
import {
  buildingInputFromForm,
  managerInputFromForm,
  parseInvoiceTo,
  resolveBuildingOrderParties,
} from "@/lib/buildings";
import {
  parseWorkOrderCalendarDate,
  parseWorkOrderOptionalHeaderFields,
  WorkOrderHeaderFieldError,
} from "@/lib/workOrderHeaderFields";
import { resolveDesiredDueAt } from "@/lib/desiredCompletionDue";
import { readCompanyDesiredCompletionWorkingDays } from "@/lib/companyDesiredCompletionSettings";

import { redirectRelative } from "@/lib/httpRedirect";
function parseDate(value: string | null) {
  return parseWorkOrderCalendarDate(value);
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Niste prijavljeni." }, { status: 401 });
  const wantsJson = (req.headers.get("accept") ?? "").includes("application/json");

  const form = await req.formData();

  const customerIdRaw = String(form.get("customerId") ?? "").trim();
  const createCustomer = String(form.get("createCustomer") ?? "").trim() === "1";
  const departmentId = String(form.get("departmentId") ?? "").trim();
  const buildingIdRaw = String(form.get("buildingId") ?? "").trim();
  const invoiceToRaw = String(form.get("invoiceTo") ?? "").trim();
  const createManager = String(form.get("createManager") ?? "").trim() === "1";
  const createBuilding = String(form.get("createBuilding") ?? "").trim() === "1";
  const buildingFlow = Boolean(buildingIdRaw || createBuilding || createManager);
  const deliveryModeStr = String(form.get("deliveryMode") ?? "").trim();
  const serviceLocationId = String(form.get("serviceLocationId") ?? "").trim();
  const receivedAtStr = String(form.get("receivedAt") ?? "");
  const dueAtStr = String(form.get("dueAt") ?? "");
  const countStr = String(form.get("count") ?? form.get("baseReceivedQty") ?? form.get("receivedQty") ?? "");
  const note = String(form.get("note") ?? "").trim();

  let optionalHeader;
  try {
    optionalHeader = parseWorkOrderOptionalHeaderFields(form);
  } catch (e: unknown) {
    if (e instanceof WorkOrderHeaderFieldError) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    throw e;
  }

  if (!customerIdRaw && !createCustomer && !buildingFlow) {
    return NextResponse.json({ error: "Kupac je obavezan." }, { status: 400 });
  }
  if (buildingFlow && departmentId) {
    return NextResponse.json({ error: "Nalog zgrade ne koristi odjeljenje." }, { status: 400 });
  }
  if (createBuilding && !customerIdRaw && !createManager) {
    return NextResponse.json(
      { error: "Nalog zgrade zahtijeva upravitelja. Nema izmišljenog upravitelja." },
      { status: 400 },
    );
  }

  let newCustomerIdentity: ReturnType<typeof identityFromForm> | null = null;
  if (createCustomer && !buildingFlow) {
    try {
      newCustomerIdentity = identityFromForm(form, "newCustomer");
    } catch (e: unknown) {
      if (e instanceof CustomerIdentityError) {
        return NextResponse.json({ error: e.message }, { status: 400 });
      }
      throw e;
    }
  }
  if (!serviceLocationId) {
    return NextResponse.json({ error: "Servisna lokacija je obavezna." }, { status: 400 });
  }

  const receivedAt = parseDate(receivedAtStr);
  if (!receivedAt) {
    return NextResponse.json({ error: "Datum primitka je obavezan." }, { status: 400 });
  }

  const dueAt = resolveDesiredDueAt(
    receivedAt,
    dueAtStr,
    await readCompanyDesiredCompletionWorkingDays(session.companyId),
    parseDate,
  );
  if (dueAt.getTime() < receivedAt.getTime()) {
    return NextResponse.json(
      { error: "Datum završetka ne može biti prije datuma primitka." },
      { status: 400 },
    );
  }

  const count = Number(countStr);
  if (!Number.isFinite(count) || count < 0 || count > 500) {
    return NextResponse.json({ error: "Količina mora biti broj između 0 i 500." }, { status: 400 });
  }
  const countInt = Math.floor(count);

  let result: {
    workOrderId: string;
    orderNumber: string;
    deduplicated: boolean;
    deliveryModePersist: ReceiptDeliveryMode | null;
    createdCustomerId: string | null;
    customerId: string;
  };
  try {
    result = await prisma.$transaction(async (tx) => {
      const location = await tx.companyServiceLocation.findFirst({
        where: {
          id: serviceLocationId,
          companyId: session.companyId,
          active: true,
          accounts: { some: { role: "WORKSHOP", active: true } },
        },
        select: { id: true, kind: true },
      });
      if (!location) {
        throw new Error("SERVICE_LOCATION_INVALID");
      }

      if (session.role === "WORKSHOP") {
        if (!session.serviceLocationId) {
          throw new Error("WORKSHOP_NO_SERVICE_LOCATION");
        }
        if (location.id !== session.serviceLocationId) {
          throw new Error("SERVICE_LOCATION_FORBIDDEN");
        }
      }

      let deliveryModePersist: ReceiptDeliveryMode | null = null;
      if (location.kind === "STATIONARY") {
        const parsedMode = parseOptionalReceiptDeliveryMode(deliveryModeStr);
        if (!parsedMode.ok) {
          throw new Error("DELIVERY_MODE_INVALID");
        }
        deliveryModePersist = parsedMode.value;
      } else {
        deliveryModePersist = null;
      }

      let customerId = customerIdRaw;
      let createdCustomerId: string | null = null;
      let buildingId: string | null = null;
      let managementId: string | null = null;
      const invoiceTo = parseInvoiceTo(invoiceToRaw);

      if (buildingFlow) {
        const resolved = await resolveBuildingOrderParties(tx, session.companyId, {
          customerId: customerIdRaw || null,
          buildingId: buildingIdRaw || null,
          invoiceTo: invoiceToRaw,
          createManager,
          manager: managerInputFromForm(form),
          createBuilding,
          building: createBuilding ? buildingInputFromForm(form) : undefined,
        });
        customerId = resolved.customerId;
        buildingId = resolved.buildingId;
        managementId = resolved.managementId;
        createdCustomerId = resolved.createdCustomerId;
      } else if (!customerId && createCustomer && newCustomerIdentity) {
        const created = await createTenantCustomer(tx, session.companyId, newCustomerIdentity, {
          ...writeOptionsFromForm(form, "newCustomer"),
          actorAccountUserId: session.accountUserId,
          operation: "work-orders.create",
        });
        customerId = created.id;
        createdCustomerId = created.id;
      }

      const customer = await tx.customer.findFirst({
        where: { id: customerId, companyId: session.companyId, deletedAt: null },
        select: { id: true },
      });
      if (!customer) throw new Error("CUSTOMER_NOT_FOUND");

      if (!buildingId) {
        const deptCount = await tx.customerDepartment.count({
          where: { customerId, companyId: session.companyId },
        });

        if (deptCount > 0) {
          if (!departmentId) throw new Error("DEPARTMENT_REQUIRED");
          const okDept = await tx.customerDepartment.findFirst({
            where: { id: departmentId, customerId, companyId: session.companyId },
            select: { id: true },
          });
          if (!okDept) throw new Error("DEPARTMENT_NOT_FOUND");
        }
      }

      const dedupCutoff = new Date(Date.now() - 5_000);
      const recentDuplicate = await tx.workOrder.findFirst({
        where: {
          companyId: session.companyId,
          customerId,
          departmentId: buildingId ? null : departmentId || null,
          buildingId,
          deliveryMode: deliveryModePersist,
          serviceLocationId: location.id,
          receivedQty: Math.floor(count),
          receivedAt,
          contractNumber: optionalHeader.contractNumber,
          contractDate: optionalHeader.contractDate,
          purchaseOrderNumber: optionalHeader.purchaseOrderNumber,
          createdAt: { gte: dedupCutoff },
        },
        orderBy: { createdAt: "desc" },
        select: { id: true, orderNumber: true },
      });
      if (recentDuplicate && !createdCustomerId && !createBuilding && !createManager) {
        return {
          workOrderId: recentDuplicate.id,
          orderNumber: recentDuplicate.orderNumber,
          deduplicated: true,
          deliveryModePersist,
          createdCustomerId,
          customerId,
        };
      }

      const ymk = ymKey(receivedAt);
      const yy = ymk.slice(2, 4);
      const mm = ymk.slice(5, 7);
      const prefix = `${yy}-${mm}-`;

      const last = await tx.workOrder.findFirst({
        where: { companyId: session.companyId, orderNumber: { startsWith: prefix } },
        orderBy: { orderNumber: "desc" },
        select: { orderNumber: true },
      });

      let nextSeq = 1;
      if (last?.orderNumber) {
        const parts = last.orderNumber.split("-");
        const lastSeq = Number(parts[2] ?? "0");
        if (Number.isFinite(lastSeq) && lastSeq > 0) nextSeq = lastSeq + 1;
      }

      const orderNumber = makeOrderNumber(receivedAt, nextSeq);

      const workOrder = await tx.workOrder.create({
        data: {
          companyId: session.companyId,
          orderNumber,
          status: "IN_PROGRESS",
          customerId,
          departmentId: buildingId ? null : departmentId || null,
          buildingId,
          managementId,
          invoiceTo: buildingId ? invoiceTo : null,
          receivedAt,
          dueAt,
          deliveryMode: deliveryModePersist,
          serviceLocationId: location.id,
          createdByAccountUserId: session.accountUserId,
          receivedQty: countInt,
          note: note || null,
          startedAt: receivedAt,
          contractNumber: optionalHeader.contractNumber,
          contractDate: optionalHeader.contractDate,
          purchaseOrderNumber: optionalHeader.purchaseOrderNumber,
        },
        select: { id: true, orderNumber: true },
      });

      if (countInt > 0) {
        const itemsData = Array.from({ length: countInt }).map(() => ({
          companyId: session.companyId,
          workOrderId: workOrder.id,
          isPlaceholder: true,
          fromInitialReceipt: true,
        }));
        await tx.workOrderItem.createMany({ data: itemsData });
      }

      await tx.workOrderReceiptBatch.create({
        data: {
          companyId: session.companyId,
          workOrderId: workOrder.id,
          receivedAt,
          qty: countInt,
          isInitial: true,
        },
      });

      return {
        workOrderId: workOrder.id,
        orderNumber: workOrder.orderNumber,
        deduplicated: false,
        deliveryModePersist,
        createdCustomerId,
        customerId,
      };
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "";
    if (msg === "CUSTOMER_NOT_FOUND") {
      return NextResponse.json(
        { error: "Kupac nije pronađen (ili nije u tvojoj tvrtki)." },
        { status: 404 },
      );
    }
    if (msg === "DEPARTMENT_REQUIRED") {
      return NextResponse.json(
        { error: "Kupac ima odjeljenja — odaberi odjeljenje." },
        { status: 400 },
      );
    }
    if (msg === "DEPARTMENT_NOT_FOUND") {
      return NextResponse.json(
        { error: "Odjeljenje nije pronađeno (ili nije od odabranog kupca)." },
        { status: 404 },
      );
    }
    if (msg === "SERVICE_LOCATION_INVALID") {
      return NextResponse.json(
        { error: "Servisna lokacija nije pronađena ili nije aktivna." },
        { status: 400 },
      );
    }
    if (msg === "SERVICE_LOCATION_FORBIDDEN") {
      return NextResponse.json(
        { error: "Ne možeš kreirati nalog za tu servisnu lokaciju." },
        { status: 403 },
      );
    }
    if (msg === "WORKSHOP_NO_SERVICE_LOCATION") {
      return NextResponse.json(
        {
          error:
            "Workshop račun nije vezan uz aktivnu servisnu lokaciju. Obrati se administratoru ili podršci.",
        },
        { status: 403 },
      );
    }
    if (msg === "DELIVERY_MODE_INVALID") {
      return NextResponse.json(
        { error: "Način isporuke nije valjan." },
        { status: 400 },
      );
    }
    if (isBuildingError(e)) {
      return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    }
    const writeBody = customerWriteErrorBody(e);
    const writeStatus = customerWriteErrorStatus(e);
    if (writeBody && writeStatus) {
      return NextResponse.json(writeBody, { status: writeStatus });
    }
    if (e instanceof CustomerIdentityError) {
      return NextResponse.json({ error: e.message }, { status: e.message.includes("već postoji") ? 409 : 400 });
    }
    return NextResponse.json(
      { error: apiErrorMessage(e, "Greška kod kreiranja radnog naloga.") },
      { status: 500 },
    );
  }

  if (result.createdCustomerId) {
    const auditMeta = extractAuditMeta(req);
    await logAudit({
      companyId: session.companyId,
      actorId: session.accountUserId,
      actorType: "ACCOUNT_USER",
      action: "customer.create",
      entity: "Customer",
      entityId: result.createdCustomerId,
      meta: {
        name: newCustomerIdentity?.name ?? newCustomerIdentity?.firstName ?? null,
        oib: presentOib(newCustomerIdentity?.oib),
        from: "work-order-new",
      },
      ip: auditMeta.ip,
      userAgent: auditMeta.userAgent,
    });
  }

  if (!result.deduplicated) {
    const auditMeta = extractAuditMeta(req);
    await logAudit({
      companyId: session.companyId,
      actorId: session.accountUserId,
      actorType: "ACCOUNT_USER",
      action: "workOrder.create",
      entity: "WorkOrder",
      entityId: result.workOrderId,
      meta: {
        count: countInt,
        deliveryMode: result.deliveryModePersist,
        serviceLocationId,
        orderNumber: result.orderNumber,
        contractNumber: optionalHeader.contractNumber,
        contractDate: optionalHeader.contractDate,
        purchaseOrderNumber: optionalHeader.purchaseOrderNumber,
      },
      ip: auditMeta.ip,
      userAgent: auditMeta.userAgent,
    });
    try {
      await ensureInitialPrimkaIssued(result.workOrderId);
    } catch {
      // Nalog je spremljen; primka se može izdati pri otvaranju Dokumenata.
    }
  }

  const redirectTo = `/work-orders/${result.workOrderId}`;
  if (wantsJson) {
    return NextResponse.json({ ok: true, redirectTo, deduplicated: result.deduplicated });
  }
  return redirectRelative(redirectTo, 303);
}
