import { prisma } from "@/lib/prisma";
import { isValidCroatianOib } from "@/lib/oib";
import { presentOib } from "@/lib/customerIdentity";
import {
  PICKER_BUILDING_PAGE_SIZE,
  PICKER_ITEM_LIMIT,
  emptyPickerSearch,
  type PickerBuilding,
  type PickerBuildingGroup,
  type PickerSearchItem,
  type PickerSearchResponse,
} from "@/lib/customerPickerContract";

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

type CustomerRow = {
  id: string;
  name: string;
  shortName: string | null;
  oib: string | null;
  city: string | null;
  address: string | null;
  category: string | null;
  categoryReviewRequired: boolean;
  managerProfile: { id: string } | null;
};

function toItem(row: CustomerRow): PickerSearchItem {
  const manager = Boolean(row.managerProfile) || row.category === "MANAGER";
  return {
    id: row.id,
    name: row.name,
    shortName: row.shortName,
    oib: row.oib,
    city: row.city,
    address: row.address,
    category: manager ? "MANAGER" : row.category,
    categoryReviewRequired: row.categoryReviewRequired,
    kind: manager ? "manager" : "customer",
  };
}

function exactName(row: { name: string; shortName: string | null }, term: string) {
  const needle = term.trim().toLocaleLowerCase("hr");
  return [row.name, row.shortName].some((name) => name?.trim().toLocaleLowerCase("hr") === needle);
}

function rankItems(rows: CustomerRow[], term: string): PickerSearchItem[] {
  const exact = rows.filter((row) => exactName(row, term));
  const rest = rows.filter((row) => !exactName(row, term));
  return [...exact, ...rest].slice(0, PICKER_ITEM_LIMIT).map(toItem);
}

function buildingDto(row: {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  oib: string | null;
}): PickerBuilding {
  return { id: row.id, name: row.name, address: row.address, city: row.city, oib: row.oib };
}

async function loadManagerBuildings(
  companyId: string,
  managerId: string,
  page: number,
  pageSize: number,
  buildingIds?: string[],
): Promise<PickerBuildingGroup | null> {
  const manager = await prisma.customer.findFirst({
    where: { id: managerId, companyId, deletedAt: null },
    select: { id: true, name: true, oib: true },
  });
  if (!manager) return null;

  const where = {
    companyId,
    deletedAt: null,
    managements: { some: { companyId, managerCustomerId: managerId, endedAt: null } },
    ...(buildingIds ? { id: { in: buildingIds } } : {}),
  };
  const total = await prisma.building.count({ where });
  if (total === 0) return null;
  const safePage = Math.max(1, page);
  const buildings = await prisma.building.findMany({
    where,
    orderBy: { name: "asc" },
    skip: (safePage - 1) * pageSize,
    take: pageSize,
    select: { id: true, name: true, address: true, city: true, oib: true },
  });
  return {
    managerId: manager.id,
    managerName: manager.name,
    managerOib: manager.oib,
    total,
    page: safePage,
    pageSize,
    buildings: buildings.map(buildingDto),
  };
}

async function groupsForManagers(
  companyId: string,
  managerIds: string[],
  page: number,
  pageSize: number,
  buildingFilter?: Map<string, string[]>,
): Promise<PickerBuildingGroup[]> {
  const groups: PickerBuildingGroup[] = [];
  for (const managerId of managerIds) {
    const filter = buildingFilter?.get(managerId);
    const group = await loadManagerBuildings(companyId, managerId, page, pageSize, filter);
    if (group) groups.push(group);
  }
  return groups;
}

async function searchByName(companyId: string, term: string, page: number, pageSize: number): Promise<PickerSearchResponse> {
  const tenant = { companyId, deletedAt: null };
  const exact = await prisma.customer.findMany({
    where: {
      ...tenant,
      OR: [
        { name: { equals: term, mode: "insensitive" } },
        { shortName: { equals: term, mode: "insensitive" } },
        { contactPerson: { equals: term, mode: "insensitive" } },
      ],
    },
    orderBy: { name: "asc" },
    take: PICKER_ITEM_LIMIT,
    select: customerSelect,
  });
  const related = exact.length >= PICKER_ITEM_LIMIT
    ? []
    : await prisma.customer.findMany({
      where: {
        ...tenant,
        id: { notIn: exact.map((row) => row.id) },
        OR: [
          { name: { contains: term, mode: "insensitive" } },
          { shortName: { contains: term, mode: "insensitive" } },
          { contactPerson: { contains: term, mode: "insensitive" } },
        ],
      },
      orderBy: { name: "asc" },
      take: PICKER_ITEM_LIMIT - exact.length,
      select: customerSelect,
    });

  const items = rankItems([...exact, ...related], term);
  const managerIds = new Set(
    [...exact, ...related]
      .filter((row) => row.managerProfile || row.category === "MANAGER")
      .map((row) => row.id),
  );

  const buildingHits = await prisma.building.findMany({
    where: {
      companyId,
      deletedAt: null,
      name: { contains: term, mode: "insensitive" },
      managements: { some: { companyId, endedAt: null } },
    },
    select: {
      id: true,
      managements: {
        where: { companyId, endedAt: null },
        take: 1,
        select: { managerCustomerId: true },
      },
    },
  });

  const buildingFilter = new Map<string, string[]>();
  for (const building of buildingHits) {
    const managerId = building.managements[0]?.managerCustomerId;
    if (!managerId) continue;
    if (managerIds.has(managerId)) continue;
    const list = buildingFilter.get(managerId) ?? [];
    list.push(building.id);
    buildingFilter.set(managerId, list);
    managerIds.add(managerId);
  }

  const buildingGroups = await groupsForManagers(
    companyId,
    [...managerIds],
    page,
    pageSize,
    buildingFilter.size ? buildingFilter : undefined,
  );

  // Upravitelj pronađen samo preko naziva zgrade i dalje mora biti na popisu kupaca.
  const missingManagers = buildingGroups
    .map((group) => group.managerId)
    .filter((id) => !items.some((item) => item.id === id));
  if (missingManagers.length) {
    const extra = await prisma.customer.findMany({
      where: { companyId, deletedAt: null, id: { in: missingManagers } },
      select: customerSelect,
    });
    items.push(...extra.map(toItem));
  }

  return { items: items.slice(0, PICKER_ITEM_LIMIT), buildingGroups };
}

async function searchByOib(companyId: string, oib: string, page: number, pageSize: number): Promise<PickerSearchResponse> {
  const customers = await prisma.customer.findMany({
    where: { companyId, deletedAt: null, oib },
    orderBy: { name: "asc" },
    select: customerSelect,
  });
  const items = customers.map(toItem);
  const managerIds = new Set(
    customers.filter((row) => row.managerProfile || row.category === "MANAGER").map((row) => row.id),
  );

  const buildingHits = await prisma.building.findMany({
    where: {
      companyId,
      deletedAt: null,
      oib,
      managements: { some: { companyId, endedAt: null } },
    },
    select: {
      id: true,
      managements: {
        where: { companyId, endedAt: null },
        take: 1,
        select: { managerCustomerId: true },
      },
    },
  });

  const buildingFilter = new Map<string, string[]>();
  for (const building of buildingHits) {
    const managerId = building.managements[0]?.managerCustomerId;
    if (!managerId) continue;
    if (managerIds.has(managerId)) continue;
    const list = buildingFilter.get(managerId) ?? [];
    list.push(building.id);
    buildingFilter.set(managerId, list);
    managerIds.add(managerId);
  }

  const buildingGroups = await groupsForManagers(
    companyId,
    [...managerIds],
    page,
    pageSize,
    buildingFilter.size ? buildingFilter : undefined,
  );

  const missingManagers = buildingGroups
    .map((group) => group.managerId)
    .filter((id) => !items.some((item) => item.id === id));
  if (missingManagers.length) {
    const extra = await prisma.customer.findMany({
      where: { companyId, deletedAt: null, id: { in: missingManagers } },
      select: customerSelect,
    });
    items.push(...extra.map(toItem));
  }

  return { items, buildingGroups };
}

export async function searchPickerCustomers(input: {
  companyId: string;
  q?: string | null;
  oib?: string | null;
  buildingPage?: number;
  buildingPageSize?: number;
}): Promise<PickerSearchResponse> {
  const pageSize = Math.min(50, Math.max(1, input.buildingPageSize ?? PICKER_BUILDING_PAGE_SIZE));
  const page = Math.max(1, input.buildingPage ?? 1);

  const oib = presentOib(input.oib);
  if (oib) {
    if (oib.length !== 11 || !isValidCroatianOib(oib)) return emptyPickerSearch();
    return searchByOib(input.companyId, oib, page, pageSize);
  }

  const q = String(input.q ?? "").trim();
  if (q.length < 2) return emptyPickerSearch();
  if (/^\d{11}$/.test(q) && isValidCroatianOib(q)) {
    return searchByOib(input.companyId, q, page, pageSize);
  }
  return searchByName(input.companyId, q, page, pageSize);
}

export async function searchCustomersForPicker(
  companyId: string,
  input: { q?: string | null; oib?: string | null; buildingPage?: number; buildingPageSize?: number },
) {
  return searchPickerCustomers({ companyId, ...input });
}
