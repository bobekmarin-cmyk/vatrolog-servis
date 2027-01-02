import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EmailListError,
  firstValidEmail,
  formatEmailList,
  mailRecipientList,
  normalizeEmailList,
  parseEmailList,
  portalInviteEmail,
} from "@/lib/emailAddresses";
import { normalizeCustomerIdentity } from "@/lib/customerIdentity";

test("parse and normalize split comma or semicolon, trim, drop empties, and dedupe", () => {
  assert.deepEqual(
    parseEmailList(" Ana@Tvrtka.hr, ured@tvrtka.hr; ANA@tvrtka.hr , , racuni@tvrtka.hr "),
    ["Ana@Tvrtka.hr", "ured@tvrtka.hr", "racuni@tvrtka.hr"],
  );
  assert.equal(
    normalizeEmailList(" Ana@Tvrtka.hr, ured@tvrtka.hr; ANA@tvrtka.hr "),
    "Ana@Tvrtka.hr, ured@tvrtka.hr",
  );
  assert.equal(normalizeEmailList("  "), null);
  assert.equal(normalizeEmailList(null), null);
});

test("invalid addresses are rejected and not stored", () => {
  assert.throws(() => parseEmailList("ana@tvrtka.hr, nije-email"), EmailListError);
  assert.throws(() => normalizeEmailList("ured@tvrtka.hr, foo@"), /Neispravna email adresa/);
  assert.throws(
    () => normalizeCustomerIdentity({
      type: "PERSON",
      firstName: "Ana",
      lastName: "Anić",
      email: "ana@tvrtka.hr, krivo",
    }),
    /Neispravna email adresa/,
  );
  const stored = normalizeCustomerIdentity({
    type: "PERSON",
    firstName: "Ana",
    lastName: "Anić",
    email: "ana@tvrtka.hr, ured@tvrtka.hr",
  });
  assert.equal(stored.email, "ana@tvrtka.hr, ured@tvrtka.hr");
});

test("mail recipient expansion sends to every customer and department address", () => {
  assert.deepEqual(
    mailRecipientList("ana@tvrtka.hr, ured@tvrtka.hr", "vozni@tvrtka.hr; ured@tvrtka.hr"),
    ["ana@tvrtka.hr", "ured@tvrtka.hr", "vozni@tvrtka.hr"],
  );
  assert.equal(
    formatEmailList(mailRecipientList("ana@tvrtka.hr, ured@tvrtka.hr")),
    "ana@tvrtka.hr, ured@tvrtka.hr",
  );
});

test("integrations and portal invite use one address, never a comma-separated list", () => {
  assert.equal(firstValidEmail("ana@tvrtka.hr, ured@tvrtka.hr"), "ana@tvrtka.hr");
  assert.equal(firstValidEmail("nije-email, ured@tvrtka.hr"), "ured@tvrtka.hr");
  assert.throws(() => portalInviteEmail("", "ana@tvrtka.hr, ured@tvrtka.hr"), EmailListError);
  assert.equal(portalInviteEmail("vlasnik@tvrtka.hr", "ana@tvrtka.hr, ured@tvrtka.hr"), "vlasnik@tvrtka.hr");
  assert.throws(() => portalInviteEmail("ana@tvrtka.hr, ured@tvrtka.hr", null), EmailListError);
});
