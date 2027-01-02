/**
 * Javni i pravni subjekti kao upravitelji zgrada.
 * Samo vatrolog_javni_upravitelji_test. Nikad vatrolog_db.
 *
 *   DATABASE_URL=postgresql://vatrolog:vatrolog@127.0.0.1:5432/vatrolog_javni_upravitelji_test \
 *     npx tsx --test scripts/javni-upravitelji.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { prisma } from "../src/lib/prisma";
import { searchCustomersForPicker } from "../src/lib/customerPickerSearch";
import {
  createBuildingWithManager,
  resolveOrCreateManager,
} from "../src/lib/buildings";
import { BuildingError } from "../src/lib/buildingErrors";
import { isManagerSearchCandidate } from "../src/lib/managerCandidates";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("vatrolog_javni_upravitelji_test") || url.includes("vatrolog_db")) {
  throw new Error("Test smije ići samo na vatrolog_javni_upravitelji_test.");
}

const stamp = Date.now().toString(36);
const companyId = `co_javni_${stamp}`;
const otherCompanyId = `co_javni_o_${stamp}`;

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

let publicCustomerId = "";
let associationCustomerId = "";
let otherCustomerId = "";
let companyCustomerId = "";
let craftCustomerId = "";
let personCustomerId = "";
let oldManagerId = "";
let foreignPublicId = "";

async function cleanupCompany(id: string) {
  await prisma.workOrderItem.deleteMany({ where: { companyId: id } });
  await prisma.workOrder.deleteMany({ where: { companyId: id } });
  await prisma.buildingManagement.deleteMany({ where: { companyId: id } });
  await prisma.building.deleteMany({ where: { companyId: id } });
  await prisma.buildingManager.deleteMany({ where: { companyId: id } });
  await prisma.customer.deleteMany({ where: { companyId: id } });
  await prisma.companyServiceLocation.deleteMany({ where: { companyId: id } });
  await prisma.company.deleteMany({ where: { id } });
}

before(async () => {
  const db = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal(db[0]?.name, "vatrolog_javni_upravitelji_test");

  await prisma.company.create({
    data: {
      id: companyId,
      name: "Test javni upravitelji",
      oib: oibFromSeed(2400000000 + (Date.now() % 100000)),
      serviceCode: `J${stamp}`.slice(0, 8),
      usernameSlug: `jv${stamp}`.slice(0, 7),
      street: "Test 1",
      city: "Zagreb",
      postalCode: "10000",
      iban: "HR0000000000000000077",
    },
  });
  await prisma.company.create({
    data: {
      id: otherCompanyId,
      name: "Tuđa tvrtka javni",
      oib: oibFromSeed(2500000000 + (Date.now() % 100000)),
      serviceCode: `K${stamp}`.slice(0, 8),
      usernameSlug: `kv${stamp}`.slice(0, 7),
      street: "Tuđa 1",
      city: "Split",
      postalCode: "21000",
      iban: "HR0000000000000000066",
    },
  });

  const publicCustomer = await prisma.customer.create({
    data: {
      companyId,
      type: "LEGAL",
      category: "PUBLIC",
      categoryManuallySet: true,
      name: "Grad Primjer",
      oib: oibFromSeed(4100000001),
      street: "Trg 1",
      postalCode: "10000",
      city: "Zagreb",
      address: "Trg 1, 10000 Zagreb",
    },
  });
  publicCustomerId = publicCustomer.id;

  const association = await prisma.customer.create({
    data: {
      companyId,
      type: "LEGAL",
      category: "ASSOCIATION",
      name: "Udruga Primjer",
      oib: oibFromSeed(4100000002),
      street: "Ulica 2",
      postalCode: "10000",
      city: "Zagreb",
      address: "Ulica 2, 10000 Zagreb",
    },
  });
  associationCustomerId = association.id;

  const other = await prisma.customer.create({
    data: {
      companyId,
      type: "LEGAL",
      category: "OTHER",
      name: "Ustanova Primjer",
      oib: oibFromSeed(4100000003),
      street: "Ulica 3",
      postalCode: "10000",
      city: "Zagreb",
      address: "Ulica 3, 10000 Zagreb",
    },
  });
  otherCustomerId = other.id;

  const companyCustomer = await prisma.customer.create({
    data: {
      companyId,
      type: "LEGAL",
      category: "COMPANY",
      categoryManuallySet: false,
      name: "Tvrtka Primjer",
      oib: oibFromSeed(4100000004),
      street: "Ulica 4",
      postalCode: "10000",
      city: "Zagreb",
      address: "Ulica 4, 10000 Zagreb",
    },
  });
  companyCustomerId = companyCustomer.id;

  const craftCustomer = await prisma.customer.create({
    data: {
      companyId,
      type: "CRAFT",
      category: "CRAFT",
      categoryManuallySet: true,
      name: "Obrt Primjer",
      oib: oibFromSeed(4100000010),
      street: "Obrtnička 1",
      postalCode: "10000",
      city: "Zagreb",
      address: "Obrtnička 1, 10000 Zagreb",
    },
  });
  craftCustomerId = craftCustomer.id;

  const person = await prisma.customer.create({
    data: {
      companyId,
      type: "PERSON",
      category: "PERSON",
      name: "Ana Anić",
      oib: oibFromSeed(4100000005),
    },
  });
  personCustomerId = person.id;

  const oldManager = await prisma.customer.create({
    data: {
      companyId,
      type: "LEGAL",
      category: "MANAGER",
      categoryManuallySet: true,
      name: "Stari upravitelj",
      oib: oibFromSeed(4100000006),
      street: "Savska 9",
      postalCode: "10000",
      city: "Zagreb",
      address: "Savska 9, 10000 Zagreb",
    },
  });
  oldManagerId = oldManager.id;
  await prisma.buildingManager.create({
    data: { companyId, customerId: oldManager.id },
  });

  const foreign = await prisma.customer.create({
    data: {
      companyId: otherCompanyId,
      type: "LEGAL",
      category: "PUBLIC",
      name: "Grad Primjer",
      oib: oibFromSeed(4100000007),
      street: "Obala 1",
      postalCode: "21000",
      city: "Split",
      address: "Obala 1, 21000 Split",
    },
  });
  foreignPublicId = foreign.id;
});

after(async () => {
  await cleanupCompany(companyId);
  await cleanupCompany(otherCompanyId);
  await prisma.$disconnect();
});

test("manager name search accepts public legal categories and keeps old manager role", () => {
  assert.equal(isManagerSearchCandidate({ kind: "customer", category: "PUBLIC" }), true);
  assert.equal(isManagerSearchCandidate({ kind: "customer", category: "ASSOCIATION" }), true);
  assert.equal(isManagerSearchCandidate({ kind: "customer", category: "OTHER" }), true);
  assert.equal(isManagerSearchCandidate({ kind: "customer", category: "COMPANY" }), true);
  assert.equal(isManagerSearchCandidate({ kind: "customer", category: "CRAFT" }), true);
  assert.equal(isManagerSearchCandidate({ kind: "customer", category: "PERSON" }), false);
  assert.equal(isManagerSearchCandidate({ kind: "manager", category: "PUBLIC" }), true);
  assert.equal(isManagerSearchCandidate({ kind: "manager", category: "MANAGER" }), true);
  assert.equal(isManagerSearchCandidate({ kind: "customer", category: "MANAGER" }), true);
});

test("building forms search public subjects and do not hardcode MANAGER", () => {
  const modal = readFileSync(new URL("../src/components/NewCustomerModal.tsx", import.meta.url), "utf8");
  const form = readFileSync(new URL("../src/components/BuildingEntryForm.tsx", import.meta.url), "utf8");
  const flow = readFileSync(new URL("../src/components/CustomerCreateFlow.tsx", import.meta.url), "utf8");
  assert.match(modal, /isManagerSearchCandidate/);
  assert.match(form, /isManagerSearchCandidate/);
  assert.doesNotMatch(modal, /item\.category === "COMPANY" \|\| item\.category === "CRAFT"/);
  assert.doesNotMatch(form, /item\.category === "COMPANY" \|\| item\.category === "CRAFT"/);
  assert.doesNotMatch(modal, /managerCategory", "MANAGER"/);
  assert.doesNotMatch(form, /managerCategory", "MANAGER"/);
  assert.doesNotMatch(form, /newManagerCategory" value="MANAGER"/);
  assert.match(flow, /newManagerCategory" value=\{buildingDraft\.managerCategory\}/);
  assert.match(modal, /Kategorija upravitelja/);
  assert.match(form, /Kategorija upravitelja/);
});

test("picker name and OIB keep original PUBLIC category", async () => {
  const byName = await searchCustomersForPicker(companyId, { q: "Grad Primjer" });
  const named = byName.items.find((item) => item.id === publicCustomerId);
  assert.ok(named);
  assert.equal(named?.category, "PUBLIC");
  assert.equal(named?.kind, "customer");

  const publicOib = (await prisma.customer.findFirst({ where: { id: publicCustomerId }, select: { oib: true } }))?.oib;
  assert.ok(publicOib);
  const byOib = await searchCustomersForPicker(companyId, { oib: publicOib });
  const found = byOib.items.find((item) => item.id === publicCustomerId);
  assert.equal(found?.category, "PUBLIC");

  const otherTenant = await searchCustomersForPicker(otherCompanyId, { q: "Grad Primjer" });
  assert.equal(otherTenant.items.some((item) => item.id === publicCustomerId), false);
  assert.equal(otherTenant.items.some((item) => item.id === foreignPublicId), true);
});

test("picker name and OIB find COMPANY and CRAFT with original category", async () => {
  const companyByName = await searchCustomersForPicker(companyId, { q: "Tvrtka Primjer" });
  const companyHit = companyByName.items.find((item) => item.id === companyCustomerId);
  assert.ok(companyHit);
  assert.equal(companyHit?.category, "COMPANY");
  assert.equal(isManagerSearchCandidate(companyHit!), true);

  const craftByName = await searchCustomersForPicker(companyId, { q: "Obrt Primjer" });
  const craftHit = craftByName.items.find((item) => item.id === craftCustomerId);
  assert.ok(craftHit);
  assert.equal(craftHit?.category, "CRAFT");
  assert.equal(isManagerSearchCandidate(craftHit!), true);

  const companyOib = (await prisma.customer.findFirst({ where: { id: companyCustomerId }, select: { oib: true } }))?.oib;
  const craftOib = (await prisma.customer.findFirst({ where: { id: craftCustomerId }, select: { oib: true } }))?.oib;
  assert.ok(companyOib && craftOib);
  const companyByOib = await searchCustomersForPicker(companyId, { oib: companyOib });
  const craftByOib = await searchCustomersForPicker(companyId, { oib: craftOib });
  assert.equal(companyByOib.items.find((item) => item.id === companyCustomerId)?.category, "COMPANY");
  assert.equal(craftByOib.items.find((item) => item.id === craftCustomerId)?.category, "CRAFT");
});

test("assigning manager role keeps PUBLIC ASSOCIATION OTHER COMPANY and CRAFT categories", async () => {
  for (const [id, category] of [
    [publicCustomerId, "PUBLIC"],
    [associationCustomerId, "ASSOCIATION"],
    [otherCustomerId, "OTHER"],
    [companyCustomerId, "COMPANY"],
    [craftCustomerId, "CRAFT"],
  ] as const) {
    const result = await prisma.$transaction((tx) =>
      resolveOrCreateManager(tx, companyId, { customerId: id }),
    );
    assert.equal(result.created, false);
    const row = await prisma.customer.findFirst({ where: { id }, select: { category: true } });
    assert.equal(row?.category, category);
  }

  const afterPublic = await searchCustomersForPicker(companyId, { q: "Grad Primjer" });
  const managerHit = afterPublic.items.find((item) => item.id === publicCustomerId);
  assert.equal(managerHit?.kind, "manager");
  assert.equal(managerHit?.category, "PUBLIC");

  const afterCompany = await searchCustomersForPicker(companyId, { q: "Tvrtka Primjer" });
  const companyManager = afterCompany.items.find((item) => item.id === companyCustomerId);
  assert.equal(companyManager?.kind, "manager");
  assert.equal(companyManager?.category, "COMPANY");

  const afterCraft = await searchCustomersForPicker(companyId, { q: "Obrt Primjer" });
  const craftManager = afterCraft.items.find((item) => item.id === craftCustomerId);
  assert.equal(craftManager?.kind, "manager");
  assert.equal(craftManager?.category, "CRAFT");
});

test("new manager can be created as COMPANY or CRAFT without becoming MANAGER", async () => {
  const company = await prisma.$transaction((tx) =>
    resolveOrCreateManager(tx, companyId, {
      name: "Nova tvrtka d.o.o.",
      category: "COMPANY",
      oib: oibFromSeed(4100000011),
      street: "Savska 11",
      postalCode: "10000",
      city: "Zagreb",
    }),
  );
  assert.equal(company.created, true);
  assert.equal(company.customer.category, "COMPANY");

  const craft = await prisma.$transaction((tx) =>
    resolveOrCreateManager(tx, companyId, {
      name: "Novi obrt vl.",
      category: "CRAFT",
      oib: oibFromSeed(4100000012),
      street: "Savska 12",
      postalCode: "10000",
      city: "Zagreb",
    }),
  );
  assert.equal(craft.created, true);
  assert.equal(craft.customer.category, "CRAFT");
});

test("new manager stores chosen PUBLIC category instead of MANAGER", async () => {
  const created = await prisma.$transaction((tx) =>
    resolveOrCreateManager(tx, companyId, {
      name: "Općina Primjer",
      category: "PUBLIC",
      oib: oibFromSeed(4100000008),
      street: "Općinska 1",
      postalCode: "10000",
      city: "Zagreb",
    }),
  );
  assert.equal(created.created, true);
  assert.equal(created.customer.category, "PUBLIC");
  const row = await prisma.customer.findFirst({
    where: { id: created.customer.id },
    select: { category: true, categoryManuallySet: true },
  });
  assert.equal(row?.category, "PUBLIC");
  assert.equal(row?.categoryManuallySet, true);
});

test("old MANAGER records stay compatible", async () => {
  const result = await prisma.$transaction((tx) =>
    resolveOrCreateManager(tx, companyId, { customerId: oldManagerId }),
  );
  assert.equal(result.customer.category, "MANAGER");
  const search = await searchCustomersForPicker(companyId, { q: "Stari upravitelj" });
  const hit = search.items.find((item) => item.id === oldManagerId);
  assert.equal(hit?.kind, "manager");
  assert.equal(hit?.category, "MANAGER");
});

test("foreign public customer cannot become manager of another company", async () => {
  await assert.rejects(
    () => prisma.$transaction((tx) => resolveOrCreateManager(tx, companyId, { customerId: foreignPublicId })),
    (error: unknown) => error instanceof BuildingError && error.status === 404,
  );
});

test("person cannot be created as a new manager", async () => {
  await assert.rejects(
    () =>
      prisma.$transaction((tx) =>
        resolveOrCreateManager(tx, companyId, {
          name: "Ana Anić",
          category: "PERSON",
          oib: oibFromSeed(4100000009),
          street: "Ulica 5",
          postalCode: "10000",
          city: "Zagreb",
        }),
      ),
    (error: unknown) => error instanceof BuildingError,
  );
  void personCustomerId;
});

test("building can be linked to existing PUBLIC manager without rewriting category", async () => {
  const created = await prisma.$transaction((tx) =>
    createBuildingWithManager(tx, companyId, publicCustomerId, {
      name: "Zgrada javnog upravitelja",
      street: "Ilica 20",
      postalCode: "10000",
      city: "Zagreb",
    }),
  );
  assert.equal(created.management.managerCustomerId, publicCustomerId);
  const row = await prisma.customer.findFirst({ where: { id: publicCustomerId }, select: { category: true } });
  assert.equal(row?.category, "PUBLIC");
});

test("building can be linked to existing COMPANY and CRAFT managers without rewriting category", async () => {
  const companyBuilding = await prisma.$transaction((tx) =>
    createBuildingWithManager(tx, companyId, companyCustomerId, {
      name: "Zgrada tvrtke upravitelja",
      street: "Ilica 21",
      postalCode: "10000",
      city: "Zagreb",
    }),
  );
  assert.equal(companyBuilding.management.managerCustomerId, companyCustomerId);
  const companyRow = await prisma.customer.findFirst({ where: { id: companyCustomerId }, select: { category: true } });
  assert.equal(companyRow?.category, "COMPANY");

  const craftBuilding = await prisma.$transaction((tx) =>
    createBuildingWithManager(tx, companyId, craftCustomerId, {
      name: "Zgrada obrta upravitelja",
      street: "Ilica 22",
      postalCode: "10000",
      city: "Zagreb",
    }),
  );
  assert.equal(craftBuilding.management.managerCustomerId, craftCustomerId);
  const craftRow = await prisma.customer.findFirst({ where: { id: craftCustomerId }, select: { category: true } });
  assert.equal(craftRow?.category, "CRAFT");
});
