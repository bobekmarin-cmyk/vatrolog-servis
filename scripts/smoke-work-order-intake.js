// Lokalni Playwright, vlastiti preglednik. Ne koristi tuđi CDP ni postojeći localhost.
// SMOKE_BASE_URL=http://127.0.0.1:3047 SMOKE_USER=... SMOKE_PASS=... node scripts/smoke-work-order-intake.js
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:3047";
const username = process.env.SMOKE_USER;
const password = process.env.SMOKE_PASS;
const customerName = process.env.SMOKE_CUSTOMER || "Meta Room d.o.o.";

async function login(page) {
  const response = await page.request.post(`${base}/api/auth/login`, {
    form: { username, password },
    headers: { Accept: "application/json", Origin: base },
  });
  assert.equal(response.status(), 200);
}

async function pickCustomer(page) {
  const name = page.locator("#newCustomerName");
  await name.waitFor();
  await name.fill(customerName);
  const match = page.getByRole("button", { name: new RegExp(customerName) }).first();
  await match.waitFor({ timeout: 8000 });
  await match.click();
  await page.getByRole("button", { name: "Potvrdi kupca" }).click();
}

async function runViewport(browser, viewport, label) {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(12000);
  await login(page);
  await page.goto(`${base}/work-orders/new`);
  await page.getByRole("heading", { name: "Podaci o zaprimanju" }).waitFor();

  const received = page.locator("#receivedAt");
  const due = page.locator("#dueAt");
  const qty = page.locator("#baseReceivedQty");
  await received.waitFor();
  const receivedBox = await received.boundingBox();
  const dueBox = await due.boundingBox();
  const qtyBox = await qty.boundingBox();
  const delivery = page.getByRole("button", { name: "Dostavlja kupac" });
  const pickup = page.getByRole("button", { name: "Preuzima serviser" });
  await delivery.waitFor();
  const deliveryBox = await delivery.boundingBox();

  assert.ok(receivedBox && dueBox && qtyBox && deliveryBox, `${label}: missing boxes`);
  assert.ok(receivedBox.y < deliveryBox.y, `${label}: dates should sit above delivery`);
  assert.ok(qtyBox.y < deliveryBox.y, `${label}: quantity should sit above delivery`);
  assert.ok(receivedBox.height >= 40, `${label}: date field should stay prominent`);
  assert.ok(qtyBox.height >= 40, `${label}: quantity should stay prominent`);
  assert.ok(deliveryBox.height <= 40, `${label}: delivery picker should stay compact`);

  assert.equal(await delivery.getAttribute("aria-pressed"), "false");
  assert.equal(await pickup.getAttribute("aria-pressed"), "false");
  await page.getByText("Nijedan način nije odabran.").waitFor();
  await page.getByText("+2 radna dana").waitFor();

  await delivery.click();
  assert.equal(await delivery.getAttribute("aria-pressed"), "true");
  await delivery.click();
  assert.equal(await delivery.getAttribute("aria-pressed"), "false");
  await pickup.focus();
  await page.keyboard.press("Enter");
  assert.equal(await pickup.getAttribute("aria-pressed"), "true");
  await page.keyboard.press("Enter");
  assert.equal(await pickup.getAttribute("aria-pressed"), "false");

  await pickCustomer(page);
  await qty.fill("2");
  await page.getByRole("button", { name: "Spremi" }).click();
  await page.waitForURL(/\/work-orders\/(?!new)/, { timeout: 15000 });
  await page.getByText("Način isporuke").waitFor();
  const body = await page.locator("body").innerText();
  assert.match(body, /Način isporuke/);
  assert.doesNotMatch(body, /Dostavlja kupac/);
  assert.doesNotMatch(body, /Preuzima serviser/);

  await page.close();
}

(async () => {
  assert.ok(username && password, "SMOKE_USER and SMOKE_PASS are required");
  const browser = await chromium.launch({
    headless: true,
    args: ["--disable-dev-shm-usage", "--disable-gpu", "--no-sandbox"],
  });
  try {
    await runViewport(browser, { width: 1280, height: 800 }, "desktop");
    await runViewport(browser, { width: 390, height: 844 }, "mobile");
    console.log("smoke-work-order-intake ok");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
