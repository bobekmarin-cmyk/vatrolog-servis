import { ReceiptDeliveryMode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseOptionalReceiptDeliveryMode } from "@/lib/workOrderDeliveryMode";
import type { SessionPayload } from "@/lib/auth";
import { logAudit, extractAuditMeta } from "@/lib/auditLog";
import {
  parseWorkOrderOptionalHeaderFields,
  WorkOrderHeaderFieldError,
} from "@/lib/workOrderHeaderFields";

export class WorkOrderHeaderUpdateError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "WorkOrderHeaderUpdateError";
    this.status = status;
  }
}

export async function updateWorkOrderHeader(args: {
  session: SessionPayload;
  orderId: string;
  form: FormData;
  req?: Request;
}): Promise<void> {
  const { session, orderId, form, req } = args;

  const order = await prisma.workOrder.findFirst({
    where: { id: orderId, companyId: session.companyId },
    select: {
      id: true,
      status: true,
      deliveryMode: true,
      serviceLocationId: true,
      createdByAccountUserId: true,
      contractNumber: true,
      contractDate: true,
      purchaseOrderNumber: true,
      serviceLocation: { select: { id: true, kind: true } },
    },
  });
  if (!order) throw new WorkOrderHeaderUpdateError("Nalog nije pronađen.", 404);
  if (order.status === "LOCKED") {
    throw new WorkOrderHeaderUpdateError("Nalog je zaključan.", 409);
  }

  let optional;
  try {
    optional = parseWorkOrderOptionalHeaderFields(form);
  } catch (e) {
    if (e instanceof WorkOrderHeaderFieldError) {
      throw new WorkOrderHeaderUpdateError(e.message, 400);
    }
    throw e;
  }

  const requestedLocationId = String(form.get("serviceLocationId") ?? "").trim();
  const currentLocationId = order.serviceLocationId;
  let nextLocationId = currentLocationId;

  if (requestedLocationId && requestedLocationId !== currentLocationId) {
    if (session.role !== "ADMIN") {
      throw new WorkOrderHeaderUpdateError("Samo admin može promijeniti lokaciju naloga.", 403);
    }
    nextLocationId = requestedLocationId;
  } else if (requestedLocationId) {
    nextLocationId = requestedLocationId;
  }

  if (!nextLocationId) {
    throw new WorkOrderHeaderUpdateError("Servisna lokacija je obavezna.", 400);
  }

  const location = await prisma.companyServiceLocation.findFirst({
    where: {
      id: nextLocationId,
      companyId: session.companyId,
      active: true,
      accounts: { some: { role: "WORKSHOP", active: true } },
    },
    select: { id: true, kind: true },
  });
  if (!location) {
    throw new WorkOrderHeaderUpdateError("Servisna lokacija nije pronađena ili nije aktivna.", 400);
  }

  const deliveryModeStr = String(form.get("deliveryMode") ?? "").trim();
  let deliveryModePersist: ReceiptDeliveryMode | null = null;
  if (location.kind === "STATIONARY") {
    const parsedMode = parseOptionalReceiptDeliveryMode(deliveryModeStr);
    if (!parsedMode.ok) {
      throw new WorkOrderHeaderUpdateError("Način isporuke nije valjan.", 400);
    }
    deliveryModePersist = parsedMode.value;
  }

  await prisma.workOrder.update({
    where: { id: order.id },
    data: {
      serviceLocationId: location.id,
      deliveryMode: deliveryModePersist,
      contractNumber: optional.contractNumber,
      contractDate: optional.contractDate,
      purchaseOrderNumber: optional.purchaseOrderNumber,
    },
  });

  if (req) {
    const audit = extractAuditMeta(req);
    await logAudit({
      companyId: session.companyId,
      actorId: session.accountUserId,
      actorType: "ACCOUNT_USER",
      action: "workOrder.updateHeader",
      entity: "WorkOrder",
      entityId: order.id,
      meta: {
        from: {
          serviceLocationId: order.serviceLocationId,
          deliveryMode: order.deliveryMode,
          contractNumber: order.contractNumber,
          contractDate: order.contractDate,
          purchaseOrderNumber: order.purchaseOrderNumber,
        },
        to: {
          serviceLocationId: location.id,
          deliveryMode: deliveryModePersist,
          contractNumber: optional.contractNumber,
          contractDate: optional.contractDate,
          purchaseOrderNumber: optional.purchaseOrderNumber,
        },
      },
      ip: audit.ip,
      userAgent: audit.userAgent,
    });
  }
}
