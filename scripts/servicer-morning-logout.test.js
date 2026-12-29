// node --test scripts/servicer-morning-logout.test.js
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
  lastMorningLogoutAt,
  nextMorningLogoutAt,
  isCompanySessionExpiredAtMorningLogout,
  isActiveToday,
  sessionCookieMaxAgeSec,
} = require("@/lib/servicerStatus");

function zagrebIso(isoLocalGuessUtc) {
  return new Date(isoLocalGuessUtc);
}

test("prije 5:00 Europe/Zagreb zadnja granica je jucer u 5:00", () => {
  // 2026-01-15 04:59:59 Europe/Zagreb = 03:59:59Z (CET, UTC+1)
  const now = zagrebIso("2026-01-15T03:59:59.000Z");
  const last = lastMorningLogoutAt(now);
  assert.equal(last.toISOString(), "2026-01-14T04:00:00.000Z");
  const next = nextMorningLogoutAt(now);
  assert.equal(next.toISOString(), "2026-01-15T04:00:00.000Z");
});

test("u 5:00 Europe/Zagreb sesija izdana prije te sekunde vise ne vrijedi", () => {
  const atFive = zagrebIso("2026-01-15T04:00:00.000Z");
  const issuedBefore = Math.floor(zagrebIso("2026-01-15T03:59:59.000Z").getTime() / 1000);
  const issuedAtFive = Math.floor(atFive.getTime() / 1000);
  assert.equal(isCompanySessionExpiredAtMorningLogout(issuedBefore, atFive), true);
  assert.equal(isCompanySessionExpiredAtMorningLogout(issuedAtFive, atFive), false);
  assert.equal(lastMorningLogoutAt(atFive).toISOString(), "2026-01-15T04:00:00.000Z");
});

test("ljetno racunanje vremena: 5:00 Zagreb je 03:00 UTC", () => {
  const now = zagrebIso("2026-07-15T03:00:00.000Z");
  assert.equal(lastMorningLogoutAt(now).toISOString(), "2026-07-15T03:00:00.000Z");
  const issuedYesterdayEvening = Math.floor(zagrebIso("2026-07-14T18:00:00.000Z").getTime() / 1000);
  assert.equal(isCompanySessionExpiredAtMorningLogout(issuedYesterdayEvening, now), true);
});

test("aktivacija prije 5:00 nije aktivna nakon granice, aktivacija poslije jest", () => {
  const afterFive = zagrebIso("2026-01-15T06:00:00.000Z");
  const activatedBefore = zagrebIso("2026-01-15T03:30:00.000Z");
  const activatedAfter = zagrebIso("2026-01-15T04:10:00.000Z");
  assert.equal(isActiveToday(activatedBefore, afterFive), false);
  assert.equal(isActiveToday(activatedAfter, afterFive), true);
  assert.equal(isActiveToday(null, afterFive), false);
});

test("prije 5:00 aktivacija od jucer poslijepodne jos vrijedi do jutarnje odjave", () => {
  const beforeFive = zagrebIso("2026-01-15T03:30:00.000Z");
  const activatedYesterday = zagrebIso("2026-01-14T16:00:00.000Z");
  assert.equal(isActiveToday(activatedYesterday, beforeFive), true);
});

test("kolacic traje do sljedece 5:00", () => {
  const now = zagrebIso("2026-01-15T03:59:00.000Z");
  assert.equal(sessionCookieMaxAgeSec(now), 60);
});
