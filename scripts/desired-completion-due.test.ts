/**
 * Rok željenog završetka: radni dani, postavke tvrtke, ovlasti.
 * Samo vatrolog_rok_servisa. Nikad vatrolog_db.
 *
 *   DATABASE_URL=postgresql://vatrolog:vatrolog@127.0.0.1:5432/vatrolog_rok_servisa \
 *     npx tsx --test scripts/desired-completion-due.test.ts
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { prisma } from "../src/lib/prisma";
import { parseWorkOrderCalendarDate } from "../src/lib/workOrderHeaderFields";
import {
  addCroatianWorkingDays,
  formatWorkingDaysOffsetLabel,
  localNoonFromDayKey,
  parseDesiredCompletionWorkingDays,
  resolveDesiredDueAt,
  suggestedDueAtFromReceived,
  suggestedDueDotDate,
} from "../src/lib/desiredCompletionDue";
import {
  DesiredCompletionSettingsError,
  readCompanyDesiredCompletionWorkingDays,
  updateCompanyDesiredCompletionWorkingDays,
} from "../src/lib/companyDesiredCompletionSettings";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("vatrolog_rok_servisa") || url.includes("vatrolog_db")) {
  throw new Error("Test smije ići samo na vatrolog_rok_servisa.");
}

const stamp = Date.now().toString(36);
const companyA = `co_rok_a_${stamp}`;
const companyB = `co_rok_b_${stamp}`;

function oibFromSeed(seed: number): string {
  const base = String(seed).padStart(10, "0").slice(-10);
  let a = 10;
  for (let i = 0; i < 10; i++) {
    a += Number(base[i]);
    a %= 10;
    if (a === 0) a = 10;
    a *= 2;
    a %= 11;
  }
  const control = 11 - a;
  const checkDigit = control === 10 ? 0 : control;
  return `${base}${checkDigit}`;
}

function ymd(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

async function cleanupCompany(id: string) {
  await prisma.workOrder.deleteMany({ where: { companyId: id } });
  await prisma.customer.deleteMany({ where: { companyId: id } });
  await prisma.company.deleteMany({ where: { id } });
}

before(async () => {
  const db = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal(db[0]?.name, "vatrolog_rok_servisa");

  await prisma.company.create({
    data: {
      id: companyA,
      name: "Rok tvrtka A",
      oib: oibFromSeed(4100000000 + (Date.now() % 100000)),
      serviceCode: `A${stamp}`.slice(0, 8),
      usernameSlug: `ra${stamp}`.slice(0, 7),
      street: "A 1",
      city: "Zagreb",
      postalCode: "10000",
      iban: "HR0000000000000000011",
    },
  });
  await prisma.company.create({
    data: {
      id: companyB,
      name: "Rok tvrtka B",
      oib: oibFromSeed(4200000000 + (Date.now() % 100000)),
      serviceCode: `B${stamp}`.slice(0, 8),
      usernameSlug: `rb${stamp}`.slice(0, 7),
      street: "B 1",
      city: "Split",
      postalCode: "21000",
      iban: "HR0000000000000000022",
    },
  });
});

after(async () => {
  await cleanupCompany(companyA);
  await cleanupCompany(companyB);
  await prisma.$disconnect();
});

test("oznaka roka koristi hrvatsku množinu radnih dana", () => {
  assert.equal(formatWorkingDaysOffsetLabel(1), "+1 radni dan");
  assert.equal(formatWorkingDaysOffsetLabel(2), "+2 radna dana");
  assert.equal(formatWorkingDaysOffsetLabel(5), "+5 radnih dana");
  assert.equal(formatWorkingDaysOffsetLabel(21), "+21 radni dan");
  assert.equal(formatWorkingDaysOffsetLabel(22), "+22 radna dana");
});

test("dan primitka se ne broji; petak + 2 radna dana je utorak", () => {
  assert.equal(addCroatianWorkingDays("2026-01-09", 2), "2026-01-13");
  assert.equal(suggestedDueDotDate("09.01.2026.", 2), "13.01.2026.");
  assert.equal(addCroatianWorkingDays("2026-01-10", 2), "2026-01-13");
});

test("Uskrsni ponedjeljak i Tijelovo se preskaču", () => {
  // Uskrs 2026. je 5. travnja; ponedjeljak 6. travnja.
  assert.equal(addCroatianWorkingDays("2026-04-03", 2), "2026-04-08");
  // Tijelovo 2026. je 4. lipnja.
  assert.equal(addCroatianWorkingDays("2026-06-03", 2), "2026-06-08");
});

test("prijelaz godine preskače Novu godinu i vikend", () => {
  assert.equal(addCroatianWorkingDays("2026-12-30", 2), "2027-01-04");
  assert.equal(suggestedDueDotDate("30.12.2026.", 2), "04.01.2027.");
});

test("DST vikendi u ožujku i listopadu ne pomiču kalendarski dan", () => {
  assert.equal(addCroatianWorkingDays("2026-03-27", 2), "2026-03-31");
  assert.equal(addCroatianWorkingDays("2026-10-23", 2), "2026-10-27");
  const spring = suggestedDueAtFromReceived(localNoonFromDayKey("2026-03-27"), 2);
  const autumn = suggestedDueAtFromReceived(localNoonFromDayKey("2026-10-23"), 2);
  assert.equal(ymd(spring), "2026-03-31");
  assert.equal(ymd(autumn), "2026-10-27");
  assert.equal(spring.getHours(), 12);
  assert.equal(autumn.getHours(), 12);
});

test("ručni unos roka ostaje; prazan unos koristi postavku tvrtke", () => {
  const received = parseWorkOrderCalendarDate("09.01.2026.");
  assert.ok(received);
  const manual = resolveDesiredDueAt(received, "20.01.2026.", 2, parseWorkOrderCalendarDate);
  assert.equal(ymd(manual), "2026-01-20");
  const fallback = resolveDesiredDueAt(received, "", 2, parseWorkOrderCalendarDate);
  assert.equal(ymd(fallback), "2026-01-13");
  const five = resolveDesiredDueAt(received, "", 5, parseWorkOrderCalendarDate);
  assert.equal(ymd(five), "2026-01-16");
});

test("neispravan broj dana daje jasnu poruku", () => {
  assert.equal(parseDesiredCompletionWorkingDays("").ok, false);
  assert.equal(parseDesiredCompletionWorkingDays("2.5").ok, false);
  assert.equal(parseDesiredCompletionWorkingDays("0").ok, false);
  assert.equal(parseDesiredCompletionWorkingDays("31").ok, false);
  const bad = parseDesiredCompletionWorkingDays("abc");
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.match(bad.error, /cijeli broj radnih dana/);
  const range = parseDesiredCompletionWorkingDays("0");
  assert.equal(range.ok, false);
  if (!range.ok) assert.match(range.error, /između 1 i 30/);
  assert.deepEqual(parseDesiredCompletionWorkingDays("2"), { ok: true, value: 2 });
});

test("nove tvrtke dobivaju zadano 2 radna dana", async () => {
  const a = await prisma.company.findUniqueOrThrow({
    where: { id: companyA },
    select: { desiredCompletionWorkingDays: true },
  });
  const b = await prisma.company.findUniqueOrThrow({
    where: { id: companyB },
    select: { desiredCompletionWorkingDays: true },
  });
  assert.equal(a.desiredCompletionWorkingDays, 2);
  assert.equal(b.desiredCompletionWorkingDays, 2);
});

test("admin mijenja samo svoju tvrtku; radionica i tuđa tvrtka se odbijaju", async () => {
  await assert.rejects(
    () =>
      updateCompanyDesiredCompletionWorkingDays({
        actorRole: "WORKSHOP",
        actorCompanyId: companyA,
        targetCompanyId: companyA,
        rawDays: "4",
      }),
    (err: unknown) => err instanceof DesiredCompletionSettingsError && err.status === 403,
  );

  await assert.rejects(
    () =>
      updateCompanyDesiredCompletionWorkingDays({
        actorRole: "ADMIN",
        actorCompanyId: companyA,
        targetCompanyId: companyB,
        rawDays: "7",
      }),
    (err: unknown) =>
      err instanceof DesiredCompletionSettingsError &&
      err.status === 403 &&
      /ove tvrtke/.test(err.message),
  );

  const saved = await updateCompanyDesiredCompletionWorkingDays({
    actorRole: "ADMIN",
    actorCompanyId: companyA,
    targetCompanyId: companyA,
    rawDays: "5",
  });
  assert.equal(saved, 5);
  assert.equal(await readCompanyDesiredCompletionWorkingDays(companyA), 5);
  assert.equal(await readCompanyDesiredCompletionWorkingDays(companyB), 2);
});

test("promjena postavke ne mijenja dueAt na postojećem nalogu", async () => {
  const customer = await prisma.customer.create({
    data: {
      companyId: companyA,
      type: "LEGAL",
      name: "Kupac rok",
      oib: oibFromSeed(4300000000 + (Date.now() % 100000)),
    },
  });
  const oldDue = localNoonFromDayKey("2026-01-20");
  const order = await prisma.workOrder.create({
    data: {
      companyId: companyA,
      customerId: customer.id,
      orderNumber: `26-01-${stamp}`.slice(0, 20),
      receivedAt: localNoonFromDayKey("2026-01-09"),
      dueAt: oldDue,
      receivedQty: 0,
    },
  });

  await updateCompanyDesiredCompletionWorkingDays({
    actorRole: "ADMIN",
    actorCompanyId: companyA,
    targetCompanyId: companyA,
    rawDays: "1",
  });

  const unchanged = await prisma.workOrder.findUniqueOrThrow({
    where: { id: order.id },
    select: { dueAt: true },
  });
  assert.equal(unchanged.dueAt?.toISOString(), oldDue.toISOString());
  assert.equal(await readCompanyDesiredCompletionWorkingDays(companyA), 1);

  const received = parseWorkOrderCalendarDate("09.01.2026.");
  assert.ok(received);
  const nextDue = resolveDesiredDueAt(
    received,
    "",
    await readCompanyDesiredCompletionWorkingDays(companyA),
    parseWorkOrderCalendarDate,
  );
  assert.equal(ymd(nextDue), "2026-01-12");
});
