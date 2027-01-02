/**
 * Desktop i mobilni tok dopune kategorije. Vlastiti Playwright, bez tuđeg preglednika.
 * SMOKE_BASE_URL=http://127.0.0.1:3061 node --test scripts/dopuna-kategorije-ui.test.mjs
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { SignJWT } from "jose";
import { PrismaClient } from "@prisma/client";

const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:3061";
const authSecret = process.env.AUTH_SECRET || "";
const TEST_OIB = "26010100010";

function assertIsolatedRuntime() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/vatrolog_dopuna_kategorije_test");
  assert.equal((process.env.DATABASE_URL ?? "").includes("vatrolog_db"), false);
  if (process.env.PUBLIC_REGISTERS_DATABASE_URL) {
    assert.equal(process.env.PUBLIC_REGISTERS_DATABASE_URL.includes("vatrolog_db"), false);
  }
  assert.equal(base.includes("vatrolog_db"), false);
}

if (!authSecret) throw new Error("AUTH_SECRET je obavezan.");
assertIsolatedRuntime();

const prisma = new PrismaClient();
let companyId = "";
let accountUserId = "";
let customerId = "";
let browser;

async function sessionToken() {
  return await new SignJWT({
    accountUserId,
    companyId,
    role: "ADMIN",
    setupComplete: true,
    activeUntilTs: 0,
    blocked: false,
    serviceLocationId: null,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("2h")
    .sign(new TextEncoder().encode(authSecret));
}

async function openCustomer(page) {
  const token = await sessionToken();
  await page.context().addCookies([{ name: "vb_session", value: token, url: base }]);
  const registryCalls = [];
  await page.route("**/*", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname.includes("/api/customers/registry") || pathname.includes("/api/customers/public-registers")) {
      registryCalls.push(pathname);
      return route.fulfill({ status: 599, json: { error: "Vanjski registri nisu dopušteni u ovom testu." } });
    }
    return route.continue();
  });
  await page.goto(`${base}/customers/${customerId}`, { waitUntil: "domcontentloaded" });
  return registryCalls;
}

before(async () => {
  assertIsolatedRuntime();
  const [db] = await prisma.$queryRaw`SELECT current_database() AS name`;
  assert.equal(db.name, "vatrolog_dopuna_kategorije_test");

  const company = await prisma.company.create({
    data: {
      name: "UI dopuna tvrtka",
      oib: "26010100044",
      serviceCode: `U${Date.now().toString().slice(-4)}`,
      usernameSlug: `uidop${Date.now().toString().slice(-5)}`,
      street: "Test 1",
      city: "Zagreb",
      postalCode: "10000",
      iban: "HR0000000000000000004",
    },
  });
  companyId = company.id;
  const account = await prisma.accountUser.create({
    data: {
      companyId,
      username: `uidop-${Date.now()}`,
      passwordHash: "unused-hash",
      role: "ADMIN",
    },
  });
  accountUserId = account.id;
  const customer = await prisma.customer.create({
    data: {
      companyId,
      type: "LEGAL",
      category: null,
      categoryReviewRequired: true,
      dataSource: "UNKNOWN",
      name: "UI stari pravni",
      oib: TEST_OIB,
      address: "Savska 12, 10000 Zagreb",
      email: "ui.dopuna@example.test",
      note: "UI napomena",
      autoNotify: true,
      discountServicesPct: 7,
      discountLabelsPct: 3,
      discountPartsPct: 1.5,
    },
  });
  customerId = customer.id;
  browser = await chromium.launch({ headless: true });
});

after(async () => {
  await browser?.close();
  if (companyId) {
    await prisma.customer.deleteMany({ where: { companyId } });
    await prisma.accountUser.deleteMany({ where: { companyId } });
    await prisma.company.delete({ where: { id: companyId } }).catch(() => undefined);
  }
  await prisma.$disconnect();
});

async function assertEditForm(page) {
  await page.getByText("Nepotpuni podaci:").waitFor();
  assert.equal(await page.getByText("Kategorija ove kartice nije potvrđena.").count(), 0);
  await page.getByRole("button", { name: "Tvrtka" }).waitFor();
  await page.getByRole("button", { name: "Obrt" }).waitFor();
  await page.getByLabel("Naziv", { exact: true }).waitFor();
  await page.getByLabel("Ulica i broj").waitFor();
  await page.getByLabel("Email (opcionalno)").waitFor();
  await page.getByText("Spremljena adresa: Savska 12, 10000 Zagreb.").waitFor();
  assert.equal(await page.getByLabel("OIB").getAttribute("readonly"), "");
  assert.equal(await page.getByLabel("Naziv", { exact: true }).inputValue(), "UI stari pravni");
  assert.equal(await page.getByLabel("Email (opcionalno)").inputValue(), "ui.dopuna@example.test");
  assert.equal(await page.getByLabel("Ulica i broj").inputValue(), "");
}

test("desktop edit shows category choice and identity fields", async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const registryCalls = await openCustomer(page);
  await assertEditForm(page);
  assert.deepEqual(registryCalls, []);
  await page.close();
});

test("mobile edit shows category choice and identity fields", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const registryCalls = await openCustomer(page);
  await assertEditForm(page);
  assert.deepEqual(registryCalls, []);
  await page.close();
});

test("explicit category save writes and reloads without losing other data", async () => {
  await prisma.customer.update({
    where: { id: customerId },
    data: {
      type: "LEGAL",
      category: null,
      categoryReviewRequired: true,
      categoryManuallySet: false,
      street: null,
      postalCode: null,
      city: null,
      address: "Savska 12, 10000 Zagreb",
      email: "ui.dopuna@example.test",
      note: "UI napomena",
      autoNotify: true,
      discountServicesPct: 7,
    },
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await openCustomer(page);
  await page.getByRole("button", { name: "Tvrtka" }).click();
  await page.getByRole("button", { name: "Spremi" }).click();
  await page.waitForURL(new RegExp(`/customers/${customerId}`));
  await page.getByText("Kupac uspješno spremljen.").waitFor();
  await page.getByText("Tvrtka").first().waitFor();
  assert.equal(await page.getByRole("button", { name: "Tvrtka" }).count(), 0);
  await page.getByText("Nepotpuni podaci: Puna adresa.").waitFor();
  assert.equal(await page.getByLabel("Email (opcionalno)").inputValue(), "ui.dopuna@example.test");
  assert.equal(await page.locator('textarea[name="note"]').inputValue(), "UI napomena");
  assert.equal(await page.locator('input[name="discountServicesPct"]').inputValue(), "7");

  const row = await prisma.customer.findFirstOrThrow({ where: { id: customerId, companyId } });
  assert.equal(row.category, "COMPANY");
  assert.equal(row.categoryReviewRequired, false);
  assert.equal(row.categoryManuallySet, true);
  assert.equal(row.oib, TEST_OIB);
  assert.equal(row.email, "ui.dopuna@example.test");
  assert.equal(row.note, "UI napomena");
  assert.equal(row.autoNotify, true);
  assert.equal(Number(row.discountServicesPct), 7);
  assert.equal(row.address, "Savska 12, 10000 Zagreb");
  assert.equal(row.street, null);
  await page.close();
});
