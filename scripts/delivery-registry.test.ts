import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  deliverySendStatuses, noteActions, registryFilters, registryMidnight, registryRedirect,
} from "../src/app/(company)/otpremnice/registry";
import { deliveryPdfUrl } from "../src/components/issueWorkshopDelivery";
import { formatDateDdMmYyyy } from "../src/lib/dateFormat";

function source(path: string) {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

test("legacy registry preserves repeated, empty and encoded query values", () => {
  assert.equal(registryRedirect({}), "/otpremnice");
  const url = new URL(registryRedirect({ q: "Šime & Ana", page: "2", tag: ["a", "b"], empty: "" }), "http://localhost");
  assert.equal(url.pathname, "/otpremnice");
  assert.equal(url.searchParams.get("q"), "Šime & Ana");
  assert.equal(url.searchParams.get("page"), "2");
  assert.deepEqual(url.searchParams.getAll("tag"), ["a", "b"]);
  assert.equal(url.searchParams.get("empty"), "");
});

test("registry defaults to all dates, editions and signature states", () => {
  const empty = { page: 1, filters: { q: "", from: "", to: "", signed: "", status: "" } };
  assert.deepEqual(registryFilters({}), empty);
  assert.deepEqual(registryFilters({ from: "2027-02-29", page: "-4", signed: "bad", status: "unknown" }), empty);
  const filters = { from: "2024-02-29", to: "2027-01-01", q: "A&B", status: "replaced", signed: "no" };
  assert.deepEqual(registryFilters({ ...filters, q: [" A&B ", "extra"], page: "3" }), { page: 3, filters });
});

test("Zagreb filters and signature dates use local calendar days, including both DST changes", () => {
  for (const [date, hours] of [["2027-03-28", 23], ["2027-10-31", 25]] as const) {
    const start = registryMidnight(date);
    const end = registryMidnight(date, true);
    assert.equal(end.getTime() - start.getTime(), hours * 3_600_000);
    assert.equal(formatDateDdMmYyyy(start), formatDateDdMmYyyy(new Date(end.getTime() - 1)));
    assert.notEqual(formatDateDdMmYyyy(start), formatDateDdMmYyyy(end));
  }
  assert.equal(formatDateDdMmYyyy(new Date("2026-12-31T23:00:00Z")), "01.01.2027.");
});

test("only active locked unsigned editions can be signed; old editions retain their own PDF", () => {
  const note = {
    locked: true, ready: true, signedAt: null, supersededAt: null,
    sameRecipient: true, hasSnapshot: true, registerReady: true,
  };
  assert.deepEqual(noteActions(note), { archive: true, mail: true, sign: true });
  for (const change of [{ ready: false }, { locked: false }]) {
    assert.deepEqual(noteActions({ ...note, ...change }), { archive: false, mail: false, sign: false });
  }
  for (const change of [{ supersededAt: new Date() }, { sameRecipient: false }]) {
    assert.deepEqual(noteActions({ ...note, ...change }), { archive: true, mail: false, sign: false });
  }
  for (const change of [{ signedAt: new Date() }, { hasSnapshot: false }, { registerReady: false }]) {
    assert.deepEqual(noteActions({ ...note, ...change }), { archive: true, mail: true, sign: false });
  }
  assert.equal(deliveryPdfUrl("order", "old/1"), "/work-orders/order/delivery-note/pdf?note=old%2F1");
});

test("workshop with WORK_ORDERS can open the registry; replacement stays admin-only", () => {
  const layout = source("../src/app/(company)/layout.tsx");
  const otpremniceNav = layout.match(/href: "\/otpremnice"[\s\S]*?featureKey: "WORK_ORDERS",[\s\S]*?\},/);
  assert.ok(otpremniceNav, "Otpremnice nav item is missing");
  assert.equal(otpremniceNav[0].includes("adminOnly"), false);
  assert.match(layout, /href: "\/reports\/operations"[\s\S]*?adminOnly: true/);

  const page = source("../src/app/(company)/otpremnice/page.tsx");
  assert.equal(page.includes('session.role !== "ADMIN"'), false);
  assert.match(page, /FEATURE_KEYS\.WORK_ORDERS/);
  assert.match(page, /loadRegistry\(session\.companyId, query\)/);

  const legacy = source("../src/app/(company)/work-orders/delivery-notes/page.tsx");
  assert.match(legacy, /registryRedirect/);

  const issue = source("../src/app/api/work-orders/[id]/delivery-notes/issueHandler.ts");
  assert.match(issue, /issueKind === "reissue" && !hasRole\(session, "ADMIN"\)/);
  const status = source("../src/app/api/work-orders/[id]/delivery-notes/status/route.ts");
  assert.match(status, /hasRole\(session, "ADMIN"\)/);
});

test("mail is per edition; latest attempt wins, partial failure wins a tie", () => {
  const at = new Date();
  const before = new Date(at.getTime() - 1);
  const statuses = deliverySendStatuses([
    { documentId: "older", status: "FAILED", at: before },
    { documentId: "older", status: "SENT", at },
    { documentId: "current", status: "FAILED", at },
    { documentId: "current", status: "SENT", at },
    { documentId: "pending", status: "SENDING", at },
    { documentId: "pending", status: "FAILED", at: before },
    { documentId: null, status: "SENT", at },
  ]);
  assert.equal(statuses.size, 3);
  assert.equal(statuses.get("older")?.status, "SENT");
  assert.equal(statuses.get("current")?.status, "FAILED");
  assert.equal(statuses.get("pending")?.status, "PENDING");
});
