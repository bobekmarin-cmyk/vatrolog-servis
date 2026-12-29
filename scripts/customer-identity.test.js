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

const oib = "00000000001";

test("an exact active match in this company skips Sudreg and returns the selected customer", async (t) => {
  const customer = { id: "customer", name: "Primjer", oib };
  const db = { customer: { findFirst: ({ where }) => {
    assert.deepEqual(where, { companyId: "company", deletedAt: null, oib });
    return customer;
  } } };
  const existingCustomer = await findCustomerByPresentOib(db, "company", oib);
  const request = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, `/api/customers/oib-availability?oib=${oib}`);
    return Response.json({ available: false, existingCustomer });
  });
  const result = await lookupCustomer(oib, "create", new AbortController().signal);
  assert.deepEqual(result, { kind: "existing", customer });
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
  assert.throws(() => identityFromForm(form, "newCustomer"), /vrstu kupca/);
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
