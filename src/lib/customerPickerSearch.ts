import { prisma } from "@/lib/prisma";
import { presentOib } from "@/lib/customerIdentity";
import { isValidCroatianOib } from "@/lib/oib";

export type PickerSearchItem = {
  id: string;
  name: string;
  shortName: string | null;
  oib: string | null;
  city: string | null;
  address: string | null;
  category: string | null;
  categoryReviewRequired: boolean;
  kind: "customer" | "manager";
};

export type PickerBuilding = {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  oib: string | null;
};

export type PickerBuildingGroup = {
  managerId: string;
  managerName: string;
  managerOib: string | null;
  total: number;
  page: number;
  pageSize: number;
  buildings: PickerBuilding[];
};

export type PickerSearchResult = {
  items: PickerSearchItem[];
  buildingGroups: PickerBuildingGroup[];
};

const ITEM_LIMIT = 20;
const DEFAULT_BUILDING_PAGE_SIZE = 20;

function toItem(
  customer: {
    id: string;
    name: string;
    shortName: string | null;
    oib: string | null;
    city: string | null;
    address: string | null;
    category: string | null;
    categoryReviewRequired: boolean;
    managerProfile: { id: string } | null;
  },
): PickerSearchItem {
  return {
    id: customer.id,
    name: customer.name,
    shortName: customer.shortName,
    oib: customer.oib,
    city: customer.city,
    address: customer.address,
    category: customer.category,
    categoryReviewRequired: customer.categoryReviewRequired,
    kind: customer.managerProfile || customer.category === "MANAGER" ? "manager" : "customer",
  };
}

async function loadBuildingGroup(
  companyId: string,
  managerId: string,
  page: number,
  pageSize: number,
  buildingIds?: string[],
): Promise<PickerBuildingGroup | null> {
  const manager = await prisma.customer.findFirst({
    where: { id: managerId, companyId, deletedAt: null },
    select: { id: true, name: true, shortName: true, oib: true },
  });
  if (!manager) return null;

  const where = {
    companyId,
    managerCustomerId: managerId,
    endedAt: null,
    building: {
      deletedAt: null,
      ...(buildingIds?.length ? { id: { in: buildingIds } } : {}),
    },
  };
  const total = await prisma.buildingManagement.count({ where });
  if (total === 0) return null;

  const rows = await prisma.buildingManagement.findMany({
    where,
    orderBy: { building: { name: "asc" } },
    skip: (page - 1) * pageSize,
    take: pageSize,
    select: {
      building: { select: { id: true, name: true, address: true, city: true, oib: true } },
    },
  });

  return {
    managerId: manager.id,
    managerName: manager.shortName ?? manager.name,
    managerOib: manager.oib,
    total,
    page,
    pageSize,
    buildings: rows.map((row) => row.building),
  };
}

export async function searchCustomersForPicker(
  companyId: string,
  input: { q?: string | null; oib?: string | null; buildingPage?: number; buildingPageSize?: number },
): Promise<PickerSearchResult> {
  const page = Math.max(1, input.buildingPage ?? 1);
  const pageSize = Math.min(50, Math.max(1, input.buildingPageSize ?? DEFAULT_BUILDING_PAGE_SIZE));
  const oib = presentOib(input.oib);
  const q = String(input.q ?? "").trim();

  const customerSelect = {
    id: true,
    name: true,
    shortName: true,
    oib: true,
    city: true,
    address: true,
    category: true,
    categoryReviewRequired: true,
    managerProfile: { select: { id: true } },
  } as const;

  if (oib) {
    if (!isValidCroatianOib(oib) && oib.length !== 11) {
      return { items: [], buildingGroups: [] };
    }
    const customers = await prisma.customer.findMany({
      where: { companyId, deletedAt: null, oib },
      orderBy: { name: "asc" },
      take: ITEM_LIMIT,
      select: customerSelect,
    });
    const buildings = await prisma.building.findMany({
      where: { companyId, deletedAt: null, oib },
      select: { id: true },
    });
    const buildingManagers = buildings.length
      ? await prisma.buildingManagement.findMany({
          where: { companyId, endedAt: null, buildingId: { in: buildings.map((row) => row.id) } },
          select: { managerCustomerId: true, buildingId: true },
        })
      : [];

    const items = customers.map(toItem);
    const managerIds = new Set<string>();
    for (const item of items) {
      if (item.kind === "manager") managerIds.add(item.id);
    }
    for (const row of buildingManagers) managerIds.add(row.managerCustomerId);

    const matchedBuildingIdsByManager = new Map<string, string[]>();
    for (const row of buildingManagers) {
      const list = matchedBuildingIdsByManager.get(row.managerCustomerId) ?? [];
      list.push(row.buildingId);
      matchedBuildingIdsByManager.set(row.managerCustomerId, list);
    }

    const buildingGroups: PickerBuildingGroup[] = [];
    for (const managerId of managerIds) {
      const managerHit = items.some((item) => item.id === managerId && item.kind === "manager");
      const group = await loadBuildingGroup(
        companyId,
        managerId,
        page,
        pageSize,
        managerHit ? undefined : matchedBuildingIdsByManager.get(managerId),
      );
      if (group) buildingGroups.push(group);
      if (!items.some((item) => item.id === managerId)) {
        const manager = await prisma.customer.findFirst({
          where: { id: managerId, companyId, deletedAt: null },
          select: customerSelect,
        });
        if (manager) items.push(toItem(manager));
      }
    }

    return { items, buildingGroups };
  }

  if (q.length < 2) return { items: [], buildingGroups: [] };

  const tenant = { companyId, deletedAt: null };
  const exact = await prisma.customer.findMany({
    where: {
      ...tenant,
      OR: [
        { name: { equals: q, mode: "insensitive" } },
        { shortName: { equals: q, mode: "insensitive" } },
      ],
    },
    orderBy: { name: "asc" },
    take: ITEM_LIMIT,
    select: customerSelect,
  });
  const related =
    exact.length < ITEM_LIMIT
      ? await prisma.customer.findMany({
          where: {
            ...tenant,
            id: { notIn: exact.map((item) => item.id) },
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { shortName: { contains: q, mode: "insensitive" } },
              { oib: { contains: q } },
              { city: { contains: q, mode: "insensitive" } },
            ],
          },
          orderBy: { name: "asc" },
          take: ITEM_LIMIT - exact.length,
          select: customerSelect,
        })
      : [];

  const items = [...exact, ...related].map(toItem);

  const buildingHits = await prisma.building.findMany({
    where: {
      companyId,
      deletedAt: null,
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { address: { contains: q, mode: "insensitive" } },
        { city: { contains: q, mode: "insensitive" } },
        { oib: { contains: q } },
      ],
    },
    select: { id: true },
    take: 100,
  });
  const buildingManagers = buildingHits.length
    ? await prisma.buildingManagement.findMany({
        where: { companyId, endedAt: null, buildingId: { in: buildingHits.map((row) => row.id) } },
        select: { managerCustomerId: true, buildingId: true },
      })
    : [];

  const managerIds = new Set(items.filter((item) => item.kind === "manager").map((item) => item.id));
  const matchedBuildingIdsByManager = new Map<string, string[]>();
  for (const row of buildingManagers) {
    managerIds.add(row.managerCustomerId);
    const list = matchedBuildingIdsByManager.get(row.managerCustomerId) ?? [];
    list.push(row.buildingId);
    matchedBuildingIdsByManager.set(row.managerCustomerId, list);
  }

  const buildingGroups: PickerBuildingGroup[] = [];
  for (const managerId of managerIds) {
    const managerHit = items.some((item) => item.id === managerId);
    const group = await loadBuildingGroup(
      companyId,
      managerId,
      page,
      pageSize,
      managerHit ? undefined : matchedBuildingIdsByManager.get(managerId),
    );
    if (group) buildingGroups.push(group);
    if (!items.some((item) => item.id === managerId) && items.length < ITEM_LIMIT) {
      const manager = await prisma.customer.findFirst({
        where: { id: managerId, companyId, deletedAt: null },
        select: customerSelect,
      });
      if (manager) items.push(toItem(manager));
    }
  }

  return { items, buildingGroups };
}
