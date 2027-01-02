import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  assessCustomerCompleteness,
  type CompletenessInput,
  type CompletenessResult,
} from "@/lib/customerCompleteness";
import { capturePartySnapshot, parsePartySnapshot, type PartySnapshot } from "@/lib/partySnapshot";

type Db = Prisma.TransactionClient | typeof prisma;

const partyInclude = {
  customer: true,
  department: true,
  building: true,
  management: { include: { manager: true } },
} as const;

export async function loadWorkOrderParty(db: Db, companyId: string, workOrderId: string) {
  return db.workOrder.findFirst({
    where: { id: workOrderId, companyId },
    include: partyInclude,
  });
}

export function completenessInputFromOrder(
  order: NonNullable<Awaited<ReturnType<typeof loadWorkOrderParty>>>,
  forLock: boolean,
): CompletenessInput {
  if (order.buildingId && order.building) {
    const manager = order.management?.manager ?? order.customer;
    return {
      customer: {
        category: manager.category,
        categoryReviewRequired: manager.categoryReviewRequired,
        name: manager.name,
        oib: manager.oib,
        street: manager.street,
        postalCode: manager.postalCode,
        city: manager.city,
      },
      building: {
        name: order.building.name,
        street: order.building.street,
        postalCode: order.building.postalCode,
        city: order.building.city,
        oib: order.building.oib,
      },
      manager: {
        category: manager.category,
        categoryReviewRequired: manager.categoryReviewRequired,
        name: manager.name,
        oib: manager.oib,
        street: manager.street,
        postalCode: manager.postalCode,
        city: manager.city,
      },
      invoiceTo: order.invoiceTo,
      forLock,
    };
  }
  return {
    customer: {
      category: order.customer.category,
      categoryReviewRequired: order.customer.categoryReviewRequired,
      name: order.customer.name,
      oib: order.customer.oib,
      street: order.customer.street,
      postalCode: order.customer.postalCode,
      city: order.customer.city,
    },
    forLock,
  };
}

export function assessWorkOrderCompleteness(
  order: NonNullable<Awaited<ReturnType<typeof loadWorkOrderParty>>>,
  forLock: boolean,
): CompletenessResult {
  return assessCustomerCompleteness(completenessInputFromOrder(order, forLock));
}

export async function snapshotForIssue(
  db: Db,
  workOrderId: string,
  existing?: unknown,
): Promise<PartySnapshot> {
  const parsed = parsePartySnapshot(existing);
  if (parsed) return parsed;
  return capturePartySnapshot(db, workOrderId);
}

export function lockSnapshotOrLive(order: {
  status: string;
  partySnapshot: unknown;
}): PartySnapshot | null {
  if (order.status !== "LOCKED") return null;
  return parsePartySnapshot(order.partySnapshot);
}
