// npx tsx --test scripts/test-mobile-delivery.ts (no database or mail)
import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma } from "@prisma/client";
import { mobilePassword, mobileSession } from "../src/lib/mobileDeliveryAuth";
import { checkHandoff, recentNoteWhere, summary } from "../src/lib/mobileDeliveryNotes";
import { croatianWorkingDay, recentDelivery } from "../src/lib/mobileDeliveryWindow";
import { nextMorningLogoutAt } from "../src/lib/servicerStatus";

test("Zagreb: exact calendar days plus the previous working day, not the holiday gap", () => {
  const monday = new Date("2026-12-27T23:01:00Z"); // Zagreb Monday after Christmas
  const allowed = (date: string) => recentDelivery(new Date(date), monday);
  assert.equal(allowed("2026-12-27T23:00:00Z"), true);
  assert.equal(allowed("2026-12-26T23:00:00Z"), true);
  assert.equal(allowed("2026-12-25T23:00:00Z"), true);
  assert.equal(allowed("2026-12-25T22:59:59Z"), false);
  assert.equal(allowed("2026-12-23T23:00:00Z"), true);
  assert.equal(allowed("2026-12-23T22:59:59Z"), false);
  assert.equal(allowed("2026-12-27T23:02:00Z"), false);
  const tuesday = new Date("2026-04-07T10:00:00Z");
  assert.equal(recentDelivery(new Date("2026-04-03T10:00:00Z"), tuesday), true); // Easter Monday
  assert.equal(recentDelivery(new Date("2026-04-04T10:00:00Z"), tuesday), false);
  assert.equal(croatianWorkingDay(new Date("2026-06-04T12:00:00Z")), false); // Tijelovo
  assert.equal(croatianWorkingDay(new Date("2026-11-18T12:00:00Z")), false);
  assert.equal(recentDelivery(new Date("2026-12-31T09:00:00Z"), new Date("2027-01-04T08:00:00Z")), true);
});

test("DST boundaries do not shift the mobile window or 05:00 Zagreb expiry", () => {
  const spring = new Date("2026-03-30T22:00:00Z");
  assert.equal(recentDelivery(new Date("2026-03-28T23:00:00Z"), spring), true);
  assert.equal(recentDelivery(new Date("2026-03-28T22:59:59Z"), spring), false);
  assert.equal(nextMorningLogoutAt(new Date("2026-03-28T11:00:00Z")).toISOString(), "2026-03-29T03:00:00.000Z");
  assert.equal(nextMorningLogoutAt(new Date("2026-10-24T11:00:00Z")).toISOString(), "2026-10-25T04:00:00.000Z");
  assert.equal(nextMorningLogoutAt(new Date("2026-10-25T04:00:00Z")).toISOString(), "2026-10-26T04:00:00.000Z");
});

test("signed rows require frozen customer and department identity and expose only summary fields", () => {
  const row = {
    id: "note", number: "10-260007", issuedAt: new Date(), signedAt: new Date(),
    customerId: "buyer", departmentId: "department",
    workOrder: {
      customerId: "buyer", departmentId: "department",
      customer: { name: "Primatelj", shortName: null },
    },
  };
  assert.equal(summary({ ...row, customerId: null }), null);
  assert.equal(summary({ ...row, customerId: "other" }), null);
  assert.equal(summary({ ...row, departmentId: "changed" }), null);
  assert.equal(summary({ ...row, departmentId: null }), null);
  assert.deepEqual(summary(row), {
    id: row.id, number: row.number, issuedAt: row.issuedAt, customerName: "Primatelj", signed: true,
  });
  const where = recentNoteWhere("tenant");
  assert.equal(where.companyId, "tenant");
  assert.equal(where.supersededAt, null);
  assert.deepEqual(where.workOrder, { companyId: "tenant", status: "LOCKED", customer: { companyId: "tenant", deletedAt: null } });
});

test("password validation prevents bcrypt truncation, including multibyte input", () => {
  assert.equal(mobilePassword.safeParse("password").success, false);
  assert.equal(mobilePassword.safeParse(" ".repeat(25)).success, false);
  assert.equal(mobilePassword.safeParse("š".repeat(37)).success, false);
  assert.equal(mobilePassword.safeParse("š".repeat(36)).success, true);
});

test("transactional authorization requires the same live device lock, version and current day window", async () => {
  const company = { blocked: false, deletedAt: null as Date | null, activeUntil: null as Date | null };
  const account = { active: true, version: 2, companyId: "tenant", company };
  const device = {
    accountId: "mobile", version: 2, expiresAt: new Date(Date.now() + 60_000),
    lockedNoteId: "note", lockedVersion: "v1", account,
  };
  const tx = { mobileDeliverySession: { findUnique: async () => device } } as unknown as Prisma.TransactionClient;
  const check = () => checkHandoff(tx, "hash", "note", "v1", new Date());
  await check();
  await assert.rejects(checkHandoff(tx, "hash", "other", "v1", new Date()));
  await assert.rejects(checkHandoff(tx, "hash", "note", "v2", new Date()));
  await assert.rejects(checkHandoff(tx, "hash", "note", "v1", new Date(0)));
  account.version++;
  await assert.rejects(check());
  account.version--;
  company.blocked = true;
  await assert.rejects(check());
  company.blocked = false;
  company.activeUntil = new Date(0);
  await assert.rejects(check());
  company.activeUntil = null;
  company.deletedAt = new Date();
  await assert.rejects(check());
  company.deletedAt = null;
  account.active = false;
  await assert.rejects(check());
  account.active = true;
  device.expiresAt = new Date(0);
  await assert.rejects(check());
  assert.equal(await mobileSession(null, tx), null);
});
