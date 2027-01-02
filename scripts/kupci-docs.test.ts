/**
 * Dokumenti, zaključavanje, dostava i portal na izoliranoj bazi.
 * Samo vatrolog_kupci_test. Pošta i e-računi se ne zovu.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { prisma } from "@/lib/prisma";
import { capturePartySnapshot, parsePartySnapshot } from "@/lib/partySnapshot";
import { resolveDocumentRecipients, MANAGER_EMAIL_REQUIRED } from "@/lib/documentDeliveryRule";
import { invoiceIssueBlockedReason } from "@/lib/customerCompleteness";
import { ownerCanAccessWorkOrder } from "@/lib/ownerPortalData";
import { findPartnerByOib, PartnerResolutionError } from "@/lib/eracuni";
import { buildEracuniInvoice } from "@/lib/eracuniInvoice";
import { updateBuildingDetails } from "@/lib/buildings";
import { assessWorkOrderCompleteness, loadWorkOrderParty } from "@/lib/workOrderParty";
import { retryDocumentMail } from "@/lib/documentMail";
import { DocumentMailError } from "@/lib/workOrderMail";
import { HISTORICAL_SEND_CONFIRM } from "@/lib/documentDeliveryRule";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("vatrolog_kupci_test") || url.includes("vatrolog_db")) {
  throw new Error("Test smije ići samo na vatrolog_kupci_test.");
}

let sessionCompanyId = "";

before(async () => {
  const [row] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`;
  assert.equal(row.db, "vatrolog_kupci_test");
});

after(async () => {
  await prisma.$disconnect();
});

async function apparatusIds() {
  const manufacturer = await prisma.manufacturer.findFirst({ select: { id: true } });
  const type = await prisma.extinguisherType.findFirst({ select: { id: true } });
  assert.ok(manufacturer && type);
  return { manufacturerId: manufacturer.id, extinguisherTypeId: type.id };
}

async function makeCompany(suffix: string) {
  const key = randomUUID().slice(0, 8);
  return prisma.company.create({
    data: {
      name: `Docs ${suffix}`,
      oib: `9${key.replace(/\D/g, "0").padEnd(10, "0")}`.slice(0, 11),
      serviceCode: `d${key}`.slice(0, 12),
      usernameSlug: `docs${suffix}`.slice(0, 12),
      street: "A 1",
      city: "Zagreb",
      postalCode: "10000",
      iban: "HR0000000000000000000",
    },
  });
}

test("incomplete lock returns 409 and does not change state or stock", async () => {
  const company = await makeCompany("lock");
  sessionCompanyId = company.id;
  const customer = await prisma.customer.create({
    data: {
      companyId: company.id,
      type: "LEGAL",
      category: "COMPANY",
      name: "Nepotpuna tvrtka",
      oib: null,
      street: "Ilica 1",
      postalCode: "10000",
      city: "Zagreb",
      address: "Ilica 1, 10000 Zagreb",
    },
  });
  const extinguisher = await prisma.extinguisher.create({
    data: {
      companyId: company.id,
      internalCode: `L-${randomUUID().slice(0, 6)}`,
      serialNumber: randomUUID().slice(0, 8),
      productionYear: 2020,
      ...(await apparatusIds()),
    },
  });
  const order = await prisma.workOrder.create({
    data: {
      companyId: company.id,
      orderNumber: `26-99-${randomUUID().slice(0, 3)}`,
      status: "IN_PROGRESS",
      customerId: customer.id,
      receivedAt: new Date(),
      receivedQty: 1,
      items: {
        create: {
          companyId: company.id,
          extinguisherId: extinguisher.id,
          servicedAt: new Date(),
        },
      },
    },
  });

  const { createRequire } = await import("node:module");
  const req = createRequire(import.meta.url);
  const authId = req.resolve("../src/lib/auth.ts");
  req.cache[authId] = {
    exports: { getSession: async () => ({ companyId: company.id, role: "ADMIN", accountUserId: "tester" }) },
    id: authId,
    filename: authId,
    loaded: true,
  } as NodeModule;

  const { POST } = await import("@/app/api/work-orders/[id]/lock/route");
  const res = await POST(
    new Request("http://localhost/lock", { method: "POST", headers: { Accept: "application/json" } }),
    { params: Promise.resolve({ id: order.id }) },
  );
  assert.equal(res.status, 409);
  const body = await res.json() as { reason?: string; missing?: string[] };
  assert.equal(body.reason, "incomplete_customer");
  assert.ok(body.missing?.includes("OIB"));

  const stored = await prisma.workOrder.findUniqueOrThrow({ where: { id: order.id } });
  assert.equal(stored.status, "IN_PROGRESS");
  assert.equal(stored.lockedAt, null);
  assert.equal(stored.partySnapshot, null);
  const parts = await prisma.workOrderPartConsumption.count({ where: { workOrderId: order.id } });
  assert.equal(parts, 0);

  await prisma.company.delete({ where: { id: company.id } });
});

test("building mail goes only to manager and manual address cannot bypass", () => {
  const order = {
    id: "wo",
    companyId: "co",
    customerId: "mgr",
    departmentId: null,
    buildingId: "bldg",
    customer: { email: "upravitelj@example.test", companyId: "co", deletedAt: null },
    department: { email: "odjel@example.test", companyId: "co", customerId: "mgr" },
    managerProfile: { deliveryEmails: "upravitelj@example.test" },
  };
  const ok = resolveDocumentRecipients(order);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.deepEqual(ok.recipients, ["upravitelj@example.test"]);

  const bypass = resolveDocumentRecipients(order, "predstavnik@example.test");
  assert.equal(bypass.ok, false);
  if (!bypass.ok) assert.equal(bypass.error, MANAGER_EMAIL_REQUIRED);

  const missing = resolveDocumentRecipients({
    ...order,
    customer: { ...order.customer, email: null },
    managerProfile: { deliveryEmails: null },
  });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.error, MANAGER_EMAIL_REQUIRED);
});

test("snapshot keeps original manager after later manager change", async () => {
  const company = await makeCompany("snap");
  const manager = await prisma.customer.create({
    data: {
      companyId: company.id, type: "LEGAL", category: "MANAGER", name: "Stari upravitelj",
      oib: "12345678903", street: "Savska 1", postalCode: "10000", city: "Zagreb",
      address: "Savska 1, 10000 Zagreb", email: "stari@example.test",
    },
  });
  const building = await prisma.building.create({
    data: {
      companyId: company.id, name: "Zgrada Ilica", street: "Ilica 10", postalCode: "10000",
      city: "Zagreb", address: "Ilica 10, 10000 Zagreb", oib: null,
    },
  });
  const management = await prisma.buildingManagement.create({
    data: { companyId: company.id, buildingId: building.id, managerCustomerId: manager.id },
  });
  const order = await prisma.workOrder.create({
    data: {
      companyId: company.id, orderNumber: `26-88-${randomUUID().slice(0, 3)}`, status: "LOCKED",
      customerId: manager.id, buildingId: building.id, managementId: management.id,
      invoiceTo: "BUILDING", receivedAt: new Date(), receivedQty: 0, lockedAt: new Date(),
    },
  });
  const snapshot = await capturePartySnapshot(prisma, order.id);
  await prisma.workOrder.update({
    where: { id: order.id },
    data: { partySnapshot: snapshot, partySnapshotVersion: 1 },
  });
  await prisma.customer.update({
    where: { id: manager.id },
    data: { name: "Novi upravitelj", email: "novi@example.test" },
  });
  const stored = parsePartySnapshot(
    (await prisma.workOrder.findUniqueOrThrow({ where: { id: order.id } })).partySnapshot,
  );
  assert.equal(stored?.manager?.name, "Stari upravitelj");
  assert.equal(stored?.building?.name, "Zgrada Ilica");
  assert.equal(stored?.building?.oib, null);

  await prisma.company.delete({ where: { id: company.id } });
});

test("portal access stays on concrete Customer.id, not OIB or foreign company", async () => {
  const companyA = await makeCompany("pora");
  const companyB = await makeCompany("porb");
  const customerA = await prisma.customer.create({
    data: {
      companyId: companyA.id, type: "LEGAL", category: "COMPANY", name: "Kupac A",
      oib: "12345678903", street: "A 1", postalCode: "10000", city: "Zagreb",
    },
  });
  const customerB = await prisma.customer.create({
    data: {
      companyId: companyB.id, type: "LEGAL", category: "COMPANY", name: "Kupac B",
      oib: "12345678903", street: "B 1", postalCode: "21000", city: "Split",
    },
  });
  const orderB = await prisma.workOrder.create({
    data: {
      companyId: companyB.id, orderNumber: "26-77-001", status: "LOCKED",
      customerId: customerB.id, receivedAt: new Date(), lockedAt: new Date(),
    },
  });
  const owner = await prisma.owner.create({
    data: { email: `owner-${randomUUID()}@example.test`, passwordHash: "x" },
  });
  const org = await prisma.ownerOrg.create({ data: { oib: "12345678903", name: "Org A" } });
  await prisma.ownerCustomerLink.create({
    data: {
      companyId: companyA.id, customerId: customerA.id, ownerId: owner.id, ownerOrgId: org.id,
      status: "ACTIVE", invitedEmail: owner.email, acceptedAt: new Date(),
    },
  });

  assert.equal(await ownerCanAccessWorkOrder(org.id, orderB.id), false);

  const { createRequire } = await import("node:module");
  const req = createRequire(import.meta.url);
  const ownerAuthId = req.resolve("../src/lib/ownerAuth.ts");
  const ownerOrgId = req.resolve("../src/lib/ownerOrg.ts");
  req.cache[ownerAuthId] = {
    exports: { getOwnerSession: async () => ({ ownerId: owner.id, kind: "owner" }) },
    id: ownerAuthId,
    filename: ownerAuthId,
    loaded: true,
  } as NodeModule;
  req.cache[ownerOrgId] = {
    exports: {
      getActiveOwnerOrgId: async () => org.id,
      OWNER_ORG_COOKIE: "vb_owner_org",
    },
    id: ownerOrgId,
    filename: ownerOrgId,
    loaded: true,
  } as NodeModule;

  const orderA = await prisma.workOrder.create({
    data: {
      companyId: companyA.id, orderNumber: "26-77-002", status: "LOCKED",
      customerId: customerA.id, receivedAt: new Date(), lockedAt: new Date(),
    },
  });
  const { GET } = await import("@/app/api/portal/work-orders/[id]/primka/pdf/route");
  const foreign = await GET(new Request("http://localhost/primka"), { params: Promise.resolve({ id: orderB.id }) });
  assert.equal(foreign.status, 404);
  assert.equal(await foreign.text(), "Not found");
  const own = await GET(new Request("http://localhost/primka"), { params: Promise.resolve({ id: orderA.id }) });
  assert.equal(own.status, 404);
  assert.equal(await own.text(), "Izvorno izdanje primke nije dostupno.");

  await prisma.ownerCustomerLink.deleteMany({ where: { ownerOrgId: org.id } });
  await prisma.owner.delete({ where: { id: owner.id } });
  await prisma.ownerOrg.delete({ where: { id: org.id } });
  await prisma.company.delete({ where: { id: companyA.id } });
  await prisma.company.delete({ where: { id: companyB.id } });
});

test("invoice to building without OIB stays blocked and does not borrow manager OIB", async () => {
  assert.equal(
    invoiceIssueBlockedReason({ invoiceTo: "BUILDING", buildingOib: null, managerOib: "12345678903" }),
    "Zgrada nema OIB. Izrada računa na zgradu ostaje blokirana dok pružatelj nije potvrđen.",
  );

  const company = await makeCompany("inv");
  const manager = await prisma.customer.create({
    data: {
      companyId: company.id, type: "LEGAL", category: "MANAGER", name: "Upravitelj racun",
      oib: "12345678903", street: "Savska 1", postalCode: "10000", city: "Zagreb",
      email: "racun@example.test",
    },
  });
  const building = await prisma.building.create({
    data: { companyId: company.id, name: "Zgrada bez OIB", street: "Ilica 2", postalCode: "10000", city: "Zagreb" },
  });
  const extinguisher = await prisma.extinguisher.create({
    data: {
      companyId: company.id,
      internalCode: `I-${randomUUID().slice(0, 6)}`,
      serialNumber: randomUUID().slice(0, 8),
      productionYear: 2020,
      ...(await apparatusIds()),
    },
  });
  const order = await prisma.workOrder.create({
    data: {
      companyId: company.id, orderNumber: `26-66-${randomUUID().slice(0, 3)}`, status: "LOCKED",
      customerId: manager.id, buildingId: building.id, invoiceTo: "BUILDING",
      receivedAt: new Date(), lockedAt: new Date(), receivedQty: 1,
      items: { create: { companyId: company.id, extinguisherId: extinguisher.id, servicedAt: new Date() } },
    },
  });
  const built = await buildEracuniInvoice(company.id, order.id, {
    id: "s", enabled: true, credentials: null, paymentMethod: "transakcijski", paymentDueDays: 15,
    labelKompletCode: null, labelKompletName: "komplet",     labelKompletPrice: 1, lastTestOkAt: null,
  });
  assert.equal(built.ok, false);
  if (!built.ok) {
    assert.ok(built.problems.some((line) => line.includes("Zgrada nema OIB")));
    assert.equal(built.problems.some((line) => line.includes("12345678903")), false);
  }
  await prisma.company.delete({ where: { id: company.id } });
});

test("ensurePartner OIB lookup requires resolution when duplicates exist", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({
      response: {
        status: "ok",
        PartnerList: [
          { personalID: "12345678903", code: "P1", name: "Prvi" },
          { personalID: "12345678903", code: "P2", name: "Drugi" },
        ],
      },
    }), { status: 200, headers: { "Content-Type": "application/json" } })) as typeof fetch;
  try {
    await assert.rejects(
      () => findPartnerByOib({ username: "u", secretKey: "s", token: "t" }, "12345678903"),
      PartnerResolutionError,
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("incomplete building can be completed and invoice choice kept on the same order", async () => {
  const company = await makeCompany("dopuna");
  const manager = await prisma.customer.create({
    data: {
      companyId: company.id, type: "LEGAL", category: "MANAGER", name: "Upravitelj dopuna",
      oib: "12345678903", street: "Savska 1", postalCode: "10000", city: "Zagreb",
      address: "Savska 1, 10000 Zagreb",
    },
  });
  const building = await prisma.building.create({
    data: { companyId: company.id, name: "Zgrada bez adrese" },
  });
  const management = await prisma.buildingManagement.create({
    data: { companyId: company.id, buildingId: building.id, managerCustomerId: manager.id },
  });
  const order = await prisma.workOrder.create({
    data: {
      companyId: company.id, orderNumber: `26-55-${randomUUID().slice(0, 3)}`, status: "IN_PROGRESS",
      customerId: manager.id, buildingId: building.id, managementId: management.id,
      receivedAt: new Date(), receivedQty: 0,
    },
  });

  const before = await loadWorkOrderParty(prisma, company.id, order.id);
  assert.ok(before);
  assert.equal(assessWorkOrderCompleteness(before, true).complete, false);

  await updateBuildingDetails(prisma, company.id, building.id, {
    name: "Zgrada Ilica 8",
    street: "Ilica 8",
    postalCode: "10000",
    city: "Zagreb",
    oib: null,
  });
  await prisma.workOrder.update({ where: { id: order.id }, data: { invoiceTo: "MANAGER" } });

  const after = await loadWorkOrderParty(prisma, company.id, order.id);
  assert.ok(after);
  assert.equal(after.invoiceTo, "MANAGER");
  assert.equal(after.building?.address, "Ilica 8, 10000 Zagreb");
  assert.equal(after.building?.oib, null);
  assert.equal(assessWorkOrderCompleteness(after, true).complete, true);
  assert.equal(after.id, order.id);

  await prisma.company.delete({ where: { id: company.id } });
});

test("historical send stays blocked until explicit confirmation", async () => {
  const company = await makeCompany("hist");
  const customer = await prisma.customer.create({
    data: {
      companyId: company.id, type: "LEGAL", category: "COMPANY", name: "Kupac hist",
      oib: "11111111119", street: "A 1", postalCode: "10000", city: "Zagreb",
      email: "hist@example.test",
    },
  });
  const order = await prisma.workOrder.create({
    data: {
      companyId: company.id, orderNumber: `26-44-${randomUUID().slice(0, 3)}`, status: "LOCKED",
      customerId: customer.id, receivedAt: new Date(), lockedAt: new Date(),
    },
  });
  const note = await prisma.deliveryNote.create({
    data: {
      companyId: company.id, workOrderId: order.id, number: `H-${randomUUID().slice(0, 6)}`,
      year: 2026, seq: 1, customerId: customer.id,
    },
  });
  const job = await prisma.documentMailJob.create({
    data: {
      companyId: company.id, workOrderId: order.id, customerId: customer.id,
      deliveryNoteId: note.id, documentKind: "delivery-note", documentId: note.id,
      status: "FAILED", recipients: "hist@example.test", awaitingConfirmation: true,
      error: HISTORICAL_SEND_CONFIRM,
    },
  });

  await assert.rejects(
    () => retryDocumentMail(company.id, order.id, job.id, false),
    (error: unknown) => error instanceof DocumentMailError && error.message === HISTORICAL_SEND_CONFIRM,
  );
  const still = await prisma.documentMailJob.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(still.awaitingConfirmation, true);
  assert.equal(still.confirmedAt, null);

  await retryDocumentMail(company.id, order.id, job.id, true, "tester").catch(() => null);
  const confirmed = await prisma.documentMailJob.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(confirmed.awaitingConfirmation, false);
  assert.ok(confirmed.confirmedAt);
  const decision = await prisma.customerDecision.findFirst({
    where: { companyId: company.id, workOrderId: order.id, kind: "HISTORICAL_SEND" },
  });
  assert.ok(decision);

  await prisma.company.delete({ where: { id: company.id } });
});
