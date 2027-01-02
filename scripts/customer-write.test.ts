/**
 * Upisi kupaca na izoliranoj bazi vatrolog_kupci_test.
 * node --env-file=.env --import tsx --test scripts/customer-write.test.ts
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { prisma } from "../src/lib/prisma";
import { CustomerDuplicateError, CustomerWriteConflictError } from "../src/lib/customerDuplicates";
import {
  createTenantCustomer,
  CustomerWriteRequestConflictError,
} from "../src/lib/customerWrite";

const OIB = "12345678903";

async function verifyIsolatedDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/vatrolog_kupci_test");
  const [db] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal(db.name, "vatrolog_kupci_test");
}

let companyId = "";

before(async () => {
  await verifyIsolatedDatabase();
  const company = await prisma.company.create({
    data: {
      name: "Write test tvrtka",
      oib: "11111111119",
      serviceCode: `W${Date.now().toString().slice(-4)}`,
      usernameSlug: `write${Date.now().toString().slice(-6)}`,
      street: "Test 1",
      city: "Zagreb",
      postalCode: "10000",
      iban: "HR0000000000000000002",
    },
  });
  companyId = company.id;
});

after(async () => {
  if (!companyId) return;
  await prisma.customerDecision.deleteMany({ where: { companyId } });
  await prisma.customerWriteRequest.deleteMany({ where: { companyId } });
  await prisma.customer.deleteMany({ where: { companyId } });
  await prisma.company.delete({ where: { id: companyId } }).catch(() => undefined);
  await prisma.$disconnect();
});

function completeCompany(name: string) {
  return {
    category: "COMPANY" as const,
    name,
    oib: OIB,
    street: "Ilica 1",
    postalCode: "10000",
    city: "Zagreb",
  };
}

test("incomplete create stores a recognizable customer", async () => {
  const created = await createTenantCustomer(
    prisma,
    companyId,
    { category: "COMPANY", name: "Nepotpuni write", allowIncomplete: true },
    { allowIncomplete: true, requestKey: randomUUID(), operation: "customers.create" },
  );
  assert.equal(created.name, "Nepotpuni write");
  assert.equal(created.oib, null);
  const row = await prisma.customer.findFirst({ where: { id: created.id, companyId } });
  assert.equal(row?.category, "COMPANY");
});

test("repeated requestKey returns the same customer", async () => {
  const requestKey = randomUUID();
  const input = {
    category: "PERSON" as const,
    firstName: "Ana",
    lastName: "Anić",
  };
  const first = await createTenantCustomer(prisma, companyId, input, {
    requestKey,
    operation: "customers.create",
  });
  const second = await createTenantCustomer(prisma, companyId, input, {
    requestKey,
    operation: "customers.create",
  });
  assert.equal(second.id, first.id);
  const count = await prisma.customer.count({ where: { companyId, name: "Ana Anić" } });
  assert.equal(count, 1);

  await assert.rejects(
    () =>
      createTenantCustomer(
        prisma,
        companyId,
        { ...input, lastName: "Horvat" },
        { requestKey, operation: "customers.create" },
      ),
    CustomerWriteRequestConflictError,
  );
});

test("concurrent creates of the same OIB do not silently merge", async () => {
  const results = await Promise.allSettled([
    createTenantCustomer(prisma, companyId, completeCompany("Race A"), {
      requestKey: randomUUID(),
      operation: "customers.create",
    }),
    createTenantCustomer(prisma, companyId, completeCompany("Race B"), {
      requestKey: randomUUID(),
      operation: "customers.create",
    }),
  ]);
  const fulfilled = results.filter((item) => item.status === "fulfilled");
  const rejected = results.filter((item) => item.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  const reason = (rejected[0] as PromiseRejectedResult).reason;
  assert.equal(reason instanceof CustomerDuplicateError || reason instanceof CustomerWriteConflictError || reason?.code === "P2002", true);
  const count = await prisma.customer.count({ where: { companyId, oib: OIB, deletedAt: null } });
  assert.equal(count, 1);
});

test("confirmed duplicate OIB saves a second craft after uniqueness is dropped", async () => {
  const existing = await prisma.customer.findMany({
    where: { companyId, oib: OIB, deletedAt: null },
    select: { id: true },
  });
  assert.equal(existing.length, 1);
  const requestKey = randomUUID();
  const created = await createTenantCustomer(prisma, companyId, completeCompany("Drugi isti OIB"), {
    allowDuplicateOib: true,
    confirmedMatchIds: existing.map((row) => row.id),
    requestKey,
    operation: "customers.create",
  });
  assert.notEqual(created.id, existing[0].id);
  const replay = await createTenantCustomer(prisma, companyId, completeCompany("Drugi isti OIB"), {
    allowDuplicateOib: true,
    confirmedMatchIds: existing.map((row) => row.id),
    requestKey,
    operation: "customers.create",
  });
  assert.equal(replay.id, created.id);
  const count = await prisma.customer.count({ where: { companyId, oib: OIB, deletedAt: null } });
  assert.equal(count, 2);
});

test("stale confirmed match set returns 409 without writing", async () => {
  const existing = await prisma.customer.findMany({
    where: { companyId, oib: OIB, deletedAt: null },
    select: { id: true },
  });
  await assert.rejects(
    () =>
      createTenantCustomer(prisma, companyId, completeCompany("Treći isti OIB"), {
        allowDuplicateOib: true,
        confirmedMatchIds: [existing[0].id],
        requestKey: randomUUID(),
        operation: "customers.create",
      }),
    (error: unknown) => error instanceof CustomerWriteConflictError,
  );
  const count = await prisma.customer.count({ where: { companyId, oib: OIB, deletedAt: null } });
  assert.equal(count, 2);
});
