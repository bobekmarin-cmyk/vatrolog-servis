import {
  calcValidUntil,
  formatValidUntilHR,
  formatValidityMonthYear,
  isStillValid,
  sameMonthEndAs,
  validityYear,
  zagrebMonthEnd,
} from "../src/lib/validity";

function assertEqual(actual: unknown, expected: unknown, label: string) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

function iso(d: Date): string {
  return d.toISOString();
}

const receivedJuly = new Date("2026-07-28T12:00:00.000Z");
const pp = calcValidUntil(receivedJuly);
assertEqual(iso(pp), "2027-07-31T21:59:59.999Z", "PP za nalog 28.07.2026. je zagrebački kraj srpnja 2027.");
assertEqual(formatValidityMonthYear(pp), "07/2027", "Novi PP se prikazuje kao 07/2027");
assertEqual(formatValidUntilHR(pp), "31.07.2027.", "Novi PP datum je 31.07.2027.");

const up2031 = sameMonthEndAs(pp, 2031);
assertEqual(iso(up2031), "2031-07-31T21:59:59.999Z", "UP prati mjesec PP-a");
assertEqual(formatValidityMonthYear(up2031), "07/2031", "UP 2031 ostaje u srpnju");

const legacyPp = new Date("2027-07-31T23:59:59.999Z");
const legacyUp = new Date("2031-07-31T23:59:59.999Z");
assertEqual(formatValidityMonthYear(legacyPp), "07/2027", "Legacy UTC PP se ne smije prikazati kao kolovoz");
assertEqual(formatValidUntilHR(legacyPp), "31.07.2027.", "Legacy UTC PP datum ostaje 31.07.2027.");
assertEqual(formatValidityMonthYear(legacyUp), "07/2031", "Legacy UTC UP se ne smije prikazati kao kolovoz");
assertEqual(validityYear(legacyUp), 2031, "Legacy UTC UP godina ostaje 2031");

const zagrebJuly = zagrebMonthEnd(2027, 7);
assertEqual(iso(zagrebJuly), "2027-07-31T21:59:59.999Z", "Ljetni zagrebački kraj srpnja");
assertEqual(formatValidityMonthYear(zagrebJuly), "07/2027", "Zagrebački kraj srpnja ostaje 07/2027");

const zagrebJanuary = zagrebMonthEnd(2028, 1);
assertEqual(iso(zagrebJanuary), "2028-01-31T22:59:59.999Z", "Zimski zagrebački kraj siječnja");
assertEqual(formatValidityMonthYear(zagrebJanuary), "01/2028", "Siječanjski rok ostaje 01/2028");

const decemberOrder = new Date("2026-12-15T12:00:00.000Z");
const decemberPp = calcValidUntil(decemberOrder);
assertEqual(formatValidityMonthYear(decemberPp), "12/2027", "Prosinacki nalog daje 12/2027");
assertEqual(iso(decemberPp), "2027-12-31T22:59:59.999Z", "Prosinacki rok je zimski zagrebački kraj dana");

const stillValidAtZagrebJulyEnd = isStillValid(legacyPp, new Date("2027-07-31T21:59:59.999Z"));
assertEqual(stillValidAtZagrebJulyEnd, true, "Legacy PP vrijedi do zagrebačkog kraja 31.07.");
const expiredAfterZagrebJuly = isStillValid(legacyPp, new Date("2027-07-31T22:00:00.000Z"));
assertEqual(expiredAfterZagrebJuly, false, "Legacy PP istječe nakon zagrebačkog kraja 31.07.");

console.log(`validity tests passed (TZ=${process.env.TZ ?? "unset"})`);
