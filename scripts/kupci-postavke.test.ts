/**
 * Postavke upravitelja i izbor računa na zgradi.
 * Samo vatrolog_kupci_postavke. Nikad vatrolog_db.
 *
 *   DATABASE_URL=postgresql://vatrolog:vatrolog@127.0.0.1:5432/vatrolog_kupci_postavke \
 *     npx tsx --test scripts/kupci-postavke.test.ts
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { prisma } from "../src/lib/prisma";
import {
  createBuildingWithManager,
  resolveOrCreateManager,
  setBuildingInvoiceTo,
  suggestInvoiceTo,
  suggestedInvoiceSource,
  transferBuildingManager,
  previewBuildingTransfer,
  updateBuildingManagerSettings,
} from "../src/lib/buildings";
import { BuildingError } from "../src/lib/buildingErrors";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("vatrolog_kupci_postavke") || url.includes("vatrolog_db")) {
  throw new Error("Test smije ići samo na vatrolog_kupci_postavke.");
}

const stamp = Date.now().toString(36);
const companyId = `co_set_${stamp}`;
const otherCompanyId = `co_set_o_${stamp}`;

function oibFromSeed(seed: number): string {
  const base = String(seed).padStart(10, "0").slice(-10);
  let a = 10;
  for (let i = 0; i < 10; i++) {
    a += Number(base[i]);
    a %= 10;
    if (a === 0) a = 10;
    a *= 2;
    a %= 11;
  }
  const control = 11 - a;
  const checkDigit = control === 10 ? 0 : control;
  return `${base}${checkDigit}`;
}

let managerA = "";
let managerB = "";
let existingCustomer = "";
let buildingWithOib = "";
let buildingNoOib = "";
let foreignBuilding = "";
let existingOrderId = "";

async function cleanupCompany(id: string) {
  await prisma.workOrderItem.deleteMany({ where: { companyId: id } });
  await prisma.workOrder.deleteMany({ where: { companyId: id } });
  await prisma.buildingManagement.deleteMany({ where: { companyId: id } });
  await prisma.building.deleteMany({ where: { companyId: id } });
  await prisma.buildingManager.deleteMany({ where: { companyId: id } });
  await prisma.customer.deleteMany({ where: { companyId: id } });
  await prisma.company.deleteMany({ where: { id } });
}

before(async () => {
  const db = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal(db[0]?.name, "vatrolog_kupci_postavke");

  await prisma.company.create({
    data: {
      id: companyId,
      name: "Test postavke",
      oib: oibFromSeed(2200000000 + (Date.now() % 100000)),
      serviceCode: `S${stamp}`.slice(0, 8),
      usernameSlug: `st${stamp}`.slice(0, 7),
      street: "Test 1",
      city: "Zagreb",
      postalCode: "10000",
      iban: "HR0000000000000000077",
    },
  });
  await prisma.company.create({
    data: {
      id: otherCompanyId,
      name: "Tuđa tvrtka postavke",
      oib: oibFromSeed(2300000000 + (Date.now() % 100000)),
      serviceCode: `O${stamp}`.slice(0, 8),
      usernameSlug: `so${stamp}`.slice(0, 7),
      street: "Tuđa 1",
      city: "Split",
      postalCode: "21000",
      iban: "HR0000000000000000066",
    },
  });

  const a = await prisma.$transaction((tx) =>
    resolveOrCreateManager(tx, companyId, {
      name: "Upravitelj Postavke A",
      category: "MANAGER",
      oib: oibFromSeed(3100000001),
      street: "Savska 1",
      postalCode: "10000",
      city: "Zagreb",
      invoiceSuggestion: "ALWAYS_MANAGER",
    }),
  );
  const b = await prisma.$transaction((tx) =>
    resolveOrCreateManager(tx, companyId, {
      name: "Upravitelj Postavke B",
      category: "MANAGER",
      oib: oibFromSeed(3100000002),
      street: "Savska 2",
      postalCode: "10000",
      city: "Zagreb",
    }),
  );
  managerA = a.customer.id;
  managerB = b.customer.id;

  const existing = await prisma.customer.create({
    data: {
      companyId,
      type: "LEGAL",
      category: "COMPANY",
      name: "Postojeci kupac za ulogu",
      oib: oibFromSeed(3100000003),
      street: "Ilica 1",
      postalCode: "10000",
      city: "Zagreb",
      address: "Ilica 1, 10000 Zagreb",
    },
  });
  existingCustomer = existing.id;

  const withOib = await prisma.$transaction((tx) =>
    createBuildingWithManager(tx, companyId, managerA, {
      name: "Zgrada s OIB",
      street: "Ilica 12",
      postalCode: "10000",
      city: "Zagreb",
      oib: oibFromSeed(3100000004),
    }),
  );
  buildingWithOib = withOib.building.id;

  const noOib = await prisma.$transaction((tx) =>
    createBuildingWithManager(tx, companyId, managerA, {
      name: "Zgrada bez OIB",
      street: "Ilica 13",
      postalCode: "10000",
      city: "Zagreb",
    }),
  );
  buildingNoOib = noOib.building.id;

  const foreign = await prisma.building.create({
    data: { id: `bldg_set_other_${stamp}`, companyId: otherCompanyId, name: "Tuđa zgrada" },
  });
  foreignBuilding = foreign.id;

  const order = await prisma.workOrder.create({
    data: {
      companyId,
      orderNumber: `S-${stamp}-1`,
      status: "LOCKED",
      customerId: managerA,
      buildingId: buildingWithOib,
      invoiceTo: "MANAGER",
      receivedAt: new Date("2026-06-01T10:00:00.000Z"),
      receivedQty: 1,
    },
  });
  existingOrderId = order.id;
});

after(async () => {
  await cleanupCompany(companyId);
  await cleanupCompany(otherCompanyId);
  await prisma.$disconnect();
});

test("building choice wins over manager suggestion and missing OIB does not copy manager OIB", () => {
  assert.equal(
    suggestInvoiceTo({
      buildingInvoiceTo: "BUILDING",
      suggestion: "ALWAYS_MANAGER",
      buildingOib: null,
    }),
    "BUILDING",
  );
  assert.equal(
    suggestedInvoiceSource({
      buildingInvoiceTo: "MANAGER",
      suggestion: "ALWAYS_BUILDING",
      buildingOib: null,
    }),
    "BUILDING",
  );
  assert.equal(
    suggestInvoiceTo({
      buildingInvoiceTo: null,
      suggestion: "BUILDING_IF_OIB_ELSE_MANAGER",
      buildingOib: null,
    }),
    "MANAGER",
  );
  assert.equal(suggestInvoiceTo({ buildingInvoiceTo: null, suggestion: null, buildingOib: null }), null);
});

test("migration leaves old buildings without a silent invoice choice", async () => {
  const row = await prisma.building.findFirst({ where: { id: buildingWithOib } });
  assert.equal(row?.invoiceTo ?? null, null);
  const managerOib = (await prisma.customer.findFirst({ where: { id: managerA } }))?.oib;
  const noOib = await prisma.building.findFirst({ where: { id: buildingNoOib } });
  assert.equal(noOib?.oib ?? null, null);
  assert.notEqual(noOib?.oib, managerOib);
});

test("persists both invoice choices after re-read and allows building without OIB", async () => {
  const savedBuilding = await setBuildingInvoiceTo(prisma, companyId, buildingWithOib, "BUILDING");
  assert.equal(savedBuilding.invoiceTo, "BUILDING");
  const rereadBuilding = await prisma.building.findFirst({ where: { id: buildingWithOib } });
  assert.equal(rereadBuilding?.invoiceTo, "BUILDING");

  const savedManager = await setBuildingInvoiceTo(prisma, companyId, buildingNoOib, "MANAGER");
  assert.equal(savedManager.invoiceTo, "MANAGER");
  const rereadManager = await prisma.building.findFirst({ where: { id: buildingNoOib } });
  assert.equal(rereadManager?.invoiceTo, "MANAGER");

  const onBuildingWithoutOib = await setBuildingInvoiceTo(prisma, companyId, buildingNoOib, "BUILDING");
  assert.equal(onBuildingWithoutOib.invoiceTo, "BUILDING");
  const stillNoOib = await prisma.building.findFirst({ where: { id: buildingNoOib } });
  assert.equal(stillNoOib?.oib ?? null, null);
  const manager = await prisma.customer.findFirst({ where: { id: managerA } });
  assert.notEqual(stillNoOib?.oib, manager?.oib);
});

test("does not change existing work orders when building invoice choice changes", async () => {
  await setBuildingInvoiceTo(prisma, companyId, buildingWithOib, "BUILDING");
  const order = await prisma.workOrder.findFirst({ where: { id: existingOrderId } });
  assert.equal(order?.invoiceTo, "MANAGER");
  assert.equal(order?.customerId, managerA);
});

test("foreign company cannot change invoice choice or manager settings", async () => {
  await assert.rejects(
    () => setBuildingInvoiceTo(prisma, otherCompanyId, buildingWithOib, "MANAGER"),
    (error: unknown) => error instanceof BuildingError && error.status === 403,
  );
  await assert.rejects(
    () => setBuildingInvoiceTo(prisma, companyId, foreignBuilding, "BUILDING"),
    (error: unknown) => error instanceof BuildingError && (error.status === 403 || error.status === 404),
  );
  await assert.rejects(
    () => updateBuildingManagerSettings(prisma, otherCompanyId, managerA, { invoiceSuggestion: "ALWAYS_BUILDING" }),
    (error: unknown) => error instanceof BuildingError && error.status === 404,
  );
});

test("assigning manager role to existing customer does not duplicate the card", async () => {
  const before = await prisma.customer.count({ where: { companyId, deletedAt: null } });
  const result = await prisma.$transaction((tx) =>
    resolveOrCreateManager(tx, companyId, { customerId: existingCustomer }),
  );
  assert.equal(result.created, false);
  assert.equal(result.customer.id, existingCustomer);
  const afterCount = await prisma.customer.count({ where: { companyId, deletedAt: null } });
  assert.equal(afterCount, before);
  const profile = await prisma.buildingManager.findFirst({ where: { companyId, customerId: existingCustomer } });
  assert.ok(profile);
});

test("transfer keeps building invoice choice and does not copy previous manager settings", async () => {
  await setBuildingInvoiceTo(prisma, companyId, buildingWithOib, "BUILDING");
  await updateBuildingManagerSettings(prisma, companyId, managerA, {
    invoiceSuggestion: "ALWAYS_BUILDING",
    deliveryEmails: "stari@example.test",
  });
  const preview = await previewBuildingTransfer(companyId, buildingWithOib, managerB);
  assert.equal(preview.buildingInvoiceTo, "BUILDING");
  assert.equal(preview.copiesPreviousManagerSettings, false);
  assert.equal(preview.keepsBuildingInvoiceTo, true);

  await transferBuildingManager(companyId, buildingWithOib, managerB);
  const building = await prisma.building.findFirst({ where: { id: buildingWithOib } });
  assert.equal(building?.invoiceTo, "BUILDING");
  const nextProfile = await prisma.buildingManager.findFirst({ where: { companyId, customerId: managerB } });
  assert.notEqual(nextProfile?.deliveryEmails, "stari@example.test");
  assert.notEqual(nextProfile?.invoiceSuggestion, "ALWAYS_BUILDING");
  const oldOrder = await prisma.workOrder.findFirst({ where: { id: existingOrderId } });
  assert.equal(oldOrder?.customerId, managerA);
  assert.equal(oldOrder?.invoiceTo, "MANAGER");
});
