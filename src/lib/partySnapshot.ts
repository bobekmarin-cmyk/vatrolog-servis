import type { Prisma } from "@prisma/client";
import { composeAddress } from "@/lib/customerIdentity";
import { customerDisplayName } from "@/lib/customerDisplay";
import { prisma } from "@/lib/prisma";

export const PARTY_SNAPSHOT_VERSION = 1;

export type PartyIdentity = {
  id: string | null;
  name: string;
  shortName: string | null;
  oib: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  address: string | null;
  email: string | null;
  category: string | null;
};

export type PartySnapshot = {
  version: number;
  capturedAt: string;
  customer: PartyIdentity;
  department: { id: string; name: string; email: string | null } | null;
  building: PartyIdentity | null;
  manager: PartyIdentity | null;
  invoiceTo: "BUILDING" | "MANAGER" | null;
  managementId: string | null;
};

export type PartyDisplay = {
  displayName: string;
  fullName: string;
  oib: string | null;
  address: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  department: string | null;
  buildingName: string | null;
  buildingAddress: string | null;
  buildingOib: string | null;
  managerName: string | null;
  managerOib: string | null;
  incompleteWarning: string | null;
};

type Db = Prisma.TransactionClient | typeof prisma;

const customerSelect = {
  id: true,
  name: true,
  shortName: true,
  oib: true,
  street: true,
  postalCode: true,
  city: true,
  address: true,
  email: true,
  category: true,
  contactPerson: true,
  phone: true,
} as const;

export function emptyPartyIdentity(): PartyIdentity {
  return {
    id: null,
    name: "",
    shortName: null,
    oib: null,
    street: null,
    postalCode: null,
    city: null,
    address: null,
    email: null,
    category: null,
  };
}

function identityFromCustomer(row: {
  id: string;
  name: string;
  shortName: string | null;
  oib: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  address: string | null;
  email: string | null;
  category: string | null;
} | null): PartyIdentity {
  if (!row) return emptyPartyIdentity();
  return {
    id: row.id,
    name: row.name,
    shortName: row.shortName,
    oib: row.oib,
    street: row.street,
    postalCode: row.postalCode,
    city: row.city,
    address: row.address ?? composeAddress(row.street, row.postalCode, row.city),
    email: row.email,
    category: row.category,
  };
}

function identityFromBuilding(row: {
  id: string;
  name: string;
  oib: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  address: string | null;
} | null): PartyIdentity | null {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    shortName: null,
    oib: row.oib,
    street: row.street,
    postalCode: row.postalCode,
    city: row.city,
    address: row.address ?? composeAddress(row.street, row.postalCode, row.city),
    email: null,
    category: null,
  };
}

export function parsePartySnapshot(value: unknown): PartySnapshot | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<PartySnapshot>;
  if (raw.version !== PARTY_SNAPSHOT_VERSION || !raw.customer || typeof raw.customer !== "object") {
    return null;
  }
  return {
    version: PARTY_SNAPSHOT_VERSION,
    capturedAt: typeof raw.capturedAt === "string" ? raw.capturedAt : "",
    customer: { ...emptyPartyIdentity(), ...raw.customer },
    department: raw.department ?? null,
    building: raw.building ? { ...emptyPartyIdentity(), ...raw.building } : null,
    manager: raw.manager ? { ...emptyPartyIdentity(), ...raw.manager } : null,
    invoiceTo: raw.invoiceTo === "BUILDING" || raw.invoiceTo === "MANAGER" ? raw.invoiceTo : null,
    managementId: raw.managementId ?? null,
  };
}

export async function capturePartySnapshot(
  db: Db,
  workOrderId: string,
  capturedAt = new Date(),
): Promise<PartySnapshot> {
  const order = await db.workOrder.findUnique({
    where: { id: workOrderId },
    select: {
      customerId: true,
      departmentId: true,
      buildingId: true,
      managementId: true,
      invoiceTo: true,
      customer: { select: customerSelect },
      department: { select: { id: true, name: true, email: true } },
      building: {
        select: {
          id: true, name: true, oib: true, street: true, postalCode: true, city: true, address: true,
        },
      },
      management: {
        select: {
          id: true,
          managerCustomerId: true,
          manager: { select: customerSelect },
        },
      },
    },
  });
  if (!order) throw new Error("ORDER_NOT_FOUND");

  const managerRow = order.buildingId
    ? (order.management?.manager ?? order.customer)
    : null;

  return {
    version: PARTY_SNAPSHOT_VERSION,
    capturedAt: capturedAt.toISOString(),
    customer: identityFromCustomer(order.customer),
    department: order.department
      ? { id: order.department.id, name: order.department.name, email: order.department.email }
      : null,
    building: identityFromBuilding(order.building),
    manager: managerRow ? identityFromCustomer(managerRow) : null,
    invoiceTo: order.invoiceTo,
    managementId: order.managementId,
  };
}

export function partyDisplayFromSnapshot(
  snapshot: PartySnapshot,
  live?: {
    contactPerson?: string | null;
    phone?: string | null;
    incompleteWarning?: string | null;
  },
): PartyDisplay {
  const manager = snapshot.manager ?? snapshot.customer;
  const building = snapshot.building;
  const contractual = snapshot.building ? manager : snapshot.customer;
  return {
    displayName: customerDisplayName(contractual),
    fullName: contractual.name,
    oib: contractual.oib,
    address: contractual.address,
    street: contractual.street,
    postalCode: contractual.postalCode,
    city: contractual.city,
    contactPerson: live?.contactPerson ?? null,
    phone: live?.phone ?? null,
    email: contractual.email,
    department: snapshot.department?.name ?? null,
    buildingName: building?.name ?? null,
    buildingAddress: building?.address ?? null,
    buildingOib: building?.oib?.trim() ? building.oib : null,
    managerName: snapshot.building ? customerDisplayName(manager) : null,
    managerOib: snapshot.building ? manager.oib : null,
    incompleteWarning: live?.incompleteWarning ?? null,
  };
}

export function snapshotJson(snapshot: PartySnapshot): Prisma.InputJsonValue {
  return snapshot as unknown as Prisma.InputJsonValue;
}

/** Povijesni prikaz: za zaključani nalog koristi snimku, inače žive podatke. */
export function overlayPartyDisplay<T extends {
  displayName: string;
  fullName: string;
  oib: string | null;
  address: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  email: string | null;
  department: string | null;
}>(
  live: T,
  snapshot: PartySnapshot | null,
  incompleteWarning?: string | null,
): T & {
  buildingName: string | null;
  buildingAddress: string | null;
  buildingOib: string | null;
  managerName: string | null;
  managerOib: string | null;
  incompleteWarning: string | null;
} {
  if (!snapshot) {
    return {
      ...live,
      buildingName: null,
      buildingAddress: null,
      buildingOib: null,
      managerName: null,
      managerOib: null,
      incompleteWarning: incompleteWarning ?? null,
    };
  }
  const display = partyDisplayFromSnapshot(snapshot, {
    contactPerson: "contactPerson" in live ? (live as { contactPerson?: string | null }).contactPerson : null,
    phone: "phone" in live ? (live as { phone?: string | null }).phone : null,
    incompleteWarning,
  });
  return {
    ...live,
    displayName: display.displayName,
    fullName: display.fullName,
    oib: display.oib,
    address: display.address,
    street: display.street,
    postalCode: display.postalCode,
    city: display.city,
    email: display.email,
    department: display.department,
    buildingName: display.buildingName,
    buildingAddress: display.buildingAddress,
    buildingOib: display.buildingOib,
    managerName: display.managerName,
    managerOib: display.managerOib,
    incompleteWarning: display.incompleteWarning,
  };
}
