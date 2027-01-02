/**
 * Migracija stare sheme s podacima. Samo vatrolog_kupci_migrate / vatrolog_kupci_deploy.
 * Ne dira vatrolog_db ni vatrolog_kupci_test.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const MIGRATIONS = join(process.cwd(), "prisma/migrations");
const NEW_MIGRATION = "20270102120000_customer_categories_buildings";

function psql(database: string, sql: string): string {
  return execFileSync(
    "psql",
    [`postgresql://vatrolog:vatrolog@127.0.0.1:5432/${database}`, "-v", "ON_ERROR_STOP=1", "-tA", "-c", sql],
    { encoding: "utf8" },
  ).trim();
}

function psqlFile(database: string, file: string) {
  execFileSync(
    "psql",
    [`postgresql://vatrolog:vatrolog@127.0.0.1:5432/${database}`, "-v", "ON_ERROR_STOP=1", "-f", file],
    { encoding: "utf8" },
  );
}

function recreateDb(name: string) {
  assert.equal(name.startsWith("vatrolog_kupci_"), true);
  psql("postgres", `DROP DATABASE IF EXISTS ${name}`);
  psql("postgres", `CREATE DATABASE ${name} OWNER vatrolog`);
}

function migrationDirs(): string[] {
  return readdirSync(MIGRATIONS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

test("old schema with data keeps ids, marks LEGAL for review, and keeps unique OIB", () => {
  const db = "vatrolog_kupci_migrate";
  recreateDb(db);
  for (const name of migrationDirs()) {
    if (name >= NEW_MIGRATION) break;
    psqlFile(db, join(MIGRATIONS, name, "migration.sql"));
  }

  psql(db, `
    INSERT INTO "Company" (id, name, oib, "serviceCode", "usernameSlug", street, city, "postalCode", iban, "createdAt", "updatedAt")
    VALUES ('co_old', 'Stara tvrtka', '00000000001', '77', 'staratv', 'Ulica 1', 'Zagreb', '10000', 'HR0000000000000000000', NOW(), NOW())
  `);
  psql(db, `
    INSERT INTO "Customer" (id, "companyId", type, name, oib, street, "postalCode", city, address, "createdAt", "updatedAt")
    VALUES
      ('cust_legal', 'co_old', 'LEGAL', 'Stara pravna', '12345678903', 'Ilica 1', '10000', 'Zagreb', 'Ilica 1, Zagreb', NOW(), NOW()),
      ('cust_craft', 'co_old', 'CRAFT', 'Stari obrt', '11111111119', 'Obrt 1', '10000', 'Zagreb', 'Obrt 1, Zagreb', NOW(), NOW()),
      ('cust_person', 'co_old', 'PERSON', 'Ana Anić', NULL, NULL, NULL, NULL, NULL, NOW(), NOW())
  `);
  psql(db, `
    INSERT INTO "WorkOrder" (id, "companyId", "orderNumber", status, "customerId", "receivedAt", "receivedQty", "createdAt", "updatedAt")
    VALUES ('wo_old', 'co_old', '26-01-001', 'IN_PROGRESS', 'cust_legal', NOW(), 0, NOW(), NOW())
  `);

  psqlFile(db, join(MIGRATIONS, NEW_MIGRATION, "migration.sql"));

  const ids = psql(db, `SELECT id FROM "Customer" ORDER BY id`);
  assert.equal(ids, "cust_craft\ncust_legal\ncust_person");
  assert.equal(psql(db, `SELECT COALESCE(category::text, 'null') || ',' || "categoryReviewRequired" FROM "Customer" WHERE id = 'cust_legal'`), "null,true");
  assert.equal(psql(db, `SELECT category FROM "Customer" WHERE id = 'cust_craft'`), "CRAFT");
  assert.equal(psql(db, `SELECT category FROM "Customer" WHERE id = 'cust_person'`), "PERSON");
  assert.equal(psql(db, `SELECT "customerId" FROM "WorkOrder" WHERE id = 'wo_old'`), "cust_legal");
  assert.equal(
    psql(db, `SELECT COUNT(*) FROM pg_indexes WHERE tablename = 'Customer' AND indexname = 'Customer_companyId_oib_key'`),
    "1",
  );

  let duplicateRejected = false;
  try {
    psql(db, `
      INSERT INTO "Customer" (id, "companyId", type, name, oib, "createdAt", "updatedAt")
      VALUES ('cust_dup', 'co_old', 'LEGAL', 'Duplikat', '12345678903', NOW(), NOW())
    `);
  } catch {
    duplicateRejected = true;
  }
  assert.equal(duplicateRejected, true);
  assert.equal(migrationDirs().includes("20270102140000_customer_oib_nonunique"), true);
});

test("phase 2 migrate deploy drops unique OIB and keeps the search index", () => {
  const db = "vatrolog_kupci_deploy";
  recreateDb(db);
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: `postgresql://vatrolog:vatrolog@127.0.0.1:5432/${db}` },
    stdio: "pipe",
  });
  assert.equal(
    psql(db, `SELECT COUNT(*) FROM pg_indexes WHERE tablename = 'Customer' AND indexname = 'Customer_companyId_oib_key'`),
    "0",
  );
  assert.equal(
    psql(db, `SELECT COUNT(*) FROM pg_indexes WHERE tablename = 'Customer' AND indexname = 'Customer_companyId_oib_idx'`),
    "1",
  );
  psql(db, `
    INSERT INTO "Company" (id, name, oib, "serviceCode", "usernameSlug", street, city, "postalCode", iban, "createdAt", "updatedAt")
    VALUES ('co_dup', 'Dup tvrtka', '00000000001', '78', 'duptv', 'Ulica 1', 'Zagreb', '10000', 'HR0000000000000000000', NOW(), NOW())
  `);
  psql(db, `
    INSERT INTO "Customer" (id, "companyId", type, name, oib, "createdAt", "updatedAt")
    VALUES
      ('cust_a', 'co_dup', 'CRAFT', 'Obrt A', '12345678903', NOW(), NOW()),
      ('cust_b', 'co_dup', 'CRAFT', 'Obrt B', '12345678903', NOW(), NOW())
  `);
  assert.equal(psql(db, `SELECT COUNT(*) FROM "Customer" WHERE "companyId" = 'co_dup' AND oib = '12345678903'`), "2");
});
