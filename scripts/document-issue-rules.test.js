// node --test scripts/document-issue-rules.test.js
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { registerHooks } = require("node:module");
const { test, before, after } = require("node:test");

require("ts-node").register({
  project: "tsconfig.seed.json",
  transpileOnly: true,
  compilerOptions: { module: "CommonJS", moduleResolution: "node" },
});
registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith("@/") ? path.resolve("src", name.slice(2)) : name, context);
  },
});

const { PrismaClient } = require("@prisma/client");
const { hashDocumentContent, issuedDocumentsAccessible } = require("@/lib/documentContentHash");
const { ensureRegisterIssuedOnLock, listRegisterIssues } = require("@/lib/registerIssue");
const { unlockWorkOrderCore, unlockWorkOrderStatusOnly } = require("@/lib/workOrderUnlock");
const {
  issueDeliveryNoteForWorkOrder,
  getActiveDeliveryNote,
} = require("@/lib/deliveryNoteIssue");
const { buildRegisterPdfData } = require("@/lib/pdf/workOrderDocumentBuilders");

const prisma = new PrismaClient();
const stamp = `t${Date.now()}`;

function pdfText(buf) {
  const file = path.join(os.tmpdir(), `dn-${Date.now()}-${Math.random().toString(16).slice(2)}.pdf`);
  fs.writeFileSync(file, buf);
  try {
    return execFileSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" });
  } finally {
    fs.unlinkSync(file);
  }
}

async function createFixture() {
  const company = await prisma.company.create({
    data: {
      name: `Tvrtka ${stamp}`,
      oib: `${Math.floor(10000000000 + Math.random() * 89999999999)}`.slice(0, 11),
      serviceCode: String(Math.floor(10 + Math.random() * 89)),
      usernameSlug: `t${stamp}`.slice(0, 12),
      street: "Ulica 1",
      city: "Zagreb",
      postalCode: "10000",
      iban: "HR1210010051863000160",
    },
  });
  const customer = await prisma.customer.create({
    data: {
      companyId: company.id,
      type: "LEGAL",
      name: "Kupac A",
      oib: "11111111112",
      street: "Ilica 1",
      postalCode: "10000",
      city: "Zagreb",
      address: "Ilica 1, Zagreb",
    },
  });
  const otherCustomer = await prisma.customer.create({
    data: {
      companyId: company.id,
      type: "LEGAL",
      name: "Kupac B",
      oib: "11111111113",
      street: "Ilica 2",
      postalCode: "10000",
      city: "Zagreb",
      address: "Ilica 2, Zagreb",
    },
  });
  const department = await prisma.customerDepartment.create({
    data: { companyId: company.id, customerId: customer.id, name: "Pogon" },
  });
  const otherDepartment = await prisma.customerDepartment.create({
    data: { companyId: company.id, customerId: customer.id, name: "Skladiste" },
  });
  const agent = await prisma.agentType.upsert({
    where: { code: "PRAH" },
    update: {},
    create: { code: "PRAH", label: "Prah", sortOrder: 10 },
  });
  const construction = await prisma.construction.upsert({
    where: { code: "STORED_PRESSURE" },
    update: {},
    create: { code: "STORED_PRESSURE", label: "Stalni tlak", prefix: "P", sortOrder: 10 },
  });
  const manufacturer = await prisma.manufacturer.upsert({
    where: { name: `MFR-${stamp}` },
    update: {},
    create: { name: `MFR-${stamp}`, displayName: "TestMfr" },
  });
  const type = await prisma.extinguisherType.create({
    data: {
      code: `P6-${stamp}`.slice(0, 20),
      name: "P6",
      agentId: agent.id,
      constructionId: construction.id,
      capacity: 6,
      capacityUnit: "KG",
    },
  });
  const extinguisher = await prisma.extinguisher.create({
    data: {
      companyId: company.id,
      internalCode: `IC-${stamp}`,
      serialNumber: `SN-${stamp}`,
      productionYear: 2020,
      manufacturerId: manufacturer.id,
      extinguisherTypeId: type.id,
    },
  });
  const order = await prisma.workOrder.create({
    data: {
      companyId: company.id,
      orderNumber: `26-${stamp}`.slice(0, 20),
      status: "IN_PROGRESS",
      customerId: customer.id,
      departmentId: department.id,
      receivedAt: new Date(),
      receivedQty: 1,
      items: {
        create: [
          {
            companyId: company.id,
            extinguisherId: extinguisher.id,
            isPlaceholder: false,
            servicedAt: new Date(),
            serviceLocationText: "Ulaz",
          },
        ],
      },
    },
    include: { items: true },
  });
  return {
    company,
    customer,
    otherCustomer,
    department,
    otherDepartment,
    extinguisher,
    order,
  };
}

async function lockOrder(orderId) {
  const now = new Date();
  await prisma.workOrder.update({
    where: { id: orderId },
    data: { status: "LOCKED", lockedAt: now, finishedAt: now },
  });
  return ensureRegisterIssuedOnLock(orderId);
}

let fx;

before(async () => {
  fx = await createFixture();
});

after(async () => {
  if (fx?.company?.id) {
    await prisma.company.delete({ where: { id: fx.company.id } }).catch(() => {});
  }
  await prisma.$disconnect();
});

test("nema upisnika prije zakljucavanja", async () => {
  const issues = await listRegisterIssues(fx.order.id);
  assert.equal(issues.length, 0);
  const skipped = await ensureRegisterIssuedOnLock(fx.order.id);
  assert.equal(skipped, null);
  assert.equal(issuedDocumentsAccessible("IN_PROGRESS"), false);
  const pdf = await fetch(`http://127.0.0.1:${process.env.PORT || "3000"}/work-orders/${fx.order.id}/register/pdf`).catch(() => null);
  if (pdf) {
    assert.notEqual(pdf.status, 200);
  }
});

test("prvo zakljucavanje izdaje Upisnik #1 i ne izdaje otpremnicu", async () => {
  const issued = await lockOrder(fx.order.id);
  assert.equal(issued.created, true);
  assert.equal(issued.version, 1);
  const issues = await listRegisterIssues(fx.order.id);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].version, 1);
  assert.equal(issues[0].hasPdf, true);
  const notes = await prisma.deliveryNote.count({ where: { workOrderId: fx.order.id } });
  assert.equal(notes, 0);
});

test("otkljucavanje ostavlja izdani upisnik, ali dokumenti nisu dostupni", async () => {
  await unlockWorkOrderCore(fx.company.id, fx.order.id);
  const order = await prisma.workOrder.findUnique({ where: { id: fx.order.id } });
  assert.equal(order.status, "IN_PROGRESS");
  assert.ok(order.lastUnlockedAt);
  const issues = await listRegisterIssues(fx.order.id);
  assert.equal(issues.length, 1);
  assert.equal(issuedDocumentsAccessible(order.status), false);
});

test("ponovno zakljucavanje bez izmjene ostavlja Upisnik #1", async () => {
  const issued = await lockOrder(fx.order.id);
  assert.equal(issued.created, false);
  assert.equal(issued.version, 1);
  const issues = await listRegisterIssues(fx.order.id);
  assert.equal(issues.length, 1);
});

test("ponovno zakljucavanje nakon izmjene stavke izdaje Upisnik #2", async () => {
  await unlockWorkOrderCore(fx.company.id, fx.order.id);
  await prisma.workOrderItem.update({
    where: { id: fx.order.items[0].id },
    data: { serviceLocationText: "Kat 2" },
  });
  const issued = await lockOrder(fx.order.id);
  assert.equal(issued.created, true);
  assert.equal(issued.version, 2);
});

test("ponovno zakljucavanje nakon izmjene kupca izdaje novi upisnik", async () => {
  await unlockWorkOrderCore(fx.company.id, fx.order.id);
  await prisma.workOrder.update({
    where: { id: fx.order.id },
    data: { customerId: fx.otherCustomer.id, departmentId: null },
  });
  const issued = await lockOrder(fx.order.id);
  assert.equal(issued.created, true);
  assert.equal(issued.version, 3);
});

test("ponovno zakljucavanje nakon izmjene tvrtke izdaje novi upisnik", async () => {
  await unlockWorkOrderCore(fx.company.id, fx.order.id);
  await prisma.company.update({
    where: { id: fx.company.id },
    data: { name: `Tvrtka izmijenjena ${stamp}` },
  });
  const issued = await lockOrder(fx.order.id);
  assert.equal(issued.created, true);
  assert.equal(issued.version, 4);
});

test("ponovno zakljucavanje nakon izmjene odjela izdaje novi upisnik", async () => {
  await unlockWorkOrderCore(fx.company.id, fx.order.id);
  await prisma.workOrder.update({
    where: { id: fx.order.id },
    data: { customerId: fx.customer.id, departmentId: fx.otherDepartment.id },
  });
  const issued = await lockOrder(fx.order.id);
  assert.equal(issued.created, true);
  assert.equal(issued.version, 5);
});

test("izmjena tvrtke dok je nalog zakljucan ne izdaje novi upisnik", async () => {
  await prisma.company.update({
    where: { id: fx.company.id },
    data: { phone: "01-111-111" },
  });
  const issued = await ensureRegisterIssuedOnLock(fx.order.id);
  assert.equal(issued.created, false);
  assert.equal(issued.version, 5);
});

test("platformsko otkljucavanje broji se kao otkljucavanje za novi upisnik", async () => {
  await unlockWorkOrderStatusOnly(fx.order.id);
  await prisma.workOrderItem.update({
    where: { id: fx.order.items[0].id },
    data: { serviceLocationText: "Kat 3" },
  });
  const issued = await lockOrder(fx.order.id);
  assert.equal(issued.created, true);
  assert.equal(issued.version, 6);
});

test("identicna zamjenska otpremnica se odbija", async () => {
  const first = await issueDeliveryNoteForWorkOrder({
    workOrderId: fx.order.id,
    companyId: fx.company.id,
    accountUserId: null,
    issueKind: "first",
  });
  assert.ok(first.number);
  await assert.rejects(
    () =>
      issueDeliveryNoteForWorkOrder({
        workOrderId: fx.order.id,
        companyId: fx.company.id,
        accountUserId: null,
        issueKind: "reissue",
      }),
    /SAME_CONTENT/,
  );
  const active = await getActiveDeliveryNote(prisma, fx.company.id, fx.order.id);
  assert.equal(active.number, first.number);
});

test("zamjenska otpremnica s drugim sadrzajem prolazi, a PDF sadrzi recenicu o zamjeni", async () => {
  const previous = await getActiveDeliveryNote(prisma, fx.company.id, fx.order.id);
  await prisma.customer.update({
    where: { id: fx.customer.id },
    data: { name: "Kupac A izmijenjen" },
  });
  const replaced = await issueDeliveryNoteForWorkOrder({
    workOrderId: fx.order.id,
    companyId: fx.company.id,
    accountUserId: null,
    issueKind: "reissue",
  });
  assert.notEqual(replaced.number, previous.number);
  const stored = await prisma.deliveryNote.findUnique({
    where: { id: replaced.deliveryNoteId },
    select: { pdfStoragePath: true, replacesNumber: true },
  });
  assert.equal(stored.replacesNumber, previous.number);
  const pdf = fs.readFileSync(stored.pdfStoragePath);
  const text = pdfText(pdf);
  assert.match(text, new RegExp(`Zamjenjuje otpremnicu ${previous.number}`));
});

test("stara otpremnica bez snimke smije se zamijeniti jednom", async () => {
  const active = await getActiveDeliveryNote(prisma, fx.company.id, fx.order.id);
  await prisma.deliveryNote.update({
    where: { id: active.id },
    data: { contentHash: null, contentSnapshot: null },
  });
  const replaced = await issueDeliveryNoteForWorkOrder({
    workOrderId: fx.order.id,
    companyId: fx.company.id,
    accountUserId: null,
    issueKind: "reissue",
  });
  assert.ok(replaced.number);
  await assert.rejects(
    () =>
      issueDeliveryNoteForWorkOrder({
        workOrderId: fx.order.id,
        companyId: fx.company.id,
        accountUserId: null,
        issueKind: "reissue",
      }),
    /SAME_CONTENT/,
  );
});

test("hash snimke upisnika razlikuje izmjenu stavke", async () => {
  const a = await buildRegisterPdfData(fx.order.id);
  const hashA = hashDocumentContent(a.snapshot);
  await prisma.workOrderItem.update({
    where: { id: fx.order.items[0].id },
    data: { serviceLocationText: "Hash test" },
  });
  const b = await buildRegisterPdfData(fx.order.id);
  assert.notEqual(hashA, hashDocumentContent(b.snapshot));
});
