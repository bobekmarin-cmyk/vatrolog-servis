// Playwright: povlačenje teksta preko ruba modala. Vlastiti preglednik, bez tuđeg CDP-a.
// SMOKE_BASE_URL=http://127.0.0.1:3041 AUTH_SECRET=... node --test scripts/kupci-modal-drag.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";
import { SignJWT } from "jose";

const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:3041";
const authSecret = process.env.AUTH_SECRET || "";
const accountUserId = process.env.SMOKE_ACCOUNT_ID || "cmyebct930002jsnkushf9dfs";
const companyId = process.env.SMOKE_COMPANY_ID || "company_default";

if (!authSecret) {
  throw new Error("AUTH_SECRET je obavezan za sesiju bez prijave i bez upisa.");
}
if (base.includes("vatrolog_db")) {
  throw new Error("Playwright ne smije ići na vatrolog_db.");
}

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

function mockRegistries(page, writes) {
  return page.route("**/*", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET" && request.method() !== "HEAD") {
      writes.push({ method: request.method(), pathname });
      return route.fulfill({ status: 409, json: { error: "Test zabranjuje upis." } });
    }
    if (!pathname.startsWith("/api/")) return route.continue();
    if (pathname === "/api/customers/picker-search") {
      return route.fulfill({ json: { items: [], buildingGroups: [] } });
    }
    if (pathname === "/api/customers/search") {
      throw new Error("Birač ne smije zvati široku /api/customers/search");
    }
    if (pathname === "/api/customers/registry-search") {
      return route.fulfill({ json: { items: [] } });
    }
    if (pathname === "/api/customers/public-registers") {
      return route.fulfill({
        json: {
          results: [],
          sources: [
            { source: "CTS", status: "unavailable", publishedAt: null, importedAt: null, url: "https://example.test/cts" },
            { source: "RNO", status: "disabled", publishedAt: null, importedAt: null, url: "https://example.test/rno" },
            { source: "TJV", status: "unavailable", publishedAt: null, importedAt: null, url: "https://example.test/tjv" },
            { source: "RKP", status: "unavailable", publishedAt: null, importedAt: null, url: "https://example.test/rkp" },
          ],
        },
      });
    }
    if (pathname === "/api/customers/oib-availability") {
      return route.fulfill({ json: { available: true, existingCustomers: [], buildingGroups: [] } });
    }
    if (pathname === "/api/customers/registry-lookup") {
      return route.fulfill({ status: 404, json: { code: "SUBJECT_NOT_FOUND" } });
    }
    if (pathname.endsWith("/departments/list")) {
      return route.fulfill({ json: { items: [] } });
    }
    return route.continue();
  });
}

async function drag(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 16 });
  await page.mouse.up();
}

async function touchDrag(page, from, to) {
  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: from.x, y: from.y }],
  });
  await client.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }],
  });
  await client.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: to.x, y: to.y }],
  });
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await client.detach();
}

function fieldBox(box) {
  return { x: box.x + Math.min(48, box.width / 2), y: box.y + box.height / 2 };
}

async function overlayPoint(page, dialog) {
  const dialogBox = await dialog.boundingBox();
  assert.ok(dialogBox);
  const viewport = page.viewportSize();
  assert.ok(viewport);
  const candidates = [
    { x: 8, y: Math.max(8, dialogBox.y / 2) },
    { x: viewport.width / 2, y: 8 },
    { x: 8, y: 8 },
    { x: viewport.width - 8, y: 8 },
    { x: Math.max(8, dialogBox.x - 12), y: dialogBox.y + 24 },
    { x: viewport.width / 2, y: Math.min(viewport.height - 8, dialogBox.y + dialogBox.height + 12) },
  ];
  for (const point of candidates) {
    const onBackdrop = await page.evaluate(({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      if (!el) return false;
      if (el.getAttribute("role") === "presentation") return true;
      return el.getAttribute("role") === "dialog" && el.getAttribute("aria-modal") === "true" && !el.closest('[role="presentation"]');
    }, point);
    if (onBackdrop) return point;
  }
  return null;
}

async function openLegalModal(page, path) {
  await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
  const openBtn = page.getByRole("button", { name: "Novi kupac" });
  await openBtn.waitFor();
  await openBtn.click();
  const dialog = page.getByRole("dialog", { name: "Novi kupac" });
  await dialog.waitFor();
  await dialog.getByRole("button", { name: "Pravni subjekt", exact: true }).click();
  await page.locator("#modal-oib").waitFor();
  return dialog;
}

async function assertDialogOpen(dialog) {
  assert.equal(await dialog.count(), 1);
  assert.equal(await dialog.isVisible(), true);
}

async function exerciseCustomerDialog(page, path) {
  const dialog = await openLegalModal(page, path);
  const oib = page.locator("#modal-oib");
  const name = page.locator("#modal-name");
  const earlyOutside = await overlayPoint(page, dialog);
  if (earlyOutside) {
    const earlyInside = fieldBox(await oib.boundingBox());
    await drag(page, earlyInside, earlyOutside);
    await assertDialogOpen(dialog);
    await drag(page, earlyOutside, earlyInside);
    await assertDialogOpen(dialog);
  }
  await oib.fill("12345678903");
  await name.fill("Primjer kupca za selekciju");

  for (const field of [oib, name]) {
    const box = await field.boundingBox();
    assert.ok(box);
    const inside = fieldBox(box);
    const outside = (await overlayPoint(page, dialog)) ?? { x: 8, y: 0 };

    await drag(page, inside, outside);
    await assertDialogOpen(dialog);
    const selected = await field.evaluate((el) => ({
      start: el.selectionStart,
      end: el.selectionEnd,
      value: el.value,
    }));
    assert.ok(selected.value.length > 0);
    assert.ok((selected.end ?? 0) > (selected.start ?? 0), "selekcija u polju mora ostati nakon povlačenja van");

    await drag(page, outside, inside);
    await assertDialogOpen(dialog);

    await touchDrag(page, inside, outside);
    await assertDialogOpen(dialog);
    await touchDrag(page, outside, inside);
    await assertDialogOpen(dialog);
  }

  await name.click();
  await name.fill("Primjer kupca za selekciju");
  assert.equal(await name.inputValue(), "Primjer kupca za selekciju");

  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });

  const again = await openLegalModal(page, path);
  await again.getByRole("button", { name: "Zatvori", exact: true }).click();
  await again.waitFor({ state: "hidden" });

  const third = await openLegalModal(page, path);
  const backdrop = await overlayPoint(page, third);
  if (backdrop) {
    await page.mouse.click(backdrop.x, backdrop.y);
    await third.waitFor({ state: "hidden" });
  } else {
    await third.getByRole("button", { name: "Zatvori", exact: true }).click();
    await third.waitFor({ state: "hidden" });
  }
}

async function exerciseSharedModal(page) {
  await page.goto(`${base}/customers/new`, { waitUntil: "networkidle" });
  await page.locator("#name").fill("Nacrt za Modal");
  await page.getByRole("main").getByRole("link", { name: "Dashboard" }).click();
  const dialog = page.getByRole("dialog", { name: "Nespremljene izmjene" });
  await dialog.waitFor();
  const message = dialog.getByText("Imaš nespremljene izmjene. Želiš napustiti stranicu?");
  const box = await message.boundingBox();
  assert.ok(box);
  const inside = { x: box.x + 12, y: box.y + box.height / 2 };
  const outside = (await overlayPoint(page, dialog)) ?? { x: 8, y: 0 };

  await drag(page, inside, outside);
  await assertDialogOpen(dialog);
  await drag(page, outside, inside);
  await assertDialogOpen(dialog);

  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
}

async function withPage(viewport, writes, fn) {
  const browser = await chromium.launch({
    headless: true,
    args: ["--disable-dev-shm-usage", "--disable-gpu", "--no-sandbox", "--js-flags=--max-old-space-size=256"],
  });
  try {
    const token = await sessionToken();
    const context = await browser.newContext({ viewport: viewport.viewport, hasTouch: viewport.hasTouch });
    await context.addCookies([{ name: "vb_session", value: token, url: base }]);
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    await mockRegistries(page, writes);
    await fn(page);
    await context.close();
  } finally {
    await browser.close();
  }
}

const desktop = { name: "desktop", viewport: { width: 1280, height: 800 }, hasTouch: false };
const mobile = { name: "mobile", viewport: { width: 390, height: 844 }, hasTouch: true };

test("desktop /work-orders/new: povlačenje preko ruba ne zatvara CustomerDialog", async () => {
  const writes = [];
  await withPage(desktop, writes, (page) => exerciseCustomerDialog(page, "/work-orders/new"));
  assert.deepEqual(writes, []);
});

test("desktop /customers/new: povlačenje preko ruba ne zatvara CustomerDialog", async () => {
  const writes = [];
  await withPage(desktop, writes, (page) => exerciseCustomerDialog(page, "/customers/new"));
  assert.deepEqual(writes, []);
});

test("desktop /customers/new: povlačenje preko ruba ne zatvara Modal", async () => {
  const writes = [];
  await withPage(desktop, writes, (page) => exerciseSharedModal(page));
  assert.deepEqual(writes, []);
});

test("mobile /work-orders/new: povlačenje preko ruba ne zatvara CustomerDialog", async () => {
  const writes = [];
  await withPage(mobile, writes, (page) => exerciseCustomerDialog(page, "/work-orders/new"));
  assert.deepEqual(writes, []);
});

test("mobile /customers/new: povlačenje preko ruba ne zatvara CustomerDialog", async () => {
  const writes = [];
  await withPage(mobile, writes, (page) => exerciseCustomerDialog(page, "/customers/new"));
  assert.deepEqual(writes, []);
});
