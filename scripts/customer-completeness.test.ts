import assert from "node:assert/strict";
import { test } from "node:test";
import { assessCustomerCompleteness, invoiceIssueBlockedReason } from "../src/lib/customerCompleteness";
import { customerTypeFromCategory, suggestCategoryFromLegalForm } from "../src/lib/customerCategory";
import { unavailablePublicRegisterResponse } from "../src/lib/publicRegisterContract";

test("company needs name, valid OIB and full address", () => {
  const incomplete = assessCustomerCompleteness({
    customer: { category: "COMPANY", name: "Primjer", oib: null, street: "Ulica 1", postalCode: "10000", city: "Zagreb" },
  });
  assert.equal(incomplete.complete, false);
  assert.ok(incomplete.missing.includes("OIB"));
  assert.equal(incomplete.incompleteAllowed, true);
});

test("person needs first and last name only", () => {
  const result = assessCustomerCompleteness({
    customer: { category: "PERSON", name: "Ana Anić" },
  });
  assert.equal(result.complete, true);
});

test("building lock needs manager and invoice choice; building OIB stays optional", () => {
  const result = assessCustomerCompleteness({
    customer: { category: "MANAGER", name: "Upravitelj d.o.o.", oib: "12345678903", street: "A 1", postalCode: "10000", city: "Zagreb" },
    building: { name: "Zgrada Ilica", street: "Ilica 1", postalCode: "10000", city: "Zagreb", oib: null },
    manager: { name: "Upravitelj d.o.o.", oib: "12345678903", street: "A 1", postalCode: "10000", city: "Zagreb" },
    invoiceTo: "BUILDING",
    forLock: true,
  });
  assert.equal(result.complete, true);
  assert.equal(
    invoiceIssueBlockedReason({ invoiceTo: "BUILDING", buildingOib: null, managerOib: "12345678903" }),
    "Zgrada nema OIB. Izrada računa na zgradu ostaje blokirana dok pružatelj nije potvrđen.",
  );
});

test("institution legal form is not auto-classified as company", () => {
  assert.equal(suggestCategoryFromLegalForm("ustanova"), "PUBLIC");
  assert.equal(customerTypeFromCategory("ASSOCIATION"), "LEGAL");
});

test("unconfigured public registers are unavailable, RNO stays disabled", () => {
  const payload = unavailablePublicRegisterResponse();
  assert.equal(payload.results.length, 0);
  assert.equal(payload.sources.find((item) => item.source === "RNO")?.status, "disabled");
  assert.equal(payload.sources.find((item) => item.source === "CTS")?.status, "unavailable");
});
