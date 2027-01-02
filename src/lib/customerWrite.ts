import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  CustomerIdentityError,
  isAllowIncomplete,
  normalizeCustomerIdentity,
  parseCustomerKind,
  presentOib,
  resolveWriteCategory,
  type CustomerIdentityInput,
  type NormalizedCustomerIdentity,
} from "@/lib/customerIdentity";
import { parseCustomerCategory, parseCustomerDataSource } from "@/lib/customerCategory";
import { customerOibDuplicatesEnabled } from "@/lib/customerOibUniqueness";
import {
  CustomerDuplicateError,
  CustomerWriteConflictError,
  confirmedMatchIds,
  findCustomersByPresentOib,
  hashWritePayload,
  isAllowDuplicateOib,
  lockCompanyOib,
  sameIdSet,
  type OibMatch,
} from "@/lib/customerDuplicates";

type Db = Prisma.TransactionClient | typeof prisma;

export type CustomerWriteOptions = {
  autoNotify?: boolean;
  allowIncomplete?: boolean;
  allowDuplicateOib?: boolean;
  confirmedMatchIds?: string[];
  requestKey?: string | null;
  operation?: string;
  actorAccountUserId?: string | null;
  dataSource?: string | null;
  sourceRecordKey?: string | null;
  lastVerifiedAt?: Date | null;
  categoryManuallySet?: boolean;
  categoryConfirmed?: boolean;
};

export type CustomerWriteResult = {
  id: string;
  name: string;
  shortName: string | null;
  oib: string | null;
  address: string | null;
  contactPerson: string | null;
  phone: string | null;
  category: string | null;
  type: string;
};

export class CustomerWriteRequestConflictError extends Error {
  status = 409;
  constructor() {
    super("Isti ključ zahtjeva već je korišten s drugim sadržajem.");
    this.name = "CustomerWriteRequestConflictError";
  }
}

const customerSelect = {
  id: true,
  name: true,
  shortName: true,
  oib: true,
  address: true,
  contactPerson: true,
  phone: true,
  category: true,
  type: true,
} as const;

function asWriteResult(row: CustomerWriteResult): CustomerWriteResult {
  return row;
}

/** Wrapper za starije čitače. Odluke upisa moraju koristiti findCustomersByPresentOib. */
export async function findCustomerByPresentOib(
  db: Db,
  companyId: string,
  oib: string | null | undefined,
  excludeCustomerId?: string,
) {
  const matches = await findCustomersByPresentOib(db, companyId, oib, excludeCustomerId);
  return matches[0] ?? null;
}

function readFormField(form: FormData, prefix: string, key: string): string {
  if (!prefix) return String(form.get(key) ?? "").trim();
  const cap = key.charAt(0).toUpperCase() + key.slice(1);
  return String(form.get(`${prefix}${cap}`) ?? form.get(key) ?? "").trim();
}

function readFormFlag(form: FormData, prefix: string, key: string): boolean {
  return isAllowIncomplete(readFormField(form, prefix, key) || form.get(prefix ? `${prefix}${key.charAt(0).toUpperCase()}${key.slice(1)}` : key));
}

export function identityFromForm(form: FormData, prefix = ""): CustomerIdentityInput {
  const get = (key: string) => readFormField(form, prefix, key);
  const category = parseCustomerCategory(get("category") || get("customerCategory"));
  const type = parseCustomerKind(get("type") || get("customerType"));
  if (!category && !type) {
    throw new CustomerIdentityError("Odaberi kategoriju kupca.");
  }
  return {
    type: type ?? undefined,
    category: category ?? undefined,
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
    allowIncomplete: readFormFlag(form, prefix, "allowIncomplete"),
  };
}

export function writeOptionsFromForm(form: FormData, prefix = ""): CustomerWriteOptions {
  const get = (key: string) => readFormField(form, prefix, key);
  return {
    allowIncomplete: isAllowIncomplete(get("allowIncomplete")),
    allowDuplicateOib: isAllowDuplicateOib(get("allowDuplicateOib")),
    confirmedMatchIds: confirmedMatchIds(get("confirmedMatchIds") || form.getAll(prefix ? `${prefix}ConfirmedMatchId` : "confirmedMatchId")),
    requestKey: get("requestKey") || null,
    dataSource: get("dataSource") || null,
    sourceRecordKey: get("sourceRecordKey") || null,
    categoryConfirmed: isAllowIncomplete(get("categoryConfirmed")),
  };
}

export function writeOptionsFromBody(body: Record<string, unknown> | null | undefined): CustomerWriteOptions {
  const src = body ?? {};
  return {
    allowIncomplete: isAllowIncomplete(src.allowIncomplete),
    allowDuplicateOib: isAllowDuplicateOib(src.allowDuplicateOib),
    confirmedMatchIds: confirmedMatchIds(src.confirmedMatchIds),
    requestKey: String(src.requestKey ?? "").trim() || null,
    dataSource: String(src.dataSource ?? "").trim() || null,
    sourceRecordKey: String(src.sourceRecordKey ?? "").trim() || null,
    categoryConfirmed: isAllowIncomplete(src.categoryConfirmed),
  };
}

async function withWriteTx<T>(db: Db, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  if ("$transaction" in db && typeof db.$transaction === "function") {
    return db.$transaction((tx) => fn(tx));
  }
  return fn(db as Prisma.TransactionClient);
}

async function replayWriteRequest(
  tx: Prisma.TransactionClient,
  companyId: string,
  operation: string,
  requestKey: string | null | undefined,
  payloadHash: string,
): Promise<CustomerWriteResult | null> {
  if (!requestKey) return null;
  const existing = await tx.customerWriteRequest.findUnique({
    where: { companyId_operation_requestKey: { companyId, operation, requestKey } },
  });
  if (!existing) return null;
  if (existing.payloadHash !== payloadHash) throw new CustomerWriteRequestConflictError();
  return existing.resultJson as CustomerWriteResult;
}

async function storeWriteRequest(
  tx: Prisma.TransactionClient,
  companyId: string,
  operation: string,
  requestKey: string | null | undefined,
  payloadHash: string,
  result: CustomerWriteResult,
) {
  if (!requestKey) return;
  try {
    await tx.customerWriteRequest.create({
      data: { companyId, operation, requestKey, payloadHash, resultJson: result },
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && (error as { code: string }).code === "P2002") {
      const replayed = await replayWriteRequest(tx, companyId, operation, requestKey, payloadHash);
      if (replayed) return;
    }
    throw error;
  }
}

async function assertOibMatches(
  tx: Prisma.TransactionClient,
  companyId: string,
  oib: string | null,
  options: CustomerWriteOptions,
  excludeCustomerId?: string,
): Promise<OibMatch[]> {
  if (!oib) return [];
  await lockCompanyOib(tx, companyId, oib);
  const matches = await findCustomersByPresentOib(tx, companyId, oib, excludeCustomerId);
  if (matches.length === 0) return matches;
  const confirmed = confirmedMatchIds(options.confirmedMatchIds ?? []);
  const currentIds = matches.map((item) => item.id);
  if (!options.allowDuplicateOib) {
    throw new CustomerDuplicateError(matches);
  }
  if (!(await customerOibDuplicatesEnabled(tx))) {
    throw new CustomerDuplicateError(matches);
  }
  if (!sameIdSet(confirmed, currentIds)) {
    throw new CustomerWriteConflictError(matches);
  }
  return matches;
}

async function recordDecision(
  tx: Prisma.TransactionClient,
  companyId: string,
  customerId: string,
  kind: string,
  actorAccountUserId: string | null | undefined,
  payload: Prisma.InputJsonValue,
) {
  await tx.customerDecision.create({
    data: {
      companyId,
      customerId,
      kind,
      actorAccountUserId: actorAccountUserId ?? null,
      payload,
    },
  });
}

function payloadForHash(input: CustomerIdentityInput, options: CustomerWriteOptions, extra?: Record<string, unknown>) {
  return {
    input: {
      category: resolveWriteCategory(input),
      type: input.type ?? null,
      name: input.name ?? null,
      firstName: input.firstName ?? null,
      lastName: input.lastName ?? null,
      shortName: input.shortName ?? null,
      oib: presentOib(input.oib),
      street: input.street ?? null,
      postalCode: input.postalCode ?? null,
      city: input.city ?? null,
      contactPerson: input.contactPerson ?? null,
      phone: input.phone ?? null,
      email: input.email ?? null,
      allowIncomplete: Boolean(options.allowIncomplete || isAllowIncomplete(input.allowIncomplete)),
    },
    allowDuplicateOib: Boolean(options.allowDuplicateOib),
    confirmedMatchIds: confirmedMatchIds(options.confirmedMatchIds ?? []),
    extra: extra ?? null,
  };
}

export async function createTenantCustomer(
  db: Db,
  companyId: string,
  input: CustomerIdentityInput,
  extra?: CustomerWriteOptions,
): Promise<CustomerWriteResult> {
  const options: CustomerWriteOptions = {
    ...extra,
    allowIncomplete: Boolean(extra?.allowIncomplete || isAllowIncomplete(input.allowIncomplete)),
    operation: extra?.operation ?? "customers.create",
  };
  const data = normalizeCustomerIdentity({ ...input, allowIncomplete: options.allowIncomplete });
  const payloadHash = hashWritePayload(payloadForHash(input, options, { autoNotify: extra?.autoNotify ?? false }));

  return withWriteTx(db, async (tx) => {
    const replayed = await replayWriteRequest(tx, companyId, options.operation!, options.requestKey, payloadHash);
    if (replayed) return replayed;

    const matches = await assertOibMatches(tx, companyId, data.oib, options);
    const dataSource = parseCustomerDataSource(options.dataSource) ?? "MANUAL";

    let created: CustomerWriteResult;
    try {
      created = await tx.customer.create({
        data: {
          companyId,
          type: data.type,
          category: data.category,
          categoryReviewRequired: false,
          categoryManuallySet: options.categoryManuallySet ?? true,
          dataSource,
          sourceRecordKey: options.sourceRecordKey ?? null,
          lastVerifiedAt: options.lastVerifiedAt ?? null,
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
        select: customerSelect,
      });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && (error as { code: string }).code === "P2002" && data.oib) {
        throw new CustomerDuplicateError(matches);
      }
      throw error;
    }

    if (data.incomplete) {
      await recordDecision(tx, companyId, created.id, "INCOMPLETE_CREATE", options.actorAccountUserId, {
        missing: data.missing,
        category: data.category,
      });
    }
    if (matches.length > 0) {
      await recordDecision(tx, companyId, created.id, "DUPLICATE_OIB_EXCEPTION", options.actorAccountUserId, {
        oib: data.oib,
        matchIds: matches.map((item) => item.id),
      });
    }

    const result = asWriteResult(created);
    await storeWriteRequest(tx, companyId, options.operation!, options.requestKey, payloadHash, result);
    return result;
  });
}

export async function updateTenantCustomerIdentity(
  db: Db,
  companyId: string,
  customerId: string,
  input: CustomerIdentityInput & { existingOib: string | null; existingCategory?: string | null },
  extra?: CustomerWriteOptions,
) {
  const options: CustomerWriteOptions = {
    ...extra,
    allowIncomplete: Boolean(extra?.allowIncomplete || isAllowIncomplete(input.allowIncomplete)),
    operation: extra?.operation ?? "customers.update",
  };

  return withWriteTx(db, async (tx) => {
    const existing = await tx.customer.findFirst({
      where: { id: customerId, companyId, deletedAt: null },
      select: {
        id: true,
        oib: true,
        category: true,
        type: true,
        categoryReviewRequired: true,
        address: true,
        street: true,
        postalCode: true,
        city: true,
      },
    });
    if (!existing) throw new CustomerIdentityError("Kupac ne postoji.");

    const incomingOib = presentOib(input.oib);
    const lockedOib = presentOib(input.existingOib) ?? presentOib(existing.oib);
    if (lockedOib && incomingOib && incomingOib !== lockedOib) {
      throw new CustomerIdentityError("OIB se ne može mijenjati.");
    }
    const nextOib = lockedOib ?? incomingOib;

    // Stare LEGAL kartice ne pretvarati u Tvrtku. Kategorija samo iz izričitog izbora ili postojećeg polja.
    const requestedCategory = parseCustomerCategory(input.category);
    const nextCategory = requestedCategory ?? parseCustomerCategory(existing.category);
    const data = normalizeCustomerIdentity({
      ...input,
      oib: nextOib,
      category: nextCategory,
      type: nextCategory ? undefined : parseCustomerKind(String(input.type ?? existing.type)),
      allowIncomplete: options.allowIncomplete || existing.categoryReviewRequired || !nextCategory,
    });

    const payloadHash = hashWritePayload(
      payloadForHash({ ...input, oib: nextOib, category: data.category }, options, { customerId }),
    );
    const replayed = await replayWriteRequest(tx, companyId, options.operation!, options.requestKey, payloadHash);
    if (replayed) return { identity: data, result: replayed };

    if (!lockedOib && data.oib) {
      const matches = await assertOibMatches(tx, companyId, data.oib, options, customerId);
      if (matches.length > 0) {
        await recordDecision(tx, companyId, customerId, "DUPLICATE_OIB_EXCEPTION", options.actorAccountUserId, {
          oib: data.oib,
          matchIds: matches.map((item) => item.id),
        });
      }
    }

    if (data.incomplete) {
      await recordDecision(tx, companyId, customerId, "INCOMPLETE_UPDATE", options.actorAccountUserId, {
        missing: data.missing,
        category: data.category,
      });
    }

    const reviewWasRequired = existing.categoryReviewRequired || !existing.category;
    const categoryConfirmed = Boolean(requestedCategory) && (!reviewWasRequired || options.categoryConfirmed !== false);
    const structuredEmpty = !data.street && !data.postalCode && !data.city;
    const keepLegacyAddress = structuredEmpty
      && Boolean(existing.address)
      && !existing.street
      && !existing.postalCode
      && !existing.city;
    try {
      await tx.customer.update({
        where: { id: customerId },
        data: {
          type: data.type,
          category: data.category,
          categoryReviewRequired: categoryConfirmed ? false : existing.categoryReviewRequired,
          categoryManuallySet: categoryConfirmed ? true : undefined,
          name: data.name,
          shortName: data.shortName,
          oib: data.oib,
          street: data.street,
          postalCode: data.postalCode,
          city: data.city,
          address: keepLegacyAddress ? existing.address : data.address,
          contactPerson: data.contactPerson,
          phone: data.phone,
          email: data.email,
        },
      });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && (error as { code: string }).code === "P2002" && data.oib) {
        throw new CustomerDuplicateError([]);
      }
      throw error;
    }

    const result = await tx.customer.findFirstOrThrow({
      where: { id: customerId, companyId },
      select: customerSelect,
    });
    await storeWriteRequest(tx, companyId, options.operation!, options.requestKey, payloadHash, result);
    return { identity: data, result };
  });
}

export function isUniqueConstraintError(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && (error as { code: string }).code === "P2002");
}

export function customerWriteErrorStatus(error: unknown): number | null {
  if (error instanceof CustomerDuplicateError || error instanceof CustomerWriteConflictError) return 409;
  if (error instanceof CustomerWriteRequestConflictError) return 409;
  if (isUniqueConstraintError(error)) return 409;
  if (error instanceof CustomerIdentityError) return error.message.includes("već postoji") ? 409 : 400;
  return null;
}

export function customerWriteErrorBody(error: unknown): { error: string; matches?: OibMatch[]; missing?: string[] } | null {
  if (error instanceof CustomerDuplicateError || error instanceof CustomerWriteConflictError) {
    return { error: error.message, matches: error.matches };
  }
  if (error instanceof CustomerWriteRequestConflictError) {
    return { error: error.message };
  }
  if (isUniqueConstraintError(error)) {
    return { error: "Kupac s tim OIB-om već postoji" };
  }
  if (error instanceof CustomerIdentityError) {
    return { error: error.message, missing: error.missing.length ? error.missing : undefined };
  }
  return null;
}

export type { NormalizedCustomerIdentity };
