/**
 * Lažni podaci za izoliranu bazu vatrolog_kupci_test.
 * Ne pokretati nad vatrolog_db.
 */
import { PrismaClient } from "@prisma/client";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("vatrolog_kupci_test")) {
  throw new Error("Odbijeno: fixture smije ići samo na vatrolog_kupci_test.");
}

const prisma = new PrismaClient();

async function main() {
  const company = await prisma.company.findFirst({ where: { id: "company_default" } });
  if (!company) throw new Error("Prvo seedaj izoliranu bazu.");

  const other = await prisma.company.upsert({
    where: { id: "company_other_kupci" },
    update: {},
    create: {
      id: "company_other_kupci",
      name: "Druga servisna",
      oib: "00000000001",
      serviceCode: "99",
      usernameSlug: "drugasrv",
      street: "Druga 1",
      city: "Split",
      postalCode: "21000",
      iban: "HR0000000000000000001",
    },
  });

  const manager = await prisma.customer.upsert({
    where: { id: "cust_manager_fixture" },
    update: {},
    create: {
      id: "cust_manager_fixture",
      companyId: company.id,
      type: "LEGAL",
      category: "MANAGER",
      categoryManuallySet: true,
      dataSource: "MANUAL",
      name: "Upravitelj Fixture d.o.o.",
      oib: "10000000000",
      street: "Savska 1",
      postalCode: "10000",
      city: "Zagreb",
      address: "Savska 1, 10000 Zagreb",
      email: "upravitelj@example.test",
    },
  });

  await prisma.buildingManager.upsert({
    where: { companyId_customerId: { companyId: company.id, customerId: manager.id } },
    update: {},
    create: {
      companyId: company.id,
      customerId: manager.id,
      invoiceSuggestion: "BUILDING_IF_OIB_ELSE_MANAGER",
    },
  });

  for (let i = 1; i <= 50; i += 1) {
    const id = `bldg_fixture_${String(i).padStart(2, "0")}`;
    await prisma.building.upsert({
      where: { id },
      update: {},
      create: {
        id,
        companyId: company.id,
        name: `Zgrada Fixture ${i}`,
        street: `Ilica ${i}`,
        postalCode: "10000",
        city: "Zagreb",
        address: `Ilica ${i}, 10000 Zagreb`,
        oib: i === 1 ? "10000000018" : null,
      },
    });
    const existing = await prisma.buildingManagement.findFirst({
      where: { buildingId: id, endedAt: null },
    });
    if (!existing) {
      await prisma.buildingManagement.create({
        data: {
          companyId: company.id,
          buildingId: id,
          managerCustomerId: manager.id,
        },
      });
    }
  }

  await prisma.customer.upsert({
    where: { id: "cust_other_tenant" },
    update: {},
    create: {
      id: "cust_other_tenant",
      companyId: other.id,
      type: "LEGAL",
      category: "COMPANY",
      name: "Tuđi kupac",
      oib: "10000000000",
      street: "Tuđa 1",
      postalCode: "21000",
      city: "Split",
      address: "Tuđa 1, 21000 Split",
    },
  });

  console.log("Fixture: upravitelj + 50 zgrada + druga tvrtka.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
