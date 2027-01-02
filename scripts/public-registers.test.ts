// PUBLIC_REGISTERS_DATABASE_URL=postgresql://... npm run test:public-registers
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { unavailablePublicRegisterResponse } from "@/lib/publicRegisterContract";
import { getPublicRegisterRecord, searchPublicRegisters } from "@/lib/publicRegisters";
import { closePublicRegistersPool, queryPublicRegisters } from "@/lib/publicRegisters/db";
import { migratePublicRegisters } from "@/lib/publicRegisters/migrate";
import { parseCtsCsv } from "@/lib/publicRegisters/parseCts";
import { parseRkpWorkbooks } from "@/lib/publicRegisters/parseRkp";
import { parseRnoZip } from "@/lib/publicRegisters/parseRno";
import { parseTjvCsv } from "@/lib/publicRegisters/parseTjv";
import { syncPublicRegisterSource, syncPublicRegisters } from "@/lib/publicRegisters/sync";

const fixtures = path.resolve("scripts/fixtures/public-registers");

function fixture(name: string): string {
  return path.join(fixtures, name);
}

function isolatedUrl(): URL {
  const raw = process.env.PUBLIC_REGISTERS_DATABASE_URL ?? "";
  const url = new URL(raw);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.port, "55432");
  assert.equal(url.pathname, "/vatrolog_public_registers_test");
  assert.notEqual(url.pathname, "/vatrolog_db");
  return url;
}

before(async () => {
  isolatedUrl();
  delete process.env.PUBLIC_REGISTERS_ENABLE_RNO;
  await migratePublicRegisters();
  await queryPublicRegisters("TRUNCATE register_record, register_import_attempt, register_version, register_schema_migration RESTART IDENTITY CASCADE");
  await queryPublicRegisters("DELETE FROM register_source");
  await queryPublicRegisters("DROP TABLE IF EXISTS register_schema_migration");
  await migratePublicRegisters();
});

after(async () => {
  await closePublicRegistersPool();
});

test("contract fallback keeps RNO disabled", () => {
  const payload = unavailablePublicRegisterResponse();
  assert.equal(payload.results.length, 0);
  assert.equal(payload.sources.find((item) => item.source === "RNO")?.status, "disabled");
  assert.equal(payload.sources.find((item) => item.source === "CTS")?.status, "unavailable");
});

test("CTS parser keeps active associations and drops personal or deleted rows", () => {
  const dump = parseCtsCsv(readFileSync(fixture("cts.csv")));
  assert.equal(dump.records.length, 3);
  assert.equal(dump.records[0]?.key, "1001");
  assert.equal(dump.records[0]?.name, "Udruga, Primjer");
  assert.equal(dump.records[2]?.name, "Udruga s novim retkom");
  assert.equal(dump.records[2]?.key, "1004");
  assert.equal(dump.records[0]?.oib, "12345678903");
  assert.equal(dump.records[0]?.postalCode, null);
  assert.equal(dump.records[0]?.city, null);
  assert.equal(dump.skippedInactiveRows, 1);
  assert.equal(dump.records.some((row) => "mail" in row), false);
  assert.throws(() => parseCtsCsv(readFileSync(fixture("cts-osobe.csv"))));
  assert.throws(() => parseCtsCsv(readFileSync(fixture("cts-corrupt.csv"))));
});

test("TJV parser drops official columns and keys by fingerprint, not Rb", () => {
  const dump = parseTjvCsv(readFileSync(fixture("tjv.csv")));
  assert.equal(dump.records.length, 2);
  assert.notEqual(dump.records[0]?.key, "1");
  assert.equal(dump.records[0]?.oib, "30000000008");
  assert.equal(dump.records[0]?.city, "Zagreb");
  const serialized = JSON.stringify(dump.records);
  assert.equal(serialized.includes("Ivo Ivic"), false);
  assert.equal(serialized.includes("ivo@example.test"), false);
});

test("RNO parser reads only Organizacija.txt and skips persons and deleted rows", () => {
  const dump = parseRnoZip(readFileSync(fixture("rno.zip")));
  assert.equal(dump.records.length, 1);
  assert.equal(dump.records[0]?.key, "00001");
  assert.equal(dump.records[0]?.name, 'Udruga "Navodnici"');
  assert.equal(dump.skippedInactiveRows, 1);
  assert.equal(dump.skippedPersonalRows, 1);
  const serialized = JSON.stringify(dump.records);
  assert.equal(serialized.includes("Osoba Kontakt"), false);
  assert.equal(serialized.includes("Ime Prezime"), false);
});

test("RKP keeps separate units that share an OIB", () => {
  const dump = parseRkpWorkbooks([
    { part: 1, buffer: readFileSync(fixture("rkp-1.xlsx")) },
    { part: 2, buffer: readFileSync(fixture("rkp-2.xlsx")) },
    { part: 3, buffer: readFileSync(fixture("rkp-3.xlsx")) },
    { part: 4, buffer: readFileSync(fixture("rkp-4.xlsx")) },
  ]);
  const shared = dump.records.filter((row) => row.oib === "18683136487");
  assert.equal(shared.length, 3);
  assert.deepEqual(shared.map((row) => row.key).sort(), ["20157", "20165", "20181"]);
  assert.equal(dump.records.length, 6);
});

test("sync imports fixtures, search works, RNO stays disabled, failed import keeps last good", async () => {
  const first = await syncPublicRegisters({
    fromDir: fixtures,
    minRowsOverride: 1,
    sources: ["CTS", "TJV", "RKP", "RNO"],
  });
  assert.equal(first.find((item) => item.source === "CTS")?.status, "success");
  assert.equal(first.find((item) => item.source === "TJV")?.status, "success");
  assert.equal(first.find((item) => item.source === "RKP")?.status, "success");
  assert.equal(first.find((item) => item.source === "RNO")?.status, "skipped");

  const byName = await searchPublicRegisters({ q: "Udruga" });
  assert.ok(byName.results.some((row) => row.source === "CTS" && row.key === "1001"));
  assert.equal(byName.results.some((row) => row.source === "RNO"), false);
  assert.equal(byName.sources.find((item) => item.source === "RNO")?.status, "disabled");
  assert.equal(byName.sources.find((item) => item.source === "CTS")?.status, "ready");

  const byOib = await searchPublicRegisters({ q: "18683136487" });
  assert.equal(byOib.results.filter((row) => row.source === "RKP").length, 3);

  const record = await getPublicRegisterRecord("CTS", "1001");
  assert.equal(record?.name, "Udruga, Primjer");
  assert.equal(await getPublicRegisterRecord("RNO", "00001"), null);

  const refresh = await searchPublicRegisters({ source: "CTS", key: "1001" });
  assert.equal(refresh.results.length, 1);

  const unchanged = await syncPublicRegisterSource("CTS", { fromDir: fixtures, minRowsOverride: 1 });
  assert.equal(unchanged.status, "unchanged");
  const ctsCount = await queryPublicRegisters<{ count: string }>(
    `SELECT count(*)::text AS count
     FROM register_record r
     JOIN register_source s ON s.published_version_id = r.version_id
     WHERE s.source = 'CTS'`,
  );
  assert.equal(ctsCount[0]?.count, "3");

  const failed = await syncPublicRegisterSource("CTS", {
    files: { CTS: fixture("cts-corrupt.csv") },
    minRowsOverride: 1,
  });
  assert.equal(failed.status, "failed");
  const stillThere = await getPublicRegisterRecord("CTS", "1001");
  assert.equal(stillThere?.name, "Udruga, Primjer");
  const stale = await searchPublicRegisters({ q: "Udruga" });
  assert.equal(stale.sources.find((item) => item.source === "CTS")?.status, "stale");
});

test("missing RKP workbook does not replace the published version", async () => {
  const before = await getPublicRegisterRecord("RKP", "20157");
  assert.ok(before);
  const failed = await syncPublicRegisterSource("RKP", {
    files: {
      RKP: [fixture("rkp-1.xlsx"), fixture("rkp-2.xlsx"), fixture("rkp-3.xlsx"), fixture("missing.xlsx")],
    },
    minRowsOverride: 1,
  });
  assert.equal(failed.status, "failed");
  const after = await getPublicRegisterRecord("RKP", "20157");
  assert.equal(after?.name, before?.name);
});

test("search never downloads register files", async () => {
  const original = globalThis.fetch;
  let called = 0;
  globalThis.fetch = (async () => {
    called += 1;
    throw new Error("download during request");
  }) as typeof fetch;
  try {
    await searchPublicRegisters({ q: "Zagreb" });
    await getPublicRegisterRecord("TJV", "missing");
    assert.equal(called, 0);
  } finally {
    globalThis.fetch = original;
  }
});

test("public registers modules do not import private Prisma", () => {
  const files = [
    "src/lib/publicRegisters.ts",
    "src/lib/publicRegisterContract.ts",
    "src/lib/publicRegisters/sync.ts",
    "src/app/api/customers/public-registers/route.ts",
  ];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    assert.equal(source.includes("@/lib/prisma"), false, file);
    assert.equal(source.includes("prisma/schema.prisma"), false, file);
  }
});
