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
  mergeRegistryLookupIntoDraft,
} = require("@/lib/registryLookupClient");
const { normalizeCustomerIdentity, presentOib } = require("@/lib/customerIdentity");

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
