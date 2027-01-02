import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { loadExtinguisherFormCatalog } from "@/lib/extinguisherFormCatalog";
import { groupManufacturerTypes } from "@/lib/extinguisherTypeGroups";
import { extinguisherSelectionError } from "@/lib/extinguisherSelection";
import { prisma } from "@/lib/prisma";

test("the three quick columns and full menu preserve each construction and manufacturer order", () => {
  const types = ["CO2", "CUSTOM", "CARTRIDGE", "STORED_PRESSURE", "STORED_PRESSURE", "CO2"].map(
    (code, index) => ({
      id: String(index), code: String(index), name: String(index), agent: null,
      construction: { code, label: code === "CUSTOM" ? "Dodatna" : code },
    }),
  );
  const links = ["4", "3", "1", "2", "0"].map((extinguisherTypeId, sortOrder) => ({
    extinguisherTypeId, sortOrder, favorite: true,
  }));
  for (const favorite of [true, false]) {
    const groups = groupManufacturerTypes(types, links.map((link) => ({ ...link, favorite })));
    assert.deepEqual(groups.options.map((g) => g.label), ["Stalni tlak", "Bočica", "CO₂", "Dodatna"]);
    assert.deepEqual(groups.options.map((g) => g.types.map((type) => type.id)), [["4", "3"], ["2"], ["0"], ["1"]]);
    assert.deepEqual(groups.buttons.flatMap((g) => g.favorites.map((type) => type.id)), favorite ? ["4", "3", "2", "0", "1"] : []);
  }
  const mixed = groupManufacturerTypes(types, links.map((link) => ({ ...link, favorite: link.sortOrder === 0 })));
  assert.deepEqual(mixed.buttons.map((g) => g.label), ["Stalni tlak", "Bočica", "CO₂"]);
  assert.deepEqual(mixed.buttons.map((g) => g.favorites.length), [1, 0, 0]);
  assert.equal(mixed.options.flatMap((g) => g.types).length, 5);
});

// Run with `npx tsx --test scripts/extinguisher-form.test.ts` after migrating and
// seeding a dedicated local vatrolog_entry_test database.
function requireTestDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/vatrolog_entry_test");
}

test("shared types retain independent favorites and order across catalog reloads", async (t) => {
  requireTestDatabase();
  const shared = await prisma.extinguisherType.findMany({
    where: { code: { in: ["P6", "P9"] } }, orderBy: { code: "asc" },
  });
  const [p6, p9] = shared;
  const ids = [randomUUID(), randomUUID()];
  for (const id of ids) {
    await prisma.manufacturer.create({
      data: {
        name: id, id,
        supportedTypes: { create: [p9, p6].map(({ id: extinguisherTypeId }, sortOrder) => ({
          extinguisherTypeId, sortOrder, favorite: true,
        })) },
      },
    });
    t.after(async () => { await prisma.manufacturer.delete({ where: { id } }); });
  }
  async function favorites() {
    const catalog = await loadExtinguisherFormCatalog("company_default", ids);
    return ids.map((id) => {
      const manufacturer = catalog.manufacturers.find((m) => m.id === id)!;
      return groupManufacturerTypes(catalog.types, manufacturer.supportedTypes)
        .buttons.flatMap((g) => g.favorites.map((type) => type.code));
    });
  }
  assert.deepEqual(await favorites(), [["P9", "P6"], ["P9", "P6"]]);
  const where = { manufacturerId_extinguisherTypeId: { manufacturerId: ids[0], extinguisherTypeId: p9.id } };
  await prisma.manufacturerExtinguisherType.update({ where, data: { favorite: false } });
  assert.deepEqual(await favorites(), [["P6"], ["P9", "P6"]]);
  await prisma.manufacturerExtinguisherType.update({ where, data: { favorite: true, sortOrder: 2 } });
  assert.deepEqual(await favorites(), [["P6", "P9"], ["P9", "P6"]]);
});

test("usage and authorization stay company-specific across catalog reads", async (t) => {
  requireTestDatabase();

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
