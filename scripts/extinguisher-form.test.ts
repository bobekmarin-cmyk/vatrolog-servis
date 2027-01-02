import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { loadExtinguisherFormCatalog } from "@/lib/extinguisherFormCatalog";
import { extinguisherSelectionError } from "@/lib/extinguisherSelection";
import { prisma } from "@/lib/prisma";

// Run with `npx tsx --test scripts/extinguisher-form.test.ts` after migrating and
// seeding a dedicated local vatrolog_entry_test database.
test("usage and authorization stay company-specific across warm catalog reads", async (t) => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/vatrolog_entry_test");

  const [a, b, c] = await prisma.manufacturer.findMany({
    where: { name: { in: ["KLALEDA d.o.o.", "PASTOR INŽENJERING d.d.", "PASTOR T.V.A. d.o.o."] } },
    orderBy: { name: "asc" },
  });
  const p6 = await prisma.extinguisherType.findFirstOrThrow({ where: { code: "P6" } });
  const p9 = await prisma.extinguisherType.findFirstOrThrow({ where: { code: "P9" } });

  async function fixture(manufacturerId: string, inactiveId?: string) {
    const id = randomUUID();
    await prisma.company.create({
      data: {
        id,
        name: "Test",
        serviceCode: id,
        oib: id,
        usernameSlug: "test",
        street: "Test",
        city: "Test",
        postalCode: "10000",
        iban: "Test",
      },
    });
    t.after(async () => {
      const where = { companyId: id };
      await prisma.workOrderItem.deleteMany({ where });
      await prisma.workOrder.deleteMany({ where });
      await prisma.company.delete({ where: { id } });
    });
    await prisma.companyManufacturerAuthorization.createMany({
      data: [a, b, c].map((m) => ({
        companyId: id,
        manufacturerId: m.id,
        active: m.id !== inactiveId,
      })),
    });
    const customer = await prisma.customer.create({ data: { companyId: id, type: "LEGAL", name: "Test" } });
    const order = await prisma.workOrder.create({
      data: { companyId: id, customerId: customer.id, receivedAt: new Date(), orderNumber: "test" },
    });
    for (const m of [a, b, c]) {
      const ext = await prisma.extinguisher.create({
        data: {
          companyId: id,
          manufacturerId: m.id,
          extinguisherTypeId: p9.id,
          internalCode: m.id,
          serialNumber: m.id,
          productionYear: 2025,
        },
      });
      await prisma.workOrderItem.create({
        data: {
          companyId: id,
          workOrderId: order.id,
          extinguisherId: ext.id,
          servicedAt: m.id === manufacturerId ? new Date() : null,
        },
      });
    }
    return id;
  }

  const first = await fixture(c.id);
  const second = await fixture(b.id, c.id);
  const ids = async (companyId: string) =>
    (await loadExtinguisherFormCatalog(companyId)).manufacturers.map((m) => m.id);
  assert.deepEqual(await ids(first), [c.id, a.id, b.id]);
  assert.deepEqual(await ids(second), [b.id, a.id]);
  assert.deepEqual(await ids(first), [c.id, a.id, b.id]);

  const edit = await loadExtinguisherFormCatalog(second, [c.id]);
  assert.deepEqual(
    edit.manufacturers.filter((m) => !m.authorized).map((m) => m.id),
    [c.id],
  );
  const previous = { manufacturerId: c.id, extinguisherTypeId: p6.id };
  assert.equal(await extinguisherSelectionError(first, previous), null);
  assert.match((await extinguisherSelectionError(second, previous)) ?? "", /ovlaštenje/);
  assert.equal(await extinguisherSelectionError(second, previous, previous), null);
  assert.match(
    (await extinguisherSelectionError(second, { ...previous, manufacturerId: a.id })) ?? "",
    /tip/,
  );

  await prisma.companyManufacturerAuthorization.update({
    where: { companyId_manufacturerId: { companyId: second, manufacturerId: c.id } },
    data: { active: true },
  });
  assert.deepEqual(await ids(second), [b.id, a.id, c.id]);
});
