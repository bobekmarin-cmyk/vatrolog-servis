// node --test scripts/stock-deduct-on-service.test.js
const assert = require("node:assert/strict");
const path = require("node:path");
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
const { reconcileWorkOrderStock } = require("@/lib/workOrderStock");
const { unlockWorkOrderCore } = require("@/lib/workOrderUnlock");

const prisma = new PrismaClient();
const stamp = `stk${Date.now()}`;

async function createCompany(suffix) {
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      return await prisma.company.create({
        data: {
          name: `Tvrtka ${stamp} ${suffix}`,
          oib: `${Math.floor(10000000000 + Math.random() * 89999999999)}`.slice(0, 11),
          serviceCode: String(Math.floor(10 + Math.random() * 89)),
          usernameSlug: `s${stamp}${suffix}${attempt}`.slice(0, 12),
          street: "Ulica 1",
          city: "Zagreb",
          postalCode: "10000",
          iban: "HR1210010051863000160",
        },
      });
    } catch (err) {
      if (err?.code !== "P2002") throw err;
    }
  }
  throw new Error("Nije uspjelo stvoriti testnu tvrtku s jedinstvenim serviceCode.");
}

async function createFixture() {
  const company = await createCompany("a");
  const otherCompany = await createCompany("b");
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
  const manufacturer = await prisma.manufacturer.create({
    data: { name: `MFR-${stamp}`, displayName: "TestMfrStock" },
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
  const periodic = await prisma.serviceLabel.create({
    data: { manufacturerId: manufacturer.id, kind: "PERIODIC" },
  });
  const mass = await prisma.serviceLabel.create({
    data: { manufacturerId: manufacturer.id, kind: "APPARATUS_MASS" },
  });
  await prisma.serviceLabel.create({
    data: { manufacturerId: manufacturer.id, kind: "CYLINDER_MASS" },
  });
  const part = await prisma.part.create({
    data: {
      manufacturerId: manufacturer.id,
      companyId: company.id,
      code: `BRTV-${stamp}`.slice(0, 30),
      name: "Brtva",
    },
  });
  await prisma.partStock.create({
    data: { companyId: company.id, partId: part.id, stockQty: 20, minStockQty: 0 },
  });
  await prisma.partStock.create({
    data: { companyId: otherCompany.id, partId: part.id, stockQty: 50, minStockQty: 0 },
  });
  await prisma.serviceLabelStock.create({
    data: { companyId: company.id, serviceLabelId: periodic.id, stockQty: 30, minStockQty: 0 },
  });
  await prisma.serviceLabelStock.create({
    data: { companyId: company.id, serviceLabelId: mass.id, stockQty: 30, minStockQty: 0 },
  });
  await prisma.serviceLabelStock.create({
    data: { companyId: otherCompany.id, serviceLabelId: periodic.id, stockQty: 40, minStockQty: 0 },
  });
  await prisma.serviceLabelStock.create({
    data: { companyId: otherCompany.id, serviceLabelId: mass.id, stockQty: 40, minStockQty: 0 },
  });

  const extinguisherA = await prisma.extinguisher.create({
    data: {
      companyId: company.id,
      internalCode: `ICA-${stamp}`,
      serialNumber: `SNA-${stamp}`,
      productionYear: 2020,
      manufacturerId: manufacturer.id,
      extinguisherTypeId: type.id,
    },
  });
  const extinguisherB = await prisma.extinguisher.create({
    data: {
      companyId: company.id,
      internalCode: `ICB-${stamp}`,
      serialNumber: `SNB-${stamp}`,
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
      receivedAt: new Date(),
      receivedQty: 2,
      items: {
        create: [
          { companyId: company.id, extinguisherId: extinguisherA.id, isPlaceholder: false },
          { companyId: company.id, extinguisherId: extinguisherB.id, isPlaceholder: false },
        ],
      },
    },
    include: { items: { orderBy: { createdAt: "asc" } } },
  });

  return {
    company,
    otherCompany,
    manufacturer,
    type,
    part,
    periodic,
    mass,
    order,
    itemA: order.items[0],
    itemB: order.items[1],
  };
}

async function stockOf(companyId, partId) {
  const row = await prisma.partStock.findUnique({
    where: { companyId_partId: { companyId, partId } },
  });
  return row?.stockQty ?? 0;
}

async function labelStockOf(companyId, serviceLabelId) {
  const row = await prisma.serviceLabelStock.findUnique({
    where: { companyId_serviceLabelId: { companyId, serviceLabelId } },
  });
  return row?.stockQty ?? 0;
}

async function saveService(itemId, companyId, partId, quantity) {
  await prisma.workOrderItem.update({
    where: { id: itemId },
    data: { periodicDone: true, servicedAt: new Date(), labelNumber: `L-${itemId}`.slice(0, 40) },
  });
  await prisma.workOrderItemPart.deleteMany({ where: { workOrderItemId: itemId } });
  if (quantity > 0) {
    await prisma.workOrderItemPart.create({
      data: { companyId, workOrderItemId: itemId, partId, quantity },
    });
  }
}

async function reconcile(companyId, workOrderId) {
  await prisma.$transaction(async (tx) => {
    await reconcileWorkOrderStock(tx, { companyId, workOrderId });
  });
}

let fx;

before(async () => {
  fx = await createFixture();
});

after(async () => {
  if (fx?.company?.id) {
    const workOrderIds = (
      await prisma.workOrder.findMany({
        where: { companyId: { in: [fx.company.id, fx.otherCompany.id] } },
        select: { id: true },
      })
    ).map((row) => row.id);
    if (workOrderIds.length > 0) {
      await prisma.workOrderLabelConsumption.deleteMany({ where: { workOrderId: { in: workOrderIds } } });
      await prisma.workOrderPartConsumption.deleteMany({ where: { workOrderId: { in: workOrderIds } } });
      await prisma.workOrderItemPart.deleteMany({
        where: { workOrderItem: { workOrderId: { in: workOrderIds } } },
      });
      await prisma.workOrderItem.deleteMany({ where: { workOrderId: { in: workOrderIds } } });
      await prisma.workOrder.deleteMany({ where: { id: { in: workOrderIds } } });
    }
    await prisma.company.delete({ where: { id: fx.company.id } }).catch(() => {});
    await prisma.company.delete({ where: { id: fx.otherCompany.id } }).catch(() => {});
  }
  if (fx?.manufacturer?.id) {
    await prisma.serviceLabel.deleteMany({ where: { manufacturerId: fx.manufacturer.id } }).catch(() => {});
    await prisma.part.deleteMany({ where: { manufacturerId: fx.manufacturer.id } }).catch(() => {});
    await prisma.extinguisherType.delete({ where: { id: fx.type.id } }).catch(() => {});
    await prisma.manufacturer.delete({ where: { id: fx.manufacturer.id } }).catch(() => {});
  }
  await prisma.$disconnect();
});

test("spremanje servisa jednog aparata odmah skida dijelove i naljepnice", async () => {
  await saveService(fx.itemA.id, fx.company.id, fx.part.id, 3);
  await reconcile(fx.company.id, fx.order.id);

  assert.equal(await stockOf(fx.company.id, fx.part.id), 17);
  assert.equal(await labelStockOf(fx.company.id, fx.periodic.id), 29);
  assert.equal(await labelStockOf(fx.company.id, fx.mass.id), 29);
  assert.equal(await stockOf(fx.otherCompany.id, fx.part.id), 50);
  assert.equal(await labelStockOf(fx.otherCompany.id, fx.periodic.id), 40);

  const snapshot = await prisma.workOrderPartConsumption.findMany({
    where: { workOrderId: fx.order.id },
  });
  assert.equal(snapshot.length, 1);
  assert.equal(snapshot[0].quantity, 3);
});

test("drugi aparat na istom nalogu skida samo svoju kolicinu", async () => {
  await saveService(fx.itemB.id, fx.company.id, fx.part.id, 2);
  await reconcile(fx.company.id, fx.order.id);

  assert.equal(await stockOf(fx.company.id, fx.part.id), 15);
  assert.equal(await labelStockOf(fx.company.id, fx.periodic.id), 28);
  assert.equal(await labelStockOf(fx.company.id, fx.mass.id), 28);
});

test("izmjena spremljenog servisa uskladjuje stanje i ne skida dvaput", async () => {
  await saveService(fx.itemA.id, fx.company.id, fx.part.id, 1);
  await reconcile(fx.company.id, fx.order.id);

  assert.equal(await stockOf(fx.company.id, fx.part.id), 17);
  assert.equal(await labelStockOf(fx.company.id, fx.periodic.id), 28);

  await reconcile(fx.company.id, fx.order.id);
  assert.equal(await stockOf(fx.company.id, fx.part.id), 17);
});

test("reset servisa vraca dijelove i naljepnice tog aparata", async () => {
  await prisma.workOrderItemPart.deleteMany({ where: { workOrderItemId: fx.itemA.id } });
  await prisma.workOrderItem.update({
    where: { id: fx.itemA.id },
    data: { periodicDone: false, servicedAt: null, labelNumber: null },
  });
  await reconcile(fx.company.id, fx.order.id);

  assert.equal(await stockOf(fx.company.id, fx.part.id), 18);
  assert.equal(await labelStockOf(fx.company.id, fx.periodic.id), 29);
  assert.equal(await labelStockOf(fx.company.id, fx.mass.id), 29);
});

test("zakljucavanje nakon spremljenih servisa ne skida stanje drugi put", async () => {
  await saveService(fx.itemA.id, fx.company.id, fx.part.id, 1);
  await reconcile(fx.company.id, fx.order.id);
  assert.equal(await stockOf(fx.company.id, fx.part.id), 17);

  await prisma.workOrder.update({
    where: { id: fx.order.id },
    data: { status: "LOCKED", lockedAt: new Date(), finishedAt: new Date() },
  });
  await reconcile(fx.company.id, fx.order.id);

  assert.equal(await stockOf(fx.company.id, fx.part.id), 17);
  assert.equal(await labelStockOf(fx.company.id, fx.periodic.id), 28);
  assert.equal(await labelStockOf(fx.company.id, fx.mass.id), 28);
});

test("otkljucavanje i ponovno zakljucavanje ne skidaju stanje drugi put", async () => {
  await unlockWorkOrderCore(fx.company.id, fx.order.id);
  assert.equal(await stockOf(fx.company.id, fx.part.id), 17);
  assert.equal(await labelStockOf(fx.company.id, fx.periodic.id), 28);

  const snapshots = await prisma.workOrderPartConsumption.findMany({
    where: { workOrderId: fx.order.id },
  });
  assert.equal(snapshots.length, 1);

  await prisma.workOrder.update({
    where: { id: fx.order.id },
    data: { status: "LOCKED", lockedAt: new Date(), finishedAt: new Date() },
  });
  await reconcile(fx.company.id, fx.order.id);

  assert.equal(await stockOf(fx.company.id, fx.part.id), 17);
  assert.equal(await labelStockOf(fx.company.id, fx.periodic.id), 28);
});

test("vec zakljucan nalog sa starim snapshotom ne skida stanje ponovo", async () => {
  const beforeParts = await stockOf(fx.company.id, fx.part.id);
  const beforePeriodic = await labelStockOf(fx.company.id, fx.periodic.id);

  await prisma.workOrder.update({
    where: { id: fx.order.id },
    data: { status: "LOCKED", lockedAt: new Date(), finishedAt: new Date() },
  });
  await reconcile(fx.company.id, fx.order.id);

  assert.equal(await stockOf(fx.company.id, fx.part.id), beforeParts);
  assert.equal(await labelStockOf(fx.company.id, fx.periodic.id), beforePeriodic);
});

test("otvoreni nalog sa servisom prije izmjene skida stanje pri prvom uskladjivanju", async () => {
  const company = await createCompany("c");
  const customer = await prisma.customer.create({
    data: {
      companyId: company.id,
      type: "LEGAL",
      name: "Kupac C",
      oib: "11111111114",
      street: "Ilica 3",
      postalCode: "10000",
      city: "Zagreb",
      address: "Ilica 3, Zagreb",
    },
  });
  await prisma.partStock.create({
    data: { companyId: company.id, partId: fx.part.id, stockQty: 10, minStockQty: 0 },
  });
  await prisma.serviceLabelStock.create({
    data: { companyId: company.id, serviceLabelId: fx.periodic.id, stockQty: 8, minStockQty: 0 },
  });
  await prisma.serviceLabelStock.create({
    data: { companyId: company.id, serviceLabelId: fx.mass.id, stockQty: 8, minStockQty: 0 },
  });
  const extinguisher = await prisma.extinguisher.create({
    data: {
      companyId: company.id,
      internalCode: `ICC-${stamp}`,
      serialNumber: `SNC-${stamp}`,
      productionYear: 2020,
      manufacturerId: fx.manufacturer.id,
      extinguisherTypeId: fx.type.id,
    },
  });
  const order = await prisma.workOrder.create({
    data: {
      companyId: company.id,
      orderNumber: `26c-${stamp}`.slice(0, 20),
      status: "IN_PROGRESS",
      customerId: customer.id,
      receivedAt: new Date(),
      receivedQty: 1,
      items: {
        create: [
          {
            companyId: company.id,
            extinguisherId: extinguisher.id,
            isPlaceholder: false,
            periodicDone: true,
            servicedAt: new Date(),
            labelNumber: `LC-${stamp}`.slice(0, 40),
          },
        ],
      },
    },
    include: { items: true },
  });
  await prisma.workOrderItemPart.create({
    data: {
      companyId: company.id,
      workOrderItemId: order.items[0].id,
      partId: fx.part.id,
      quantity: 4,
    },
  });

  await reconcile(company.id, order.id);
  assert.equal(await stockOf(company.id, fx.part.id), 6);
  assert.equal(await labelStockOf(company.id, fx.periodic.id), 7);
  await reconcile(company.id, order.id);
  assert.equal(await stockOf(company.id, fx.part.id), 6);

  await prisma.workOrderLabelConsumption.deleteMany({ where: { workOrderId: order.id } });
  await prisma.workOrderPartConsumption.deleteMany({ where: { workOrderId: order.id } });
  await prisma.workOrderItemPart.deleteMany({ where: { workOrderItemId: order.items[0].id } });
  await prisma.workOrderItem.deleteMany({ where: { workOrderId: order.id } });
  await prisma.workOrder.delete({ where: { id: order.id } });
  await prisma.extinguisher.delete({ where: { id: extinguisher.id } });
  await prisma.company.delete({ where: { id: company.id } });
});

async function createConcurrentOrder(company, customer, suffix, quantity) {
  const extinguisher = await prisma.extinguisher.create({
    data: {
      companyId: company.id,
      internalCode: `IC${suffix}-${stamp}`.slice(0, 40),
      serialNumber: `SN${suffix}-${stamp}`.slice(0, 40),
      productionYear: 2020,
      manufacturerId: fx.manufacturer.id,
      extinguisherTypeId: fx.type.id,
    },
  });
  const order = await prisma.workOrder.create({
    data: {
      companyId: company.id,
      orderNumber: `26${suffix}-${stamp}`.slice(0, 20),
      status: "IN_PROGRESS",
      customerId: customer.id,
      receivedAt: new Date(),
      receivedQty: 1,
      items: {
        create: [
          {
            companyId: company.id,
            extinguisherId: extinguisher.id,
            isPlaceholder: false,
            periodicDone: true,
            servicedAt: new Date(),
            labelNumber: `L${suffix}-${stamp}`.slice(0, 40),
          },
        ],
      },
    },
    include: { items: true },
  });
  await prisma.workOrderItemPart.create({
    data: {
      companyId: company.id,
      workOrderItemId: order.items[0].id,
      partId: fx.part.id,
      quantity,
    },
  });
  return { order, extinguisher };
}

async function cleanupConcurrentCompany(company, orders) {
  const workOrderIds = orders.map((row) => row.order.id);
  await prisma.workOrderLabelConsumption.deleteMany({ where: { workOrderId: { in: workOrderIds } } });
  await prisma.workOrderPartConsumption.deleteMany({ where: { workOrderId: { in: workOrderIds } } });
  await prisma.workOrderItemPart.deleteMany({
    where: { workOrderItem: { workOrderId: { in: workOrderIds } } },
  });
  await prisma.workOrderItem.deleteMany({ where: { workOrderId: { in: workOrderIds } } });
  await prisma.workOrder.deleteMany({ where: { id: { in: workOrderIds } } });
  await prisma.extinguisher.deleteMany({
    where: { id: { in: orders.map((row) => row.extinguisher.id) } },
  });
  await prisma.company.delete({ where: { id: company.id } });
}

test("dva naloga istovremeno skidaju isti dio i oba odbitka ostaju", async () => {
  const company = await createCompany("d");
  const customer = await prisma.customer.create({
    data: {
      companyId: company.id,
      type: "LEGAL",
      name: "Kupac D",
      oib: "11111111115",
      street: "Ilica 4",
      postalCode: "10000",
      city: "Zagreb",
      address: "Ilica 4, Zagreb",
    },
  });
  await prisma.partStock.create({
    data: { companyId: company.id, partId: fx.part.id, stockQty: 20, minStockQty: 0 },
  });
  await prisma.serviceLabelStock.create({
    data: { companyId: company.id, serviceLabelId: fx.periodic.id, stockQty: 10, minStockQty: 0 },
  });
  await prisma.serviceLabelStock.create({
    data: { companyId: company.id, serviceLabelId: fx.mass.id, stockQty: 10, minStockQty: 0 },
  });

  const first = await createConcurrentOrder(company, customer, "d1", 3);
  const second = await createConcurrentOrder(company, customer, "d2", 5);

  await Promise.all([
    reconcile(company.id, first.order.id),
    reconcile(company.id, second.order.id),
  ]);

  assert.equal(await stockOf(company.id, fx.part.id), 12);
  assert.equal(await stockOf(fx.otherCompany.id, fx.part.id), 50);

  const snapshots = await prisma.workOrderPartConsumption.findMany({
    where: { workOrderId: { in: [first.order.id, second.order.id] } },
    orderBy: { quantity: "asc" },
  });
  assert.equal(snapshots.length, 2);
  assert.equal(snapshots[0].quantity, 3);
  assert.equal(snapshots[1].quantity, 5);

  await cleanupConcurrentCompany(company, [first, second]);
});

test("dva naloga istovremeno stvaraju prvi red zalihe i oba odbitka ostaju", async () => {
  const company = await createCompany("e");
  const customer = await prisma.customer.create({
    data: {
      companyId: company.id,
      type: "LEGAL",
      name: "Kupac E",
      oib: "11111111116",
      street: "Ilica 5",
      postalCode: "10000",
      city: "Zagreb",
      address: "Ilica 5, Zagreb",
    },
  });
  await prisma.serviceLabelStock.create({
    data: { companyId: company.id, serviceLabelId: fx.periodic.id, stockQty: 10, minStockQty: 0 },
  });
  await prisma.serviceLabelStock.create({
    data: { companyId: company.id, serviceLabelId: fx.mass.id, stockQty: 10, minStockQty: 0 },
  });

  const first = await createConcurrentOrder(company, customer, "e1", 2);
  const second = await createConcurrentOrder(company, customer, "e2", 4);

  await Promise.all([
    reconcile(company.id, first.order.id),
    reconcile(company.id, second.order.id),
  ]);

  assert.equal(await stockOf(company.id, fx.part.id), -6);
  assert.equal(await stockOf(fx.otherCompany.id, fx.part.id), 50);

  await cleanupConcurrentCompany(company, [first, second]);
});
