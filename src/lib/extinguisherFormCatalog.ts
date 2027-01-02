import { prisma } from "@/lib/prisma";

export type ExtinguisherFormManufacturer = {
  id: string;
  name: string;
  supportedTypes: { extinguisherTypeId: string; favorite: boolean; sortOrder: number }[];
};

export type ExtinguisherFormType = {
  id: string;
  name: string;
  code: string;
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

function loadExtinguisherTypes() {
  return prisma.extinguisherType.findMany({
    select: {
      id: true,
      name: true,
      code: true,
      agent: { select: { code: true, label: true, symbol: true } },
      construction: { select: { code: true, label: true } },
    },
  });
}

/**
 * Katalog za drawer (proizvođači + tipovi). Učitava se jednom na stranici naloga
 * da se drawer otvara bez čekanja API-ja.
 */
export async function loadExtinguisherFormCatalog(
  companyId: string,
  existingManufacturerIds: string[] = [],
): Promise<ExtinguisherFormCatalog> {
  const authorization = { companyId, active: true };
  const [types, manufacturers, usage] = await Promise.all([
    loadExtinguisherTypes(),
    // Učitaj samo potrebne veze, bez procesnog cachea koji bi skrivao izmjene favorita.
    prisma.manufacturer.findMany({
      where: {
        OR: [{ authorizations: { some: authorization } }, { id: { in: existingManufacturerIds } }],
      },
      select: {
        id: true,
        name: true,
        authorizations: { where: authorization, select: { id: true } },
        supportedTypes: {
          select: { extinguisherTypeId: true, favorite: true, sortOrder: true },
          orderBy: [{ favorite: "desc" }, { sortOrder: "asc" }, { extinguisherTypeId: "asc" }],
        },
      },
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

  const counts = new Map(usage.map((row) => [row.manufacturerId, row.count]));

  return {
    types,
    manufacturers: manufacturers
      .map(({ authorizations, ...m }) => ({ ...m, authorized: authorizations.length > 0 }))
      .sort((a, b) =>
        (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.name.localeCompare(b.name, "hr"),
      ),
  };
}
