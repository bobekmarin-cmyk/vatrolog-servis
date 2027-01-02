/**
 * Parcijalna dopuna s naloga na izoliranoj bazi vatrolog_dopuni_nalog_test.
 * node --env-file=.env --import tsx --test scripts/work-order-complete-party.test.ts
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { prisma } from "../src/lib/prisma";
import { completeMissingFields } from "../src/lib/workOrderCompleteFields";
import { completeWorkOrderPartyFromForm, WorkOrderCompleteError } from "../src/lib/workOrderComplete";
import { assessWorkOrderCompleteness, loadWorkOrderParty } from "../src/lib/workOrderParty";

const OIB = "12345678903";

async function verifyIsolatedDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/vatrolog_dopuni_nalog_test");
  assert.equal(url.pathname.includes("vatrolog_db"), false);
  const [db] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal(db.name, "vatrolog_dopuni_nalog_test");
}

async function makeCompany(suffix: string) {
  const key = randomUUID().slice(0, 8);
  return prisma.company.create({
    data: {
      name: `Dopuna ${suffix}`,
      oib: `8${key.replace(/\D/g, "0").padEnd(10, "0")}`.slice(0, 11),
      serviceCode: `p${key}`.slice(0, 12),
      usernameSlug: `dop${suffix}${key}`.slice(0, 15),
      street: "A 1",
      city: "Zagreb",
      postalCode: "10000",
      iban: "HR0000000000000000000",
    },
  });
}

before(async () => {
  await verifyIsolatedDatabase();
});

after(async () => {
  await prisma.$disconnect();
});

test("missing category maps to the category control", () => {
  const fields = completeMissingFields(["Potvrđena kategorija"]);
  assert.equal(fields.has("category"), true);
  assert.equal(fields.has("oib"), false);
});

test("legacy LEGAL with locked OIB becomes complete after choosing Tvrtka", async () => {
  const company = await makeCompany("legal");
  const customer = await prisma.customer.create({
    data: {
      companyId: company.id,
      type: "LEGAL",
      category: null,
      categoryReviewRequired: true,
      name: "Stari pravni subjekt",
      oib: OIB,
      street: "Ilica 10",
      postalCode: "10000",
      city: "Zagreb",
      address: "Ilica 10, 10000 Zagreb",
      contactPerson: "Kontakt ostaje",
      phone: "0910000000",
      email: "ostaje@example.test",
      note: "Napomena ostaje",
      autoNotify: true,
      discountServicesPct: 5,
    },
  });
  const order = await prisma.workOrder.create({
    data: {
      companyId: company.id,
      orderNumber: `27-01-${randomUUID().slice(0, 3)}`,
      status: "IN_PROGRESS",
      customerId: customer.id,
      receivedAt: new Date(),
      receivedQty: 0,
    },
  });

  const before = await loadWorkOrderParty(prisma, company.id, order.id);
  assert.ok(before);
  assert.equal(assessWorkOrderCompleteness(before, true).complete, false);
  assert.ok(assessWorkOrderCompleteness(before, true).missing.includes("Potvrđena kategorija"));

  const form = new FormData();
  form.set("category", "COMPANY");
  form.set("name", customer.name);
  form.set("oib", "99999999999");
  form.set("street", customer.street ?? "");
  form.set("postalCode", customer.postalCode ?? "");
  form.set("city", customer.city ?? "");
  form.set("allowIncomplete", "1");

  await assert.rejects(
    () =>
      completeWorkOrderPartyFromForm(prisma, {
        companyId: company.id,
        workOrderId: order.id,
        form,
      }),
    (error: unknown) => error instanceof WorkOrderCompleteError && error.message.includes("OIB"),
  );

  form.set("oib", OIB);
  const saved = await completeWorkOrderPartyFromForm(prisma, {
    companyId: company.id,
    workOrderId: order.id,
    form,
  });
  assert.equal(saved.complete, true);

  const afterCustomer = await prisma.customer.findFirstOrThrow({ where: { id: customer.id } });
  assert.equal(afterCustomer.category, "COMPANY");
  assert.equal(afterCustomer.categoryReviewRequired, false);
  assert.equal(afterCustomer.categoryManuallySet, true);
  assert.equal(afterCustomer.oib, OIB);
  assert.equal(afterCustomer.contactPerson, "Kontakt ostaje");
  assert.equal(afterCustomer.phone, "0910000000");
  assert.equal(afterCustomer.email, "ostaje@example.test");
  assert.equal(afterCustomer.note, "Napomena ostaje");
  assert.equal(afterCustomer.autoNotify, true);
  assert.equal(String(afterCustomer.discountServicesPct), "5");

  const after = await loadWorkOrderParty(prisma, company.id, order.id);
  assert.ok(after);
  assert.equal(assessWorkOrderCompleteness(after, true).complete, true);
  assert.equal(after.id, order.id);

  await prisma.company.delete({ where: { id: company.id } });
});

test("category confirm keeps legacy address and remaining missing warning", async () => {
  const company = await makeCompany("legacy");
  const customer = await prisma.customer.create({
    data: {
      companyId: company.id,
      type: "LEGAL",
      category: null,
      categoryReviewRequired: true,
      name: "Stari pravni s adresom",
      oib: "11111111119",
      address: "Savska 12, 10000 Zagreb",
      email: "legacy@example.test",
      note: "Ostaje napomena",
      autoNotify: true,
      discountServicesPct: 7,
    },
  });
  const order = await prisma.workOrder.create({
    data: {
      companyId: company.id,
      orderNumber: `27-04-${randomUUID().slice(0, 3)}`,
      status: "IN_PROGRESS",
      customerId: customer.id,
      receivedAt: new Date(),
      receivedQty: 0,
    },
  });

  const form = new FormData();
  form.set("category", "COMPANY");
  form.set("name", customer.name);
  form.set("oib", customer.oib ?? "");
  form.set("street", "");
  form.set("postalCode", "");
  form.set("city", "");

  const saved = await completeWorkOrderPartyFromForm(prisma, {
    companyId: company.id,
    workOrderId: order.id,
    form,
  });
  assert.equal(saved.complete, false);
  assert.ok(saved.missing.includes("Puna adresa"));
  assert.equal(saved.missing.includes("Potvrđena kategorija"), false);

  const afterCustomer = await prisma.customer.findFirstOrThrow({ where: { id: customer.id } });
  assert.equal(afterCustomer.category, "COMPANY");
  assert.equal(afterCustomer.categoryReviewRequired, false);
  assert.equal(afterCustomer.address, "Savska 12, 10000 Zagreb");
  assert.equal(afterCustomer.street, null);
  assert.equal(afterCustomer.email, "legacy@example.test");
  assert.equal(afterCustomer.note, "Ostaje napomena");
  assert.equal(afterCustomer.autoNotify, true);
  assert.equal(Number(afterCustomer.discountServicesPct), 7);

  await prisma.company.delete({ where: { id: company.id } });
});

test("building completion can confirm manager category and invoiceTo", async () => {
  const company = await makeCompany("zgrada");
  const manager = await prisma.customer.create({
    data: {
      companyId: company.id,
      type: "LEGAL",
      category: null,
      categoryReviewRequired: true,
      name: "Upravitelj bez kategorije",
      oib: "11111111119",
      street: "Savska 1",
      postalCode: "10000",
      city: "Zagreb",
      address: "Savska 1, 10000 Zagreb",
      email: "upravitelj@example.test",
      note: "Ne dirati",
    },
  });
  const building = await prisma.building.create({
    data: {
      companyId: company.id,
      name: "Zgrada bez adrese",
      representativeName: "Predstavnik ostaje",
    },
  });
  const management = await prisma.buildingManagement.create({
    data: { companyId: company.id, buildingId: building.id, managerCustomerId: manager.id },
  });
  const order = await prisma.workOrder.create({
    data: {
      companyId: company.id,
      orderNumber: `27-02-${randomUUID().slice(0, 3)}`,
      status: "IN_PROGRESS",
      customerId: manager.id,
      buildingId: building.id,
      managementId: management.id,
      receivedAt: new Date(),
      receivedQty: 0,
    },
  });

  const form = new FormData();
  form.set("category", "COMPANY");
  form.set("name", manager.name);
  form.set("oib", manager.oib ?? "");
  form.set("street", manager.street ?? "");
  form.set("postalCode", manager.postalCode ?? "");
  form.set("city", manager.city ?? "");
  form.set("buildingName", "Zgrada Ilica 8");
  form.set("buildingStreet", "Ilica 8");
  form.set("buildingPostalCode", "10000");
  form.set("buildingCity", "Zagreb");
  form.set("invoiceTo", "MANAGER");

  const saved = await completeWorkOrderPartyFromForm(prisma, {
    companyId: company.id,
    workOrderId: order.id,
    form,
  });
  assert.equal(saved.complete, true);

  const afterManager = await prisma.customer.findFirstOrThrow({ where: { id: manager.id } });
  assert.equal(afterManager.category, "COMPANY");
  assert.equal(afterManager.categoryReviewRequired, false);
  assert.equal(afterManager.note, "Ne dirati");
  assert.equal(afterManager.email, "upravitelj@example.test");

  const afterBuilding = await prisma.building.findFirstOrThrow({ where: { id: building.id } });
  assert.equal(afterBuilding.address, "Ilica 8, 10000 Zagreb");
  assert.equal(afterBuilding.representativeName, "Predstavnik ostaje");

  const after = await loadWorkOrderParty(prisma, company.id, order.id);
  assert.ok(after);
  assert.equal(after.invoiceTo, "MANAGER");
  assert.equal(assessWorkOrderCompleteness(after, true).complete, true);

  await prisma.company.delete({ where: { id: company.id } });
});

test("locked order cannot be completed", async () => {
  const company = await makeCompany("lock");
  const customer = await prisma.customer.create({
    data: {
      companyId: company.id,
      type: "LEGAL",
      category: "COMPANY",
      name: "Zaključani kupac",
      oib: "12345678903",
      street: "A 1",
      postalCode: "10000",
      city: "Zagreb",
    },
  });
  const order = await prisma.workOrder.create({
    data: {
      companyId: company.id,
      orderNumber: `27-03-${randomUUID().slice(0, 3)}`,
      status: "LOCKED",
      customerId: customer.id,
      receivedAt: new Date(),
      lockedAt: new Date(),
      receivedQty: 0,
    },
  });
  const form = new FormData();
  form.set("category", "COMPANY");
  form.set("name", customer.name);
  await assert.rejects(
    () =>
      completeWorkOrderPartyFromForm(prisma, {
        companyId: company.id,
        workOrderId: order.id,
        form,
      }),
    (error: unknown) => error instanceof WorkOrderCompleteError && error.status === 409,
  );
  await prisma.company.delete({ where: { id: company.id } });
});
