/**
 * Dopuna kategorije na izoliranoj bazi vatrolog_dopuna_kategorije_test.
 * Nikad vatrolog_db ni postojeće preview baze.
 *
 *   DATABASE_URL=postgresql://vatrolog:vatrolog@127.0.0.1:5432/vatrolog_dopuna_kategorije_test \
 *   node --import tsx --test scripts/dopuna-kategorije.test.ts
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { prisma } from "../src/lib/prisma";
import { assessCustomerCompleteness } from "../src/lib/customerCompleteness";
import { updateTenantCustomerIdentity } from "../src/lib/customerWrite";
import { CustomerIdentityError } from "../src/lib/customerIdentity";

const TEST_OIB = "26010100010";
const OTHER_OIB = "26010100028";

function assertIsolatedUrl(raw: string | undefined, expectedDb: string) {
  const url = new URL(raw ?? "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, `/${expectedDb}`);
  assert.equal(url.pathname.includes("vatrolog_db"), false);
}

async function verifyRuntimeDatabase() {
  assertIsolatedUrl(process.env.DATABASE_URL, "vatrolog_dopuna_kategorije_test");
  if (process.env.PUBLIC_REGISTERS_DATABASE_URL) {
    const registers = new URL(process.env.PUBLIC_REGISTERS_DATABASE_URL);
    assert.equal(registers.pathname.includes("vatrolog_db"), false);
    assert.notEqual(registers.pathname, "/vatrolog_kupci_public");
  }
  const [db] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal(db.name, "vatrolog_dopuna_kategorije_test");
}

let companyId = "";
let otherCompanyId = "";
let customerId = "";

before(async () => {
  await verifyRuntimeDatabase();
  const company = await prisma.company.create({
    data: {
      name: "Dopuna test tvrtka",
      oib: "26010100036",
      serviceCode: `D${Date.now().toString().slice(-4)}`,
      usernameSlug: `dopuna${Date.now().toString().slice(-5)}`,
      street: "Test 1",
      city: "Zagreb",
      postalCode: "10000",
      iban: "HR0000000000000000002",
    },
  });
  companyId = company.id;
  const other = await prisma.company.create({
    data: {
      name: "Druga dopuna tvrtka",
      oib: "26010100997",
      serviceCode: `E${Date.now().toString().slice(-4)}`,
      usernameSlug: `dopdr${Date.now().toString().slice(-5)}`,
      street: "Test 2",
      city: "Split",
      postalCode: "21000",
      iban: "HR0000000000000000003",
    },
  });
  otherCompanyId = other.id;

  const customer = await prisma.customer.create({
    data: {
      companyId,
      type: "LEGAL",
      category: null,
      categoryReviewRequired: true,
      categoryManuallySet: false,
      dataSource: "UNKNOWN",
      name: "Stari pravni subjekt",
      shortName: "Stari pravni",
      oib: TEST_OIB,
      street: null,
      postalCode: null,
      city: null,
      address: "Ilica 9, 10000 Zagreb",
      contactPerson: "Kontakt Fixture",
      phone: "01 000 000",
      email: "fixture.dopuna@example.test",
      note: "Sačuvaj napomenu",
      autoNotify: true,
      discountServicesPct: 5,
      discountLabelsPct: 2.5,
      discountPartsPct: 1,
    },
  });
  customerId = customer.id;
});

after(async () => {
  if (companyId) {
    await prisma.customerDecision.deleteMany({ where: { companyId } });
    await prisma.customerWriteRequest.deleteMany({ where: { companyId } });
    await prisma.customer.deleteMany({ where: { companyId } });
    await prisma.company.delete({ where: { id: companyId } }).catch(() => undefined);
  }
  if (otherCompanyId) {
    await prisma.customer.deleteMany({ where: { companyId: otherCompanyId } });
    await prisma.company.delete({ where: { id: otherCompanyId } }).catch(() => undefined);
  }
  await prisma.$disconnect();
});

test("unclassified LEGAL stays incomplete until category is confirmed", async () => {
  await verifyRuntimeDatabase();
  const row = await prisma.customer.findFirstOrThrow({ where: { id: customerId, companyId } });
  const completeness = assessCustomerCompleteness({
    customer: {
      category: row.category,
      categoryReviewRequired: row.categoryReviewRequired,
      name: row.name,
      oib: row.oib,
      street: row.street,
      postalCode: row.postalCode,
      city: row.city,
    },
  });
  assert.equal(completeness.complete, false);
  assert.ok(completeness.missing.includes("Potvrđena kategorija"));
});

test("update without explicit category does not auto-classify LEGAL as COMPANY", async () => {
  await verifyRuntimeDatabase();
  await updateTenantCustomerIdentity(
    prisma,
    companyId,
    customerId,
    {
      type: "LEGAL",
      category: null,
      name: "Stari pravni subjekt",
      shortName: "Stari pravni",
      oib: TEST_OIB,
      existingOib: TEST_OIB,
      street: "",
      postalCode: "",
      city: "",
      contactPerson: "Kontakt Fixture",
      phone: "01 000 000",
      email: "fixture.dopuna@example.test",
      allowIncomplete: true,
    },
    { allowIncomplete: true, categoryConfirmed: false, operation: "customers.update" },
  );
  const row = await prisma.customer.findFirstOrThrow({ where: { id: customerId, companyId } });
  assert.equal(row.category, null);
  assert.equal(row.categoryReviewRequired, true);
  assert.equal(row.categoryManuallySet, false);
  assert.equal(row.type, "LEGAL");
  assert.equal(row.oib, TEST_OIB);
  assert.equal(row.email, "fixture.dopuna@example.test");
  assert.equal(row.address, "Ilica 9, 10000 Zagreb");
  assert.equal(row.street, null);
  assert.equal(row.note, "Sačuvaj napomenu");
  assert.equal(Number(row.discountServicesPct), 5);
});

test("explicit category confirmation preserves master data and does not change OIB", async () => {
  await verifyRuntimeDatabase();
  await assert.rejects(
    () =>
      updateTenantCustomerIdentity(
        prisma,
        companyId,
        customerId,
        {
          type: "LEGAL",
          category: "COMPANY",
          name: "Stari pravni subjekt",
          oib: OTHER_OIB,
          existingOib: TEST_OIB,
          allowIncomplete: true,
        },
        { allowIncomplete: true, categoryConfirmed: true, operation: "customers.update" },
      ),
    (error: unknown) => error instanceof CustomerIdentityError,
  );

  await updateTenantCustomerIdentity(
    prisma,
    companyId,
    customerId,
    {
      type: "LEGAL",
      category: "COMPANY",
      name: "Stari pravni subjekt",
      shortName: "Stari pravni",
      oib: TEST_OIB,
      existingOib: TEST_OIB,
      street: "",
      postalCode: "",
      city: "",
      contactPerson: "Kontakt Fixture",
      phone: "01 000 000",
      email: "fixture.dopuna@example.test",
      allowIncomplete: true,
    },
    { allowIncomplete: true, categoryConfirmed: true, operation: "customers.update" },
  );

  const row = await prisma.customer.findFirstOrThrow({ where: { id: customerId, companyId } });
  assert.equal(row.category, "COMPANY");
  assert.equal(row.categoryReviewRequired, false);
  assert.equal(row.categoryManuallySet, true);
  assert.equal(row.type, "LEGAL");
  assert.equal(row.oib, TEST_OIB);
  assert.equal(row.dataSource, "UNKNOWN");
  assert.equal(row.email, "fixture.dopuna@example.test");
  assert.equal(row.contactPerson, "Kontakt Fixture");
  assert.equal(row.phone, "01 000 000");
  assert.equal(row.note, "Sačuvaj napomenu");
  assert.equal(row.autoNotify, true);
  assert.equal(Number(row.discountServicesPct), 5);
  assert.equal(Number(row.discountLabelsPct), 2.5);
  assert.equal(Number(row.discountPartsPct), 1);
  assert.equal(row.address, "Ilica 9, 10000 Zagreb");
  assert.equal(row.street, null);

  const afterConfirm = assessCustomerCompleteness({
    customer: {
      category: row.category,
      categoryReviewRequired: row.categoryReviewRequired,
      name: row.name,
      oib: row.oib,
      street: row.street,
      postalCode: row.postalCode,
      city: row.city,
    },
  });
  assert.equal(afterConfirm.complete, false);
  assert.equal(afterConfirm.missing.includes("Potvrđena kategorija"), false);
  assert.ok(afterConfirm.missing.includes("Puna adresa"));
});

test("other company cannot update the unclassified customer", async () => {
  await verifyRuntimeDatabase();
  await assert.rejects(
    () =>
      updateTenantCustomerIdentity(
        prisma,
        otherCompanyId,
        customerId,
        {
          category: "CRAFT",
          name: "Tuđi pokušaj",
          oib: TEST_OIB,
          existingOib: TEST_OIB,
          allowIncomplete: true,
        },
        { allowIncomplete: true, categoryConfirmed: true, operation: "customers.update" },
      ),
    (error: unknown) => error instanceof CustomerIdentityError,
  );
  const row = await prisma.customer.findFirstOrThrow({ where: { id: customerId, companyId } });
  assert.equal(row.name, "Stari pravni subjekt");
  assert.equal(row.category, "COMPANY");
});
