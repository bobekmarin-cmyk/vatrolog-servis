import { prisma } from "@/lib/prisma";

export type ExtinguisherFormManufacturer = {
  id: string;
  name: string;
  supportedTypes: { extinguisherTypeId: string }[];
};

export type ExtinguisherFormType = {
  id: string;
  name: string;
  code: string;
  favorite: boolean;
  sortOrder: number;
  agent: { code: string; label: string; symbol: string | null } | null;
  construction: { code: string; label: string } | null;
};

export type ExtinguisherFormCatalog = {
  types: ExtinguisherFormType[];
  manufacturers: (ExtinguisherFormManufacturer & { authorized: boolean })[];
};

export type ExtinguisherEditInitial = {
  internalCode: string;
  manufacturerId: string;
  extinguisherTypeId: string;
  serialNumber: string;
  productionYear: number;
  typeDescription: string | null;
  serviceLocationText: string | null;
};

// Redoslijed uvijek čitamo iz baze, čak i kad drugi proces promijeni favorite.
export function loadExtinguisherTypes() {
  return prisma.extinguisherType.findMany({
    orderBy: [{ favorite: "desc" }, { sortOrder: "asc" }, { code: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      code: true,
      favorite: true,
      sortOrder: true,
      agent: { select: { code: true, label: true, symbol: true } },
      construction: { select: { code: true, label: true } },
    },
  });
}

// Samo globalne veze proizvođač → tip (desetci tisuća redaka) dijele cache.
const GLOBAL_CATALOG_TTL_MS = 5 * 60 * 1000;
const cache = globalThis as typeof globalThis & {
  extinguisherManufacturers?: { at: number; value: ExtinguisherFormManufacturer[] };
};

async function loadManufacturers() {
  const cached = cache.extinguisherManufacturers;
  if (cached && Date.now() - cached.at < GLOBAL_CATALOG_TTL_MS) return cached.value;
  const value = await prisma.manufacturer.findMany({
    select: {
      id: true,
      name: true,
      supportedTypes: { select: { extinguisherTypeId: true } },
    },
  });
  cache.extinguisherManufacturers = { at: Date.now(), value };
  return value;
}

/** Ručno poništavanje cachea nakon izmjene kataloga na platformi. */
export function invalidateExtinguisherFormCatalog(): void {
  delete cache.extinguisherManufacturers;
}

/**
 * Katalog za drawer (proizvođači + tipovi). Učitava se jednom na stranici naloga
 * da se drawer otvara bez čekanja API-ja.
 */
export async function loadExtinguisherFormCatalog(
  companyId: string,
  existingManufacturerIds: string[] = [],
): Promise<ExtinguisherFormCatalog> {
  const [types, manufacturers, auth, usage] = await Promise.all([
    loadExtinguisherTypes(),
    loadManufacturers(),
    prisma.companyManufacturerAuthorization.findMany({
      where: { companyId, active: true },
      select: { manufacturerId: true },
    }),
    // Isti kriterij kao brojač servisiranih stavki na nalogu.
    prisma.$queryRaw<{ manufacturerId: string; count: number }[]>`
      SELECT e."manufacturerId", COUNT(*)::int AS count
      FROM "WorkOrderItem" i
      JOIN "Extinguisher" e ON e.id = i."extinguisherId" AND e."companyId" = i."companyId"
      WHERE i."companyId" = ${companyId} AND i."servicedAt" IS NOT NULL
      GROUP BY e."manufacturerId"
    `,
  ]);

  const authorized = new Set(auth.map((a) => a.manufacturerId));
  const existing = new Set(existingManufacturerIds);
  const counts = new Map(usage.map((row) => [row.manufacturerId, row.count]));

  return {
    types,
    manufacturers: manufacturers
      .filter((m) => authorized.has(m.id) || existing.has(m.id))
      .map((m) => ({ ...m, authorized: authorized.has(m.id) }))
      .sort((a, b) =>
        (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.name.localeCompare(b.name, "hr"),
      ),
  };
}
