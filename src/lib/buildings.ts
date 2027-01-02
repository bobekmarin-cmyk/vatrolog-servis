import type { CustomerCategory, InvoiceTo, ManagerInvoiceSuggestion, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { BuildingError } from "@/lib/buildingErrors";
import { composeAddress, presentOib } from "@/lib/customerIdentity";
import { isValidCroatianOib } from "@/lib/oib";
import { customerTypeFromCategory, parseCustomerCategory, type CustomerCategoryValue } from "@/lib/customerCategory";
import { findCustomersByPresentOib } from "@/lib/customerDuplicates";

type Db = Prisma.TransactionClient | typeof prisma;

export type BuildingWriteInput = {
  name: string;
  street?: string | null;
  postalCode?: string | null;
  city?: string | null;
  oib?: string | null;
  representativeName?: string | null;
  representativePhone?: string | null;
  representativeEmail?: string | null;
};

export type ManagerWriteInput = {
  customerId?: string | null;
  name?: string | null;
  category?: string | null;
  shortName?: string | null;
  oib?: string | null;
  street?: string | null;
  postalCode?: string | null;
  city?: string | null;
  email?: string | null;
  invoiceSuggestion?: string | null;
  deliveryEmails?: string | null;
};

function trimOrNull(value: string | null | undefined): string | null {
  const text = String(value ?? "").trim();
  return text || null;
}

export function parseInvoiceTo(value: string | null | undefined): InvoiceTo | null {
  const raw = String(value ?? "").trim().toUpperCase();
  if (raw === "BUILDING" || raw === "MANAGER") return raw;
  return null;
}

export function parseInvoiceSuggestion(value: string | null | undefined): ManagerInvoiceSuggestion | null {
  const raw = String(value ?? "").trim().toUpperCase();
  if (raw === "ALWAYS_BUILDING" || raw === "ALWAYS_MANAGER" || raw === "BUILDING_IF_OIB_ELSE_MANAGER") {
    return raw;
  }
  return null;
}

/** Odabir na zgradi ima prednost. Postavka upravitelja samo predlaže; nikad ne zaključava izbor. */
export function suggestInvoiceTo(input: {
  buildingInvoiceTo?: InvoiceTo | string | null;
  suggestion?: ManagerInvoiceSuggestion | null;
  buildingOib?: string | null;
}): InvoiceTo | null {
  const buildingChoice = parseInvoiceTo(input.buildingInvoiceTo ?? null);
  if (buildingChoice) return buildingChoice;
  if (input.suggestion === "ALWAYS_BUILDING") return "BUILDING";
  if (input.suggestion === "ALWAYS_MANAGER") return "MANAGER";
  if (input.suggestion === "BUILDING_IF_OIB_ELSE_MANAGER") {
    const oib = presentOib(input.buildingOib);
    return oib && isValidCroatianOib(oib) ? "BUILDING" : "MANAGER";
  }
  return null;
}

export function suggestedInvoiceSource(input: {
  buildingInvoiceTo?: InvoiceTo | string | null;
  suggestion?: ManagerInvoiceSuggestion | null;
  buildingOib?: string | null;
}): "BUILDING" | "MANAGER" | null {
  if (parseInvoiceTo(input.buildingInvoiceTo ?? null)) return "BUILDING";
  return suggestInvoiceTo({ suggestion: input.suggestion, buildingOib: input.buildingOib }) ? "MANAGER" : null;
}

function normalizeBuildingOib(value: string | null | undefined, managerOib?: string | null): string | null {
  const oib = presentOib(value);
  if (!oib) return null;
  if (!isValidCroatianOib(oib)) {
    throw new BuildingError("OIB zgrade nije valjan.");
  }
  const manager = presentOib(managerOib);
  if (manager && oib === manager) {
    throw new BuildingError("OIB zgrade ne smije biti OIB upravitelja.");
  }
  return oib;
}

export async function loadBuildingForTenant(db: Db, companyId: string, buildingId: string) {
  const building = await db.building.findFirst({
    where: { id: buildingId },
    select: { id: true, companyId: true, deletedAt: true },
  });
  if (!building) throw new BuildingError("Zgrada nije pronađena.", 404, "BUILDING_NOT_FOUND");
  if (building.companyId !== companyId) {
    throw new BuildingError("Nemate ovlasti za tu zgradu.", 403, "BUILDING_FORBIDDEN");
  }
  if (building.deletedAt) throw new BuildingError("Zgrada nije pronađena.", 404, "BUILDING_NOT_FOUND");
  return building;
}

export async function getActiveManagement(db: Db, companyId: string, buildingId: string) {
  return db.buildingManagement.findFirst({
    where: { companyId, buildingId, endedAt: null },
    include: {
      manager: {
        select: {
          id: true,
          name: true,
          shortName: true,
          oib: true,
          category: true,
          street: true,
          postalCode: true,
          city: true,
          address: true,
          email: true,
          deletedAt: true,
        },
      },
      building: true,
    },
  });
}

export async function ensureBuildingManagerProfile(
  db: Db,
  companyId: string,
  customerId: string,
  extra?: { invoiceSuggestion?: ManagerInvoiceSuggestion | null; deliveryEmails?: string | null },
) {
  const customer = await db.customer.findFirst({
    where: { id: customerId, companyId, deletedAt: null },
    select: { id: true },
  });
  if (!customer) throw new BuildingError("Upravitelj nije pronađen (ili nije u tvojoj tvrtki).", 404, "MANAGER_NOT_FOUND");

  const existing = await db.buildingManager.findFirst({
    where: { companyId, customerId },
  });
  if (existing) {
    if (extra?.invoiceSuggestion !== undefined || extra?.deliveryEmails !== undefined) {
      return db.buildingManager.update({
        where: { id: existing.id },
        data: {
          ...(extra.invoiceSuggestion !== undefined ? { invoiceSuggestion: extra.invoiceSuggestion } : {}),
          ...(extra.deliveryEmails !== undefined ? { deliveryEmails: extra.deliveryEmails } : {}),
        },
      });
    }
    return existing;
  }

  return db.buildingManager.create({
    data: {
      companyId,
      customerId,
      invoiceSuggestion: extra?.invoiceSuggestion ?? null,
      deliveryEmails: extra?.deliveryEmails ?? null,
    },
  });
}

async function createManagerCustomer(db: Db, companyId: string, input: ManagerWriteInput) {
  const name = trimOrNull(input.name);
  const requestedCategory = parseCustomerCategory(input.category);
  if (input.category && !requestedCategory) {
    throw new BuildingError("Kategorija upravitelja nije valjana.");
  }
  if (requestedCategory === "PERSON") {
    throw new BuildingError("Upravitelj mora biti pravni ili javni subjekt.");
  }
  // Stari klijenti bez kategorije i dalje smiju stvoriti zapis kategorije MANAGER.
  const category = requestedCategory ?? "MANAGER";
  if (!name) throw new BuildingError("Naziv upravitelja je obavezan.");
  if (!category) throw new BuildingError("Kategorija upravitelja je obavezna.");

  const oib = presentOib(input.oib);
  if (oib && !isValidCroatianOib(oib)) throw new BuildingError("OIB upravitelja nije valjan.");
  if (oib) {
    const matches = await findCustomersByPresentOib(db, companyId, oib);
    if (matches.length > 0) {
      throw new BuildingError("Kupac s tim OIB-om već postoji. Povežite postojećeg upravitelja.", 409, "MANAGER_OIB_EXISTS");
    }
  }

  const street = trimOrNull(input.street);
  const postalCode = trimOrNull(input.postalCode);
  const city = trimOrNull(input.city);
  if (!street || !postalCode || !city) {
    throw new BuildingError("Potpun upravitelj mora imati naziv, punu adresu i valjan OIB.");
  }
  if (!oib) throw new BuildingError("Potpun upravitelj mora imati naziv, punu adresu i valjan OIB.");

  return db.customer.create({
    data: {
      companyId,
      type: customerTypeFromCategory(category),
      category,
      categoryManuallySet: true,
      categoryReviewRequired: false,
      dataSource: "MANUAL",
      name,
      shortName: trimOrNull(input.shortName),
      oib,
      street,
      postalCode,
      city,
      address: composeAddress(street, postalCode, city),
      email: trimOrNull(input.email),
    },
    select: { id: true, name: true, oib: true, category: true },
  });
}

export async function resolveOrCreateManager(
  db: Db,
  companyId: string,
  input: ManagerWriteInput,
) {
  const customerId = trimOrNull(input.customerId);
  if (customerId) {
    const customer = await db.customer.findFirst({
      where: { id: customerId, companyId, deletedAt: null },
      select: { id: true, name: true, oib: true, category: true },
    });
    if (!customer) throw new BuildingError("Upravitelj nije pronađen (ili nije u tvojoj tvrtki).", 404, "MANAGER_NOT_FOUND");
    const suggestion = parseInvoiceSuggestion(input.invoiceSuggestion);
    const deliveryEmails = trimOrNull(input.deliveryEmails);
    const profile = await ensureBuildingManagerProfile(db, companyId, customer.id, {
      ...(suggestion ? { invoiceSuggestion: suggestion } : {}),
      ...(deliveryEmails ? { deliveryEmails } : {}),
    });
    return { customer, profile, created: false };
  }

  const created = await createManagerCustomer(db, companyId, input);
  const profile = await ensureBuildingManagerProfile(db, companyId, created.id, {
    invoiceSuggestion: parseInvoiceSuggestion(input.invoiceSuggestion),
    deliveryEmails: trimOrNull(input.deliveryEmails),
  });
  return { customer: created, profile, created: true };
}

export async function createBuildingWithManager(
  db: Db,
  companyId: string,
  managerCustomerId: string,
  input: BuildingWriteInput,
) {
  const name = trimOrNull(input.name);
  if (!name) throw new BuildingError("Naziv zgrade je obavezan.");

  const manager = await db.customer.findFirst({
    where: { id: managerCustomerId, companyId, deletedAt: null },
    select: { id: true, oib: true },
  });
  if (!manager) throw new BuildingError("Za zgradu je potreban upravitelj. Nema izmišljenog upravitelja.", 400, "MANAGER_REQUIRED");

  await ensureBuildingManagerProfile(db, companyId, manager.id);

  const street = trimOrNull(input.street);
  const postalCode = trimOrNull(input.postalCode);
  const city = trimOrNull(input.city);
  const oib = normalizeBuildingOib(input.oib, manager.oib);

  const building = await db.building.create({
    data: {
      companyId,
      name,
      street,
      postalCode,
      city,
      address: composeAddress(street, postalCode, city),
      oib,
      representativeName: trimOrNull(input.representativeName),
      representativePhone: trimOrNull(input.representativePhone),
      representativeEmail: trimOrNull(input.representativeEmail),
    },
  });

  const management = await db.buildingManagement.create({
    data: {
      companyId,
      buildingId: building.id,
      managerCustomerId: manager.id,
    },
  });

  return { building, management };
}

export async function setBuildingInvoiceTo(
  db: Db,
  companyId: string,
  buildingId: string,
  invoiceToRaw: string | null | undefined,
) {
  await loadBuildingForTenant(db, companyId, buildingId);
  const invoiceTo = parseInvoiceTo(invoiceToRaw);
  if (!invoiceTo) throw new BuildingError("Odaberite na koga glasi račun: zgrada ili upravitelj.");
  return db.building.update({
    where: { id: buildingId },
    data: { invoiceTo },
    select: { id: true, invoiceTo: true, oib: true, name: true },
  });
}

export async function updateBuildingManagerSettings(
  db: Db,
  companyId: string,
  customerId: string,
  input: { invoiceSuggestion?: string | null; deliveryEmails?: string | null },
) {
  const profile = await db.buildingManager.findFirst({
    where: { companyId, customerId, customer: { deletedAt: null } },
  });
  if (!profile) throw new BuildingError("Upravitelj nije pronađen.", 404, "MANAGER_NOT_FOUND");

  const invoiceSuggestion =
    input.invoiceSuggestion === undefined
      ? undefined
      : input.invoiceSuggestion === null || String(input.invoiceSuggestion).trim() === ""
        ? null
        : parseInvoiceSuggestion(input.invoiceSuggestion);
  if (input.invoiceSuggestion !== undefined && input.invoiceSuggestion !== null && String(input.invoiceSuggestion).trim() !== "" && !invoiceSuggestion) {
    throw new BuildingError("Nepoznata postavka prijedloga računa.");
  }

  return db.buildingManager.update({
    where: { id: profile.id },
    data: {
      ...(invoiceSuggestion !== undefined ? { invoiceSuggestion } : {}),
      ...(input.deliveryEmails !== undefined ? { deliveryEmails: trimOrNull(input.deliveryEmails) } : {}),
    },
  });
}

export async function updateBuildingDetails(
  db: Db,
  companyId: string,
  buildingId: string,
  input: BuildingWriteInput,
) {
  await loadBuildingForTenant(db, companyId, buildingId);
  const management = await getActiveManagement(db, companyId, buildingId);
  const name = trimOrNull(input.name);
  if (!name) throw new BuildingError("Naziv zgrade je obavezan.");
  const street = trimOrNull(input.street);
  const postalCode = trimOrNull(input.postalCode);
  const city = trimOrNull(input.city);
  const oib = normalizeBuildingOib(input.oib, management?.manager.oib);
  return db.building.update({
    where: { id: buildingId },
    data: {
      name,
      street,
      postalCode,
      city,
      address: composeAddress(street, postalCode, city),
      oib,
      representativeName: trimOrNull(input.representativeName),
      representativePhone: trimOrNull(input.representativePhone),
      representativeEmail: trimOrNull(input.representativeEmail),
    },
  });
}

export async function listBuildingManagers(companyId: string, query?: string) {
  const q = String(query ?? "").trim();
  const managers = await prisma.buildingManager.findMany({
    where: {
      companyId,
      customer: {
        deletedAt: null,
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { shortName: { contains: q, mode: "insensitive" } },
                { oib: { contains: q } },
                { city: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
    },
    include: {
      customer: {
        select: { id: true, name: true, shortName: true, oib: true, city: true, address: true, category: true, email: true },
      },
    },
    orderBy: { customer: { name: "asc" } },
  });

  const counts = await prisma.buildingManagement.groupBy({
    by: ["managerCustomerId"],
    where: { companyId, endedAt: null, building: { deletedAt: null } },
    _count: { _all: true },
  });
  const countByManager = new Map(counts.map((row) => [row.managerCustomerId, row._count._all]));

  return managers.map((row) => ({
    id: row.id,
    customerId: row.customerId,
    name: row.customer.name,
    shortName: row.customer.shortName,
    oib: row.customer.oib,
    city: row.customer.city,
    address: row.customer.address,
    category: row.customer.category,
    email: row.customer.email,
    invoiceSuggestion: row.invoiceSuggestion,
    buildingCount: countByManager.get(row.customerId) ?? 0,
  }));
}

export async function getBuildingManagerDetail(companyId: string, customerId: string) {
  const profile = await prisma.buildingManager.findFirst({
    where: { companyId, customerId, customer: { deletedAt: null } },
    include: {
      customer: true,
    },
  });
  if (!profile) throw new BuildingError("Upravitelj nije pronađen.", 404, "MANAGER_NOT_FOUND");

  const active = await prisma.buildingManagement.findMany({
    where: { companyId, managerCustomerId: customerId, endedAt: null, building: { deletedAt: null } },
    include: { building: true },
    orderBy: { building: { name: "asc" } },
  });

  const history = await prisma.buildingManagement.findMany({
    where: { companyId, managerCustomerId: customerId },
    include: { building: { select: { id: true, name: true, address: true, city: true } } },
    orderBy: { startedAt: "desc" },
  });

  const workOrders = await prisma.workOrder.findMany({
    where: { companyId, customerId },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      orderNumber: true,
      status: true,
      receivedAt: true,
      buildingId: true,
      invoiceTo: true,
      building: { select: { id: true, name: true } },
    },
  });

  return { profile, active, history, workOrders };
}

export type TransferPreview = {
  buildingId: string;
  buildingName: string;
  fromManagerId: string;
  fromManagerName: string;
  toManagerId: string | null;
  extinguisherCount: number;
  openWorkOrderCount: number;
  scheduledMailCount: number;
  buildingInvoiceTo: InvoiceTo | null;
  fromManagerInvoiceSuggestion: ManagerInvoiceSuggestion | null;
  fromManagerDeliveryEmails: string | null;
  keepsBuildingInvoiceTo: boolean;
  copiesPreviousManagerSettings: false;
};

export async function previewBuildingTransfer(
  companyId: string,
  buildingId: string,
  toManagerCustomerId?: string | null,
): Promise<TransferPreview> {
  await loadBuildingForTenant(prisma, companyId, buildingId);
  const management = await getActiveManagement(prisma, companyId, buildingId);
  if (!management) throw new BuildingError("Zgrada nema aktivnog upravitelja.", 409, "NO_ACTIVE_MANAGER");

  const { countActiveExtinguishersAtBuilding } = await import("@/lib/extinguisherOwnership");
  const extinguisherCount = await countActiveExtinguishersAtBuilding(companyId, buildingId);

  const openWorkOrders = await prisma.workOrder.findMany({
    where: {
      companyId,
      buildingId,
      status: { in: ["DRAFT", "IN_PROGRESS"] },
    },
    select: { id: true },
  });

  const scheduledMailCount = openWorkOrders.length
    ? await prisma.documentMailJob.count({
        where: {
          companyId,
          workOrderId: { in: openWorkOrders.map((row) => row.id) },
          status: { in: ["PENDING", "QUEUED", "SCHEDULED"] },
        },
      })
    : 0;

  const toManagerId: string | null = trimOrNull(toManagerCustomerId);
  if (toManagerId) {
    const target = await prisma.customer.findFirst({
      where: { id: toManagerId, companyId, deletedAt: null },
      select: { id: true },
    });
    if (!target) throw new BuildingError("Novi upravitelj nije pronađen (ili nije u tvojoj tvrtki).", 404, "MANAGER_NOT_FOUND");
  }

  const fromProfile = await prisma.buildingManager.findFirst({
    where: { companyId, customerId: management.managerCustomerId },
    select: { invoiceSuggestion: true, deliveryEmails: true },
  });

  return {
    buildingId,
    buildingName: management.building.name,
    fromManagerId: management.managerCustomerId,
    fromManagerName: management.manager.shortName ?? management.manager.name,
    toManagerId,
    extinguisherCount,
    openWorkOrderCount: openWorkOrders.length,
    scheduledMailCount,
    buildingInvoiceTo: management.building.invoiceTo ?? null,
    fromManagerInvoiceSuggestion: fromProfile?.invoiceSuggestion ?? null,
    fromManagerDeliveryEmails: fromProfile?.deliveryEmails ?? null,
    keepsBuildingInvoiceTo: true,
    copiesPreviousManagerSettings: false,
  };
}

export async function transferBuildingManager(
  companyId: string,
  buildingId: string,
  toManagerCustomerId: string,
) {
  const targetId = trimOrNull(toManagerCustomerId);
  if (!targetId) throw new BuildingError("Novi upravitelj je obavezan.");

  return prisma.$transaction(async (tx) => {
    await loadBuildingForTenant(tx, companyId, buildingId);
    const current = await tx.buildingManagement.findFirst({
      where: { companyId, buildingId, endedAt: null },
    });
    if (!current) throw new BuildingError("Zgrada nema aktivnog upravitelja.", 409, "NO_ACTIVE_MANAGER");
    if (current.managerCustomerId === targetId) {
      throw new BuildingError("Zgrada je već kod tog upravitelja.");
    }

    const target = await tx.customer.findFirst({
      where: { id: targetId, companyId, deletedAt: null },
      select: { id: true },
    });
    if (!target) throw new BuildingError("Novi upravitelj nije pronađen (ili nije u tvojoj tvrtki).", 404, "MANAGER_NOT_FOUND");

    await ensureBuildingManagerProfile(tx, companyId, target.id);

    const now = new Date();
    await tx.buildingManagement.update({
      where: { id: current.id },
      data: { endedAt: now },
    });
    const next = await tx.buildingManagement.create({
      data: {
        companyId,
        buildingId,
        managerCustomerId: target.id,
        startedAt: now,
      },
    });

    return { previousManagementId: current.id, managementId: next.id, managerCustomerId: target.id };
  });
}

export async function refuseDeleteUsedBuilding(companyId: string, buildingId: string) {
  await loadBuildingForTenant(prisma, companyId, buildingId);
  const used = await prisma.workOrder.count({ where: { companyId, buildingId } });
  if (used > 0) {
    throw new BuildingError("Korištena lokacija se ne briše.", 409, "BUILDING_IN_USE");
  }
  throw new BuildingError("Brisanje lokacije nije dostupno.", 409, "BUILDING_DELETE_FORBIDDEN");
}

export type ResolvedBuildingOrder = {
  customerId: string;
  buildingId: string;
  managementId: string;
  invoiceTo: InvoiceTo | null;
  createdCustomerId: string | null;
  createdBuildingId: string | null;
};

export async function resolveBuildingOrderParties(
  tx: Prisma.TransactionClient,
  companyId: string,
  input: {
    customerId?: string | null;
    buildingId?: string | null;
    invoiceTo?: string | null;
    createManager?: boolean;
    manager?: ManagerWriteInput;
    createBuilding?: boolean;
    building?: BuildingWriteInput;
  },
): Promise<ResolvedBuildingOrder> {
  const invoiceTo = parseInvoiceTo(input.invoiceTo);
  let createdCustomerId: string | null = null;
  let createdBuildingId: string | null = null;
  let managerId = trimOrNull(input.customerId) ?? trimOrNull(input.manager?.customerId);

  if (input.createManager) {
    const resolved = await resolveOrCreateManager(tx, companyId, {
      ...(input.manager ?? {}),
      customerId: managerId,
    });
    managerId = resolved.customer.id;
    if (resolved.created) createdCustomerId = resolved.customer.id;
  }

  let buildingId = trimOrNull(input.buildingId);

  if (input.createBuilding) {
    if (!managerId) {
      throw new BuildingError("Nalog zgrade zahtijeva upravitelja. Nema izmišljenog upravitelja.", 400, "MANAGER_REQUIRED");
    }
    if (!input.building) throw new BuildingError("Podaci zgrade su obavezni.");
    const created = await createBuildingWithManager(tx, companyId, managerId, input.building);
    buildingId = created.building.id;
    createdBuildingId = created.building.id;
  }

  if (!buildingId) {
    throw new BuildingError("Zgrada je obavezna za ovaj nalog.");
  }

  await loadBuildingForTenant(tx, companyId, buildingId);
  const management = await getActiveManagement(tx, companyId, buildingId);
  if (!management || management.manager.deletedAt) {
    throw new BuildingError("Zgrada nema aktivnog upravitelja. Nema izmišljenog upravitelja.", 400, "MANAGER_REQUIRED");
  }

  if (managerId && managerId !== management.managerCustomerId) {
    throw new BuildingError("Odabrani kupac nije aktualni upravitelj te zgrade.", 409, "MANAGER_MISMATCH");
  }

  return {
    customerId: management.managerCustomerId,
    buildingId,
    managementId: management.id,
    invoiceTo,
    createdCustomerId,
    createdBuildingId,
  };
}

export function buildingInputFromForm(form: FormData, prefix = "building"): BuildingWriteInput {
  const get = (key: string) => {
    const cap = key.charAt(0).toUpperCase() + key.slice(1);
    return String(form.get(`${prefix}${cap}`) ?? form.get(key) ?? "").trim();
  };
  return {
    name: get("name") || String(form.get("buildingName") ?? "").trim(),
    street: get("street") || String(form.get("buildingStreet") ?? "").trim(),
    postalCode: get("postalCode") || String(form.get("buildingPostalCode") ?? "").trim(),
    city: get("city") || String(form.get("buildingCity") ?? "").trim(),
    oib: get("oib") || String(form.get("buildingOib") ?? "").trim(),
    representativeName: get("representativeName"),
    representativePhone: get("representativePhone"),
    representativeEmail: get("representativeEmail"),
  };
}

export function managerInputFromForm(form: FormData): ManagerWriteInput {
  return {
    customerId: String(form.get("customerId") ?? form.get("managerCustomerId") ?? "").trim() || null,
    name: String(form.get("newManagerName") ?? form.get("managerName") ?? "").trim() || null,
    category: String(form.get("newManagerCategory") ?? form.get("managerCategory") ?? "").trim() || null,
    shortName: String(form.get("newManagerShortName") ?? "").trim() || null,
    oib: String(form.get("newManagerOib") ?? form.get("managerOib") ?? "").trim() || null,
    street: String(form.get("newManagerStreet") ?? "").trim() || null,
    postalCode: String(form.get("newManagerPostalCode") ?? "").trim() || null,
    city: String(form.get("newManagerCity") ?? "").trim() || null,
    email: String(form.get("newManagerEmail") ?? "").trim() || null,
    invoiceSuggestion: String(form.get("invoiceSuggestion") ?? "").trim() || null,
    deliveryEmails: String(form.get("deliveryEmails") ?? "").trim() || null,
  };
}

export type { CustomerCategory, CustomerCategoryValue };
