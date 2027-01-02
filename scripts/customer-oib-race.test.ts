/**
 * Istodobni upisi istog OIB-a na izoliranoj bazi.
 * Jedinstvenost ostaje dok prijelaz nije gotov; advisory lock sprječava tiho spajanje.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { PrismaClient } from "@prisma/client";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("vatrolog_kupci_test")) {
  throw new Error("Race test smije ići samo na vatrolog_kupci_test.");
}

const prisma = new PrismaClient();

async function lockCompanyOib(tx: PrismaClient | Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0], companyId: string, oib: string) {
  const key = `${companyId}:${oib}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

test("concurrent inserts of the same OIB do not silently merge", async () => {
  const company = await prisma.company.findFirst({ where: { id: "company_default" } });
  assert.ok(company);
  const oib = "12345678903";
  await prisma.customer.deleteMany({ where: { companyId: company.id, oib, name: { startsWith: "Race " } } });

  const attempt = (name: string) =>
    prisma.$transaction(async (tx) => {
      await lockCompanyOib(tx, company.id, oib);
      const matches = await tx.customer.findMany({
        where: { companyId: company.id, oib, deletedAt: null },
        select: { id: true },
      });
      if (matches.length > 0) {
        return { created: false, matches: matches.map((row) => row.id) };
      }
      const created = await tx.customer.create({
        data: {
          companyId: company.id,
          type: "LEGAL",
          categoryReviewRequired: true,
          name,
          oib,
          street: "Race 1",
          postalCode: "10000",
          city: "Zagreb",
          address: "Race 1, 10000 Zagreb",
        },
        select: { id: true },
      });
      return { created: true, id: created.id, matches: [] as string[] };
    });

  const [first, second] = await Promise.all([attempt("Race A"), attempt("Race B")]);
  const createdCount = [first, second].filter((row) => row.created).length;
  assert.equal(createdCount, 1);
  const stored = await prisma.customer.findMany({
    where: { companyId: company.id, oib, deletedAt: null, name: { startsWith: "Race " } },
  });
  assert.equal(stored.length, 1);
  const loser = first.created ? second : first;
  assert.equal(loser.created, false);
  assert.equal(loser.matches.length, 1);
});

test("empty OIB is never a match key under concurrency", async () => {
  const company = await prisma.company.findFirst({ where: { id: "company_default" } });
  assert.ok(company);
  await prisma.customer.deleteMany({ where: { companyId: company.id, name: { startsWith: "Race Person " } } });
  const createPerson = (name: string) =>
    prisma.customer.create({
      data: { companyId: company.id, type: "PERSON", category: "PERSON", name, oib: null },
    });
  const [a, b] = await Promise.all([createPerson("Race Person A"), createPerson("Race Person B")]);
  assert.notEqual(a.id, b.id);
});
