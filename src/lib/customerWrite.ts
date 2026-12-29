import type { Prisma } from "@prisma/client";
import {
  CustomerIdentityError,
  normalizeCustomerIdentity,
  parseCustomerKind,
  presentOib,
  type CustomerIdentityInput,
  type NormalizedCustomerIdentity,
} from "@/lib/customerIdentity";

type Db = Prisma.TransactionClient | typeof import("@/lib/prisma").prisma;

export async function findCustomerByPresentOib(
  db: Db,
  companyId: string,
  oib: string | null | undefined,
  excludeCustomerId?: string,
) {
  const present = presentOib(oib);
  if (!present) return null;
  return db.customer.findFirst({
    where: {
      companyId,
      oib: present,
      deletedAt: null,
      ...(excludeCustomerId ? { NOT: { id: excludeCustomerId } } : {}),
    },
    select: { id: true, name: true, shortName: true, oib: true, address: true, contactPerson: true, phone: true },
  });
}

export async function createTenantCustomer(
  db: Db,
  companyId: string,
  input: CustomerIdentityInput,
  extra?: { autoNotify?: boolean },
) {
  const data = normalizeCustomerIdentity(input);
  if (data.oib) {
    const existing = await findCustomerByPresentOib(db, companyId, data.oib);
    if (existing) {
      throw new CustomerIdentityError("Kupac s tim OIB-om već postoji u tvrtki.");
    }
  }

  return db.customer.create({
    data: {
      companyId,
      type: data.type,
      name: data.name,
      shortName: data.shortName,
      oib: data.oib,
      street: data.street,
      postalCode: data.postalCode,
      city: data.city,
      address: data.address,
      contactPerson: data.contactPerson,
      phone: data.phone,
      email: data.email,
      autoNotify: extra?.autoNotify ?? false,
    },
    select: {
      id: true,
      name: true,
      shortName: true,
      oib: true,
      address: true,
      contactPerson: true,
      phone: true,
    },
  });
}

function readFormField(form: FormData, prefix: string, key: string): string {
  if (!prefix) return String(form.get(key) ?? "").trim();
  const cap = key.charAt(0).toUpperCase() + key.slice(1);
  return String(form.get(`${prefix}${cap}`) ?? form.get(key) ?? "").trim();
}

export function identityFromForm(form: FormData, prefix = ""): CustomerIdentityInput {
  const get = (key: string) => readFormField(form, prefix, key);
  const type = parseCustomerKind(get("type") || get("customerType"));
  if (!type) {
    throw new CustomerIdentityError("Odaberi vrstu kupca.");
  }
  return {
    type,
    name: get("name"),
    firstName: get("firstName"),
    lastName: get("lastName"),
    shortName: get("shortName"),
    oib: get("oib"),
    street: get("street"),
    postalCode: get("postalCode"),
    city: get("city"),
    contactPerson: get("contactPerson"),
    phone: get("phone"),
    email: get("email"),
  };
}

export async function updateTenantCustomerIdentity(
  db: Db,
  companyId: string,
  customerId: string,
  input: CustomerIdentityInput & { existingOib: string | null },
) {
  const nextOib = presentOib(input.existingOib) ?? presentOib(input.oib);
  const data = normalizeCustomerIdentity({ ...input, oib: nextOib });
  if (!presentOib(input.existingOib) && data.oib) {
    const duplicate = await findCustomerByPresentOib(db, companyId, data.oib, customerId);
    if (duplicate) {
      throw new CustomerIdentityError("Kupac s tim OIB-om već postoji u tvrtki.");
    }
  }
  return data;
}

export type { NormalizedCustomerIdentity };
