/**
 * Upravitelji, zgrade, picker-search i prijenos.
 * Samo vatrolog_kupci_test. Nikad vatrolog_db.
 *
 *   DATABASE_URL=postgresql://vatrolog:vatrolog@127.0.0.1:5432/vatrolog_kupci_test \
 *     npx tsx --test scripts/kupci-buildings.test.ts
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { prisma } from "../src/lib/prisma";
import { searchCustomersForPicker } from "../src/lib/customerPickerSearch";
import {
  createBuildingWithManager,
  loadBuildingForTenant,
  resolveBuildingOrderParties,
  resolveOrCreateManager,
  transferBuildingManager,
  previewBuildingTransfer,
} from "../src/lib/buildings";
import { BuildingError } from "../src/lib/buildingErrors";
import {
  countActiveExtinguishersAtBuilding,
  countActiveExtinguishersForCustomer,
} from "../src/lib/extinguisherOwnership";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("vatrolog_kupci_test") || url.includes("vatrolog_db")) {
  throw new Error("Test smije ići samo na vatrolog_kupci_test.");
}

const stamp = Date.now().toString(36);
const companyId = `co_bldg_${stamp}`;
const otherCompanyId = `co_bldg_o_${stamp}`;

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

let manufacturerId = "";
let typeId = "";
let managerA = "";
let managerB = "";
let otherCustomer = "";
let buildingId = "";
let strayCustomer = "";

async function cleanupCompany(id: string) {
  await prisma.workOrderItem.deleteMany({ where: { companyId: id } });
  await prisma.workOrder.deleteMany({ where: { companyId: id } });
  await prisma.buildingManagement.deleteMany({ where: { companyId: id } });
  await prisma.building.deleteMany({ where: { companyId: id } });
  await prisma.buildingManager.deleteMany({ where: { companyId: id } });
  await prisma.extinguisher.deleteMany({ where: { companyId: id } });
  await prisma.customer.deleteMany({ where: { companyId: id } });
  await prisma.companyServiceLocation.deleteMany({ where: { companyId: id } });
  await prisma.company.deleteMany({ where: { id } });
}

before(async () => {
  const db = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal(db[0]?.name, "vatrolog_kupci_test");

  const manufacturer = await prisma.manufacturer.findFirst({ select: { id: true } });
  const type = await prisma.extinguisherType.findFirst({ select: { id: true } });
  assert.ok(manufacturer && type);
  manufacturerId = manufacturer.id;
  typeId = type.id;

  await prisma.company.create({
    data: {
      id: companyId,
      name: "Test zgrade",
      oib: oibFromSeed(2000000000 + (Date.now() % 100000)),
      serviceCode: `T${stamp}`.slice(0, 8),
      usernameSlug: `tb${stamp}`.slice(0, 7),
      street: "Test 1",
      city: "Zagreb",
      postalCode: "10000",
      iban: "HR0000000000000000099",
    },
  });
  await prisma.company.create({
    data: {
      id: otherCompanyId,
      name: "Tuđa tvrtka zgrade",
      oib: oibFromSeed(2100000000 + (Date.now() % 100000)),
      serviceCode: `U${stamp}`.slice(0, 8),
      usernameSlug: `ub${stamp}`.slice(0, 7),
      street: "Tuđa 1",
      city: "Split",
      postalCode: "21000",
      iban: "HR0000000000000000088",
    },
  });

  const a = await prisma.$transaction((tx) =>
    resolveOrCreateManager(tx, companyId, { name: "Upravitelj A", category: "MANAGER", oib: oibFromSeed(3000000001), street: "Savska 1", postalCode: "10000", city: "Zagreb" }),
  );
  const b = await prisma.$transaction((tx) =>
    resolveOrCreateManager(tx, companyId, { name: "Upravitelj B", category: "MANAGER", oib: oibFromSeed(3000000002), street: "Savska 2", postalCode: "10000", city: "Zagreb" }),
  );
  managerA = a.customer.id;
  managerB = b.customer.id;

  const stray = await prisma.customer.create({
    data: {
      companyId,
      type: "LEGAL",
      category: "COMPANY",
      name: "Drugi kupac",
      oib: oibFromSeed(3000000003),
      street: "Druga 2",
      postalCode: "10000",
      city: "Zagreb",
      address: "Druga 2, 10000 Zagreb",
    },
  });
  strayCustomer = stray.id;

  const created = await prisma.$transaction((tx) =>
    createBuildingWithManager(tx, companyId, managerA, {
      name: "Zgrada prijenos",
      street: "Ilica 12",
      postalCode: "10000",
      city: "Zagreb",
      oib: oibFromSeed(3000000004),
    }),
  );
  buildingId = created.building.id;

  const otherManager = await prisma.customer.create({
    data: {
      id: `cust_other_${stamp}`,
      companyId: otherCompanyId,
      type: "LEGAL",
      category: "COMPANY",
      name: "Tuđi kupac test",
      oib: oibFromSeed(3000000005),
    },
  });
  otherCustomer = otherManager.id;
  await prisma.building.create({
    data: {
      id: `bldg_other_${stamp}`,
      companyId: otherCompanyId,
      name: "Tuđa zgrada",
    },
  });
});

after(async () => {
  await cleanupCompany(companyId);
  await cleanupCompany(otherCompanyId);
  await prisma.$disconnect();
});

test("picker-search returns manager group of 50 fixture buildings", async () => {
  const result = await searchCustomersForPicker("company_default", {
    oib: "10000000000",
    buildingPage: 1,
    buildingPageSize: 20,
  });
  const manager = result.items.find((item) => item.id === "cust_manager_fixture");
  assert.ok(manager);
  assert.equal(manager?.kind, "manager");
  assert.equal(manager?.oib, "10000000000");
  const group = result.buildingGroups.find((row) => row.managerId === "cust_manager_fixture");
  assert.ok(group);
  assert.equal(group?.total, 50);
  assert.equal(group?.buildings.length, 20);
  assert.equal(group?.managerOib, "10000000000");
  assert.ok(group?.buildings.every((building) => building.oib !== "10000000000"));
  const page3 = await searchCustomersForPicker("company_default", {
    oib: "10000000000",
    buildingPage: 3,
    buildingPageSize: 20,
  });
  assert.equal(page3.buildingGroups[0]?.buildings.length, 10);
  const otherTenant = await searchCustomersForPicker("company_other_kupci", { oib: "10000000000" });
  assert.equal(otherTenant.items.some((item) => item.id === "cust_manager_fixture"), false);
});

test("building OIB is not treated as manager OIB or duplicate customer", async () => {
  const result = await searchCustomersForPicker("company_default", { oib: "10000000018" });
  assert.equal(result.items.some((item) => item.oib === "10000000018" && item.kind === "customer"), false);
  const group = result.buildingGroups.find((row) => row.managerId === "cust_manager_fixture");
  assert.ok(group);
  assert.ok(group?.buildings.some((building) => building.oib === "10000000018"));
});

test("foreign building is 403 and missing building is 404", async () => {
  await assert.rejects(
    () => loadBuildingForTenant(prisma, companyId, `bldg_other_${stamp}`),
    (error: unknown) => error instanceof BuildingError && error.status === 403,
  );
  await assert.rejects(
    () => loadBuildingForTenant(prisma, companyId, "bldg_missing_xyz"),
    (error: unknown) => error instanceof BuildingError && error.status === 404,
  );
  void otherCustomer;
});

test("work order building flow refuses invented manager", async () => {
  await assert.rejects(
    () =>
      prisma.$transaction((tx) =>
        resolveBuildingOrderParties(tx, companyId, {
          createBuilding: true,
          building: { name: "Bez upravitelja" },
        }),
      ),
    (error: unknown) => error instanceof BuildingError && error.code === "MANAGER_REQUIRED",
  );
});

test("transfer of 12 building extinguishers moves current count before next service", async () => {
  const receivedAt = new Date("2026-06-01T10:00:00.000Z");
  const orderA = await prisma.workOrder.create({
    data: {
      companyId,
      orderNumber: `T-${stamp}-1`,
      status: "LOCKED",
      customerId: managerA,
      buildingId,
      receivedAt,
      receivedQty: 13,
    },
  });

  const extinguisherIds: string[] = [];
  for (let i = 1; i <= 13; i++) {
    const ext = await prisma.extinguisher.create({
      data: {
        companyId,
        internalCode: `TB-${stamp}-${i}`,
        serialNumber: `SN-${stamp}-${i}`,
        productionYear: 2020,
        manufacturerId,
        extinguisherTypeId: typeId,
        status: "ACTIVE",
      },
    });
    extinguisherIds.push(ext.id);
    await prisma.workOrderItem.create({
      data: {
        companyId,
        workOrderId: orderA.id,
        extinguisherId: ext.id,
        isPlaceholder: false,
        servicedAt: receivedAt,
      },
    });
  }

  const strayOrder = await prisma.workOrder.create({
    data: {
      companyId,
      orderNumber: `T-${stamp}-2`,
      status: "LOCKED",
      customerId: strayCustomer,
      receivedAt: new Date("2026-07-01T10:00:00.000Z"),
      receivedQty: 1,
    },
  });
  await prisma.workOrderItem.create({
    data: {
      companyId,
      workOrderId: strayOrder.id,
      extinguisherId: extinguisherIds[12],
      isPlaceholder: false,
      servicedAt: new Date("2026-07-01T10:00:00.000Z"),
    },
  });

  assert.equal(await countActiveExtinguishersAtBuilding(companyId, buildingId), 12);
  assert.equal(await countActiveExtinguishersForCustomer(companyId, managerA), 12);
  assert.equal(await countActiveExtinguishersForCustomer(companyId, managerB), 0);

  const preview = await previewBuildingTransfer(companyId, buildingId, managerB);
  assert.equal(preview.extinguisherCount, 12);

  await transferBuildingManager(companyId, buildingId, managerB);

  assert.equal(await countActiveExtinguishersForCustomer(companyId, managerA), 0);
  assert.equal(await countActiveExtinguishersForCustomer(companyId, managerB), 12);
  assert.equal(await countActiveExtinguishersAtBuilding(companyId, buildingId), 12);

  const oldOrder = await prisma.workOrder.findFirst({ where: { id: orderA.id } });
  assert.equal(oldOrder?.customerId, managerA);
  const historical = await prisma.workOrder.count({ where: { companyId, customerId: managerA } });
  assert.equal(historical, 1);
});
