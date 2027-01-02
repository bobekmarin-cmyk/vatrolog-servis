// node --test scripts/customer-picker-search.test.js
const assert = require("node:assert/strict");
const path = require("node:path");
const { registerHooks } = require("node:module");
const { test } = require("node:test");

require("ts-node").register({ project: "tsconfig.seed.json", transpileOnly: true });
registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith("@/") ? path.resolve("src", name.slice(2)) : name, context);
  },
});

const { searchPicker } = require("@/lib/customerSearch");
const { canSearchRegistry } = require("@/lib/customerSearch");
const { diffRefreshFields, applyRefreshProposal, knownRefreshSource } = require("@/lib/customerRegistryRefresh");
const { NO_REGISTRY_RESULT_MESSAGE, CUSTOMER_NOT_FOUND_MESSAGE, clearManagerHit } = require("@/lib/customerPickerContract");

test("picker client reads items and building groups, not the wide list search", async (t) => {
  const payload = {
    items: [{ id: "m1", name: "Upravitelj", kind: "manager" }],
    buildingGroups: [{ managerId: "m1", managerName: "Upravitelj", managerOib: "10000000000", total: 50, page: 1, pageSize: 20, buildings: [] }],
  };
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, "/api/customers/picker-search?oib=10000000000&buildingPage=1&buildingPageSize=20");
    return Response.json(payload);
  });
  const result = await searchPicker({ oib: "10000000000", buildingPage: 1, buildingPageSize: 20 }, new AbortController().signal);
  assert.equal(result.buildingGroups[0].total, 50);
  assert.equal(result.items[0].kind, "manager");
});

test("other registers client reads the public JSON contract", async (t) => {
  const { searchOtherRegisters } = require("@/lib/customerSearch");
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, "/api/customers/public-registers?q=Udruga");
    return Response.json({
      results: [{ source: "CTS", key: "1", name: "Udruga", shortName: null, oib: null, address: null, postalCode: null, city: "Zagreb", legalForm: "Udruga" }],
      sources: [
        { source: "CTS", status: "ready", publishedAt: null, importedAt: null, url: "https://data.gov.hr/ckan/hr/dataset/registar-udruga" },
        { source: "RNO", status: "disabled", publishedAt: null, importedAt: null, url: "https://mfin.gov.hr/" },
        { source: "TJV", status: "unavailable", publishedAt: null, importedAt: null, url: "https://tjv.pristupinfo.hr/" },
        { source: "RKP", status: "ready", publishedAt: null, importedAt: null, url: "https://data.gov.hr/" },
      ],
    });
  });
  const result = await searchOtherRegisters("Udruga", new AbortController().signal);
  assert.equal(result.results[0].source, "CTS");
  assert.equal(result.sources.find((item) => item.source === "RNO").status, "disabled");
  assert.equal(result.sources.find((item) => item.source === "TJV").url, "https://tjv.pristupinfo.hr/");
});

test("429 from Sudreg is not treated as an empty picker result", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({}, { status: 429 }));
  const { searchRegistry } = require("@/lib/customerSearch");
  await assert.rejects(searchRegistry("Primjer", new AbortController().signal), /ograničenje/);
});

test("registry name rules stay 3-100 with a letter and no exact local name", () => {
  assert.equal(canSearchRegistry("AB", []), false);
  assert.equal(canSearchRegistry("Primjer", []), true);
  assert.equal(canSearchRegistry("Primjer", [{ name: "Primjer" }]), false);
  assert.match(NO_REGISTRY_RESULT_MESSAGE, /obrt/);
  assert.equal(CUSTOMER_NOT_FOUND_MESSAGE, "Kupac nije pronađen");
});

test("refresh diff ignores empty source values and keeps current fields", () => {
  const diffs = diffRefreshFields(
    { name: "Staro", shortName: "S", street: "Ulica 1", postalCode: "10000", city: "Zagreb" },
    { name: "Novo", shortName: "", street: null, postalCode: "10000", city: "Zagreb" },
  );
  assert.deepEqual(diffs.map((item) => item.field), ["name"]);
  const applied = applyRefreshProposal(
    { name: "Staro", shortName: "S", street: "Ulica 1", postalCode: "10000", city: "Zagreb" },
    { name: "Novo" },
  );
  assert.equal(applied.name, "Novo");
  assert.equal(applied.street, "Ulica 1");
  assert.equal(applied.postalCode, "10000");
  assert.equal(knownRefreshSource("UNKNOWN"), false);
  assert.equal(knownRefreshSource("COURT"), true);
  assert.equal(knownRefreshSource("CTS"), true);
});

test("picker-search route scopes name and OIB to the active company and paginates buildings", async (t) => {
  const auth = require("@/lib/auth");
  const db = require("@/lib/prisma");
  const original = db.prisma;
  t.after(() => { db.prisma = original; });
  t.mock.method(auth, "getSession", async () => ({ companyId: "tenant" }));

  const manager = {
    id: "mgr",
    name: "Upravitelj Fixture",
    shortName: null,
    oib: "10000000000",
    city: "Zagreb",
    address: "Savska 1",
    category: "MANAGER",
    categoryReviewRequired: false,
    managerProfile: { id: "profile" },
  };
  db.prisma = {
    customer: {
      findMany: async ({ where }) => {
        assert.equal(where.companyId, "tenant");
        assert.equal(where.deletedAt, null);
        return [manager];
      },
      findFirst: async ({ where }) => {
        assert.equal(where.companyId, "tenant");
        return { id: "mgr", name: manager.name, oib: manager.oib };
      },
    },
    building: {
      findMany: async ({ where, skip, take }) => {
        assert.equal(where.companyId, "tenant");
        if (where.oib) return [];
        if (where.name) return [];
        if (skip === 20) {
          assert.equal(take, 20);
          return [{ id: "b21", name: "Zgrada 21", address: "Ilica 21", city: "Zagreb", oib: null }];
        }
        return [{ id: "b01", name: "Zgrada 1", address: "Ilica 1", city: "Zagreb", oib: "10000000018" }];
      },
      count: async ({ where }) => {
        assert.equal(where.companyId, "tenant");
        return 50;
      },
    },
  };

  const { GET } = require("@/app/api/customers/picker-search/route");
  const byOib = await GET(new Request("http://localhost/api/customers/picker-search?oib=10000000000"));
  const oibBody = await byOib.json();
  assert.equal(oibBody.items[0].kind, "manager");
  assert.equal(oibBody.buildingGroups[0].total, 50);
  assert.equal(oibBody.buildingGroups[0].managerOib, "10000000000");

  const page2 = await GET(new Request("http://localhost/api/customers/picker-search?oib=10000000000&buildingPage=2&buildingPageSize=20"));
  const pageBody = await page2.json();
  assert.equal(pageBody.buildingGroups[0].page, 2);
  assert.equal(pageBody.buildingGroups[0].buildings[0].id, "b21");
  assert.equal(pageBody.buildingGroups[0].buildings[0].oib, null);

  const invalid = await GET(new Request("http://localhost/api/customers/picker-search?oib=10000000001"));
  assert.deepEqual(await invalid.json(), { items: [], buildingGroups: [] });
});

test("picker name search includes person contacts and stays tenant scoped", async (t) => {
  const auth = require("@/lib/auth");
  const db = require("@/lib/prisma");
  const original = db.prisma;
  t.after(() => { db.prisma = original; });
  t.mock.method(auth, "getSession", async () => ({ companyId: "tenant" }));
  const queries = [];
  db.prisma = {
    customer: {
      findMany: async (query) => {
        queries.push(query);
        assert.equal(query.where.companyId, "tenant");
        return [];
      },
    },
    building: {
      findMany: async () => [],
      count: async () => 0,
    },
  };
  const { GET } = require("@/app/api/customers/picker-search/route");
  await GET(new Request("http://localhost/api/customers/picker-search?q=Kontakt"));
  const related = queries.flatMap((query) => (query.where.OR ?? []).map((clause) => Object.keys(clause)[0]));
  assert.ok(related.includes("contactPerson"));
  assert.ok(related.includes("name"));
});

test("clear manager hit needs exact OIB or exact name and a single manager", () => {
  const manager = {
    id: "mgr", name: "Upravitelj Fixture d.o.o.", shortName: null, oib: "10000000000",
    city: "Zagreb", address: "Savska 1", category: "MANAGER", categoryReviewRequired: false, kind: "manager",
  };
  assert.equal(clearManagerHit({ items: [manager], buildingGroups: [] }, { oib: "10000000000" })?.id, "mgr");
  assert.equal(clearManagerHit({ items: [manager], buildingGroups: [] }, { name: "Upravitelj Fixture d.o.o." })?.id, "mgr");
  assert.equal(clearManagerHit({ items: [manager], buildingGroups: [] }, { name: "Upravitelj" }), null);
  assert.equal(clearManagerHit({
    items: [manager, { ...manager, id: "other", name: "Drugi" }],
    buildingGroups: [],
  }, { name: "Upravitelj Fixture d.o.o." }), null);
});

test("wide customer search still matches contact and email", async (t) => {
  const auth = require("@/lib/auth");
  const db = require("@/lib/prisma");
  const original = db.prisma;
  t.after(() => { db.prisma = original; });
  const { GET } = require("@/app/api/customers/search/route");
  t.mock.method(auth, "getSession", async () => ({ companyId: "tenant" }));
  const queries = [];
  db.prisma = { customer: { findMany: async (query) => {
    queries.push(query);
    return [];
  } } };
  await GET(new Request("http://localhost/api/customers/search?q=Ime"));
  const related = queries[1].where.OR.map((clause) => Object.keys(clause)[0]);
  assert.ok(related.includes("contactPerson"));
  assert.ok(related.includes("email"));
  assert.ok(related.includes("oib"));
});
