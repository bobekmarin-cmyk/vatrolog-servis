import { prisma } from "@/lib/prisma";

export type ExtinguisherPlacement = {
  extinguisherId: string;
  status: string;
  lastWorkOrderId: string;
  lastCustomerId: string;
  lastDepartmentId: string | null;
  buildingId: string | null;
  currentCustomerId: string;
};

type LatestRow = {
  extinguisherId: string;
  status: string;
  workOrderId: string;
  customerId: string;
  departmentId: string | null;
  buildingId: string | null;
  receivedAt: Date;
  createdAt: Date;
  servicedAt: Date | null;
};

function recency(row: LatestRow): number {
  return (row.servicedAt ?? row.receivedAt ?? row.createdAt).getTime();
}

/**
 * Zadnja mjerodavna lokacija aparata u tvrtki, zatim aktualni upravitelj zgrade.
 * Obični nalozi ostaju na kupcu s tog naloga.
 */
export async function listExtinguisherPlacements(
  companyId: string,
  extinguisherIds?: string[],
): Promise<ExtinguisherPlacement[]> {
  const items = await prisma.workOrderItem.findMany({
    where: {
      companyId,
      extinguisherId: extinguisherIds?.length ? { in: extinguisherIds } : { not: null },
      isPlaceholder: false,
      extinguisher: { deletedAt: null },
    },
    select: {
      extinguisherId: true,
      createdAt: true,
      servicedAt: true,
      extinguisher: { select: { status: true } },
      workOrder: {
        select: {
          id: true,
          customerId: true,
          departmentId: true,
          buildingId: true,
          receivedAt: true,
        },
      },
    },
  });

  const latest = new Map<string, LatestRow>();
  for (const item of items) {
    if (!item.extinguisherId || !item.extinguisher) continue;
    const row: LatestRow = {
      extinguisherId: item.extinguisherId,
      status: item.extinguisher.status,
      workOrderId: item.workOrder.id,
      customerId: item.workOrder.customerId,
      departmentId: item.workOrder.departmentId,
      buildingId: item.workOrder.buildingId,
      receivedAt: item.workOrder.receivedAt,
      createdAt: item.createdAt,
      servicedAt: item.servicedAt,
    };
    const existing = latest.get(row.extinguisherId);
    if (!existing || recency(row) > recency(existing) || (recency(row) === recency(existing) && row.createdAt > existing.createdAt)) {
      latest.set(row.extinguisherId, row);
    }
  }

  const buildingIds = Array.from(new Set(Array.from(latest.values()).map((row) => row.buildingId).filter((id): id is string => !!id)));
  const managements = buildingIds.length
    ? await prisma.buildingManagement.findMany({
        where: { companyId, buildingId: { in: buildingIds }, endedAt: null },
        select: { buildingId: true, managerCustomerId: true },
      })
    : [];
  const managerByBuilding = new Map(managements.map((row) => [row.buildingId, row.managerCustomerId]));

  return Array.from(latest.values()).map((row) => ({
    extinguisherId: row.extinguisherId,
    status: row.status,
    lastWorkOrderId: row.workOrderId,
    lastCustomerId: row.customerId,
    lastDepartmentId: row.buildingId ? null : row.departmentId,
    buildingId: row.buildingId,
    currentCustomerId: row.buildingId ? (managerByBuilding.get(row.buildingId) ?? row.customerId) : row.customerId,
  }));
}

export async function countActiveExtinguishersForCustomer(companyId: string, customerId: string): Promise<number> {
  const placements = await listExtinguisherPlacements(companyId);
  return placements.filter((row) => row.currentCustomerId === customerId && row.status === "ACTIVE").length;
}

export async function countActiveExtinguishersAtBuilding(companyId: string, buildingId: string): Promise<number> {
  const placements = await listExtinguisherPlacements(companyId);
  return placements.filter((row) => row.buildingId === buildingId && row.status === "ACTIVE").length;
}

export async function listActiveExtinguisherIdsForCustomer(companyId: string, customerId: string): Promise<string[]> {
  const placements = await listExtinguisherPlacements(companyId);
  return placements
    .filter((row) => row.currentCustomerId === customerId && row.status === "ACTIVE")
    .map((row) => row.extinguisherId);
}

export async function currentCustomerIdForExtinguisher(
  companyId: string,
  extinguisherId: string,
): Promise<string | null> {
  const [placement] = await listExtinguisherPlacements(companyId, [extinguisherId]);
  return placement?.currentCustomerId ?? null;
}
