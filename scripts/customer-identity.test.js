// node --test scripts/customer-identity.test.js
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

const {
  interpretRegistryLookup,
  lookupCustomer,
  mergeRegistryLookupIntoDraft,
} = require("@/lib/registryLookupClient");
const { normalizeCustomerIdentity, presentOib } = require("@/lib/customerIdentity");
const { findCustomerByPresentOib, identityFromForm } = require("@/lib/customerWrite");
const { canSearchRegistry, exactCustomerName, searchCustomers, searchRegistry } = require("@/lib/customerSearch");

const oib = "00000000001";

test("local matches include people without OIB; a similar name does not exclude a different company", async (t) => {
  const people = [
    { id: "one", name: "Ana Anić", oib: null },
    { id: "two", name: "Ana Anić", oib: null },
  ];
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, "/api/customers/search?q=Ana%20Ani%C4%87");
    return Response.json({ items: people });
  });
  const result = await searchCustomers("Ana Anić", new AbortController().signal);
  assert.deepEqual(result, people);
  assert.equal(result.every((item) => exactCustomerName(item, "ana anić")), true);
  assert.equal(canSearchRegistry("Ana Anić", result), false);
  const local = [{ name: "Primjer Zagreb d.o.o.", shortName: "Primjer ZG", contactPerson: "Ivan Horvat" }];
  assert.equal(canSearchRegistry("Primjer", local), true);
  assert.equal(canSearchRegistry("PRIMJER zg", local), false);
  assert.equal(canSearchRegistry("Ivan Horvat", local), true);
  for (const term of ["AB", "x".repeat(101), "test@example.test", "+385 91 111 2222", "tel. 01 234 5678"]) {
    assert.equal(canSearchRegistry(term, []), false);
  }
});

test("local search ranks exact matches before partial ones and scopes both to active tenant customers", async (t) => {
  const auth = require("@/lib/auth");
  const db = require("@/lib/prisma");
  const original = db.prisma;
  t.after(() => { db.prisma = original; });
  const { GET } = require("@/app/api/customers/search/route");
  t.mock.method(auth, "getSession", async () => ({ companyId: "tenant" }));
  const queries = [];
  db.prisma = { customer: { findMany: async (query) => {
    queries.push(query);
    return [{ id: String(queries.length) }];
  } } };
  const response = await GET(new Request("http://localhost/api/customers/search?q=Ime"));
  assert.deepEqual(await response.json(), { items: [{ id: "1" }, { id: "2" }] });
  for (const { where } of queries) {
    assert.equal(where.companyId, "tenant");
    assert.equal(where.deletedAt, null);
  }
  assert.equal(queries[0].where.OR[0].name.equals, "Ime");
  assert.equal(queries[0].where.OR[1].shortName.equals, "Ime");
  assert.deepEqual(queries[1].where.id.notIn, ["1"]);
  assert.equal(queries[1].take, 19);
});

test("Sudreg name candidates never imply a selected OIB or a confirmed missing subject", async (t) => {
  const items = [{ oib, name: "Ime A" }, { oib: "18928523252", name: "Ime B" }];
  const replies = [
    Response.json({ items }), Response.json({ items: [] }),
    Response.json({ code: "SEARCH_TOO_BROAD" }, { status: 400 }),
    Response.json({}, { status: 429 }),
    Response.json({ items: [{ oib: "00000000002", name: "Bad" }] }),
    Response.json({ code: "SUBJECT_NOT_FOUND" }, { status: 404 }),
    Response.json({ items }),
  ];
  const controller = new AbortController();
  t.mock.method(globalThis, "fetch", async (url, { signal }) => {
    assert.equal(url, "/api/customers/registry-search?name=Ime%20%26%20Co");
    assert.equal(signal, controller.signal);
    if (replies.length === 1) controller.abort();
    return replies.shift();
  });
  const lookup = () => searchRegistry("Ime & Co", controller.signal);
  assert.deepEqual(await lookup(), items);
  assert.deepEqual(await lookup(), []);
  await assert.rejects(lookup(), /precizniji/);
  await assert.rejects(lookup(), /ograničenje/);
  await assert.rejects(lookup(), /Neispravan/);
  await assert.rejects(lookup(), /nije uspjela/);
  await assert.rejects(lookup(), { name: "AbortError" });
});

test("an exact active match in this company skips Sudreg and returns the selected customer", async (t) => {
  const customer = { id: "customer", name: "Primjer", oib };
  const db = { customer: { findMany: ({ where }) => {
    assert.equal(where.companyId, "company");
    assert.equal(where.deletedAt, null);
    assert.equal(where.oib, oib);
    return [customer];
  } } };
  const existingCustomer = await findCustomerByPresentOib(db, "company", oib);
  const request = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, `/api/customers/oib-availability?oib=${oib}`);
    return Response.json({ available: false, existingCustomer });
  });
  const result = await lookupCustomer(oib, "create", new AbortController().signal);
  assert.equal(result.kind, "existing");
  assert.equal(result.customer.id, customer.id);
  assert.equal(result.customer.name, customer.name);
  assert.equal(result.customer.oib, customer.oib);
  assert.equal(request.mock.callCount(), 1);
});

test("physical person OIB stays local and never calls Sudreg", async (t) => {
  const request = t.mock.method(globalThis, "fetch", async (url) => {
    assert.match(String(url), /oib-availability/);
    return Response.json({ available: true, existingCustomer: null, existingCustomers: [], buildingGroups: [] });
  });
  const result = await lookupCustomer(oib, "edit", new AbortController().signal, { person: true });
  assert.equal(result.kind, "not_found");
  assert.equal(request.mock.callCount(), 1);
});

test("invalid, failed, malformed and cancelled availability checks never reach Sudreg", async (t) => {
  const controller = new AbortController();
  const replies = [
    Response.json({ code: "SUBJECT_NOT_FOUND" }, { status: 404 }),
    Response.json({}),
    Response.json({ available: false, existingCustomer: { id: "other", oib: "123" } }),
  ];
  const request = t.mock.method(globalThis, "fetch", async (url) => {
    assert.match(url, /oib-availability/);
    if (replies.length) return replies.shift();
    controller.abort();
    return Response.json({ available: true });
  });
  for (const input of ["", "123", "00000000002"]) {
    assert.equal((await lookupCustomer(input, "create", controller.signal)).kind, "error");
  }
  assert.equal(request.mock.callCount(), 0);
  while (replies.length) {
    const result = await lookupCustomer(oib, "create", controller.signal);
    assert.equal(result.kind, "error");
    assert.equal(result.retryable, true);
  }
  await assert.rejects(lookupCustomer(oib, "create", controller.signal), { name: "AbortError" });
  assert.equal(request.mock.callCount(), 4);
});

test("only the registry can ask for the customer type, after a successful internal check", async (t) => {
  const urls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    urls.push(url);
    return urls.length === 1
      ? Response.json({ available: true, existingCustomer: null })
      : Response.json({ code: "SUBJECT_NOT_FOUND" }, { status: 404 });
  });
  const result = await lookupCustomer(oib, "create", new AbortController().signal);
  assert.equal(result.kind, "not_found");
  assert.deepEqual(urls, [`/api/customers/oib-availability?oib=${oib}`, `/api/customers/registry-lookup?oib=${oib}`]);
});

test("inline creation requires explicit type; a person keeps the OIB and needs only first/last name", () => {
  const form = new FormData();
  form.set("newCustomerOib", oib);
  assert.throws(() => identityFromForm(form, "newCustomer"), /kategoriju kupca/);
  form.set("newCustomerType", "PERSON");
  form.set("newCustomerFirstName", "Ana");
  const read = () => normalizeCustomerIdentity(identityFromForm(form, "newCustomer"));
  assert.throws(read, /ime i prezime/);
  form.set("newCustomerLastName", "Anić");
  assert.equal(read().name, "Ana Anić");
  assert.equal(read().oib, oib);
  assert.equal(read().address, null);
});

test("a craft needs a full business address, name and valid OIB but no contact details", () => {
  const craft = { type: "CRAFT", name: "Primjer", oib, street: "Ulica 1", postalCode: "10000", city: "Zagreb" };
  for (const key of ["name", "oib", "street", "postalCode", "city"]) {
    assert.throws(() => normalizeCustomerIdentity({ ...craft, [key]: " " }));
  }
  assert.throws(() => normalizeCustomerIdentity({ ...craft, oib: "00000000002" }));
  assert.equal(normalizeCustomerIdentity(craft).address, "Ulica 1, 10000 Zagreb");
});

test("incomplete create needs category and name, and rejects an invalid OIB", () => {
  const incomplete = normalizeCustomerIdentity({
    category: "COMPANY",
    name: "Nepotpuna tvrtka",
    allowIncomplete: true,
  });
  assert.equal(incomplete.incomplete, true);
  assert.equal(incomplete.oib, null);
  assert.throws(() => normalizeCustomerIdentity({
    category: "COMPANY",
    name: "Nepotpuna tvrtka",
    oib: "00000000002",
    allowIncomplete: true,
  }), /OIB/);
});

test("only 404 + SUBJECT_NOT_FOUND opens a definitive not-found result", () => {
  const notFound = interpretRegistryLookup(404, {
    code: "SUBJECT_NOT_FOUND",
    error: "Subjekt nije pronađen u Sudskom registru.",
  });
  assert.equal(notFound.kind, "not_found");

  const bare404 = interpretRegistryLookup(404, { error: "Subjekt nije pronađen u Sudskom registru." });
  assert.equal(bare404.kind, "error");

  const bare401 = interpretRegistryLookup(401, { error: "Niste prijavljeni." });
  assert.equal(bare401.kind, "error");
  assert.equal(bare401.retryable, true);

  const coded401 = interpretRegistryLookup(401, { code: "UNAUTHENTICATED", error: "Niste prijavljeni." });
  assert.equal(coded401.kind, "error");
});

test("registry merge keeps a manually entered postal code when the response omits it", () => {
  const merged = mergeRegistryLookupIntoDraft(
    {
      name: "",
      shortName: "",
      street: "",
      postalCode: "48000",
      city: "",
      email: "",
    },
    {
      oib: "12345678903",
      name: "PODRAVKA d.d.",
      shortName: "PODRAVKA",
      street: "Ante Starčevića 32",
      postalCode: null,
      city: "Koprivnica",
      address: "Ante Starčevića 32, Koprivnica",
      email: null,
    },
  );
  assert.equal(merged.postalCode, "48000");
  assert.equal(merged.city, "Koprivnica");
  assert.equal(merged.name, "PODRAVKA d.d.");
});

test("two physical persons can be stored without OIB and empty OIB is never a match key", () => {
  const ana = normalizeCustomerIdentity({ type: "PERSON", firstName: "Ana", lastName: "Anić" });
  const marko = normalizeCustomerIdentity({ type: "PERSON", firstName: "Marko", lastName: "Marić" });
  assert.equal(ana.oib, null);
  assert.equal(marko.oib, null);
  assert.equal(ana.address, null);
  assert.equal(presentOib(""), null);
  assert.equal(presentOib(null), null);
  assert.equal(presentOib("   "), null);
});
