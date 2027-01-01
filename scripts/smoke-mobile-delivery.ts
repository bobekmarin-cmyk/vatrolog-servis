// Local, disposable vatrolog_signatures DB + app on :3003 only.
// env -u DATABASE_URL -u DIRECT_URL node --env-file=.env --import tsx scripts/smoke-mobile-delivery.ts
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import bcrypt from "bcryptjs";
import { chromium } from "playwright";
import { prisma } from "../src/lib/prisma";
import { ensureRegisterIssuedOnLock } from "../src/lib/registerIssue";
import { issueDeliveryNoteForWorkOrder } from "../src/lib/deliveryNoteIssue";

const origin = "http://localhost:3003";
const api = "/api/mob-otpr";
const adminApi = "/api/admin/users/mobile-delivery";
const password = randomUUID();
const username = `mob-${randomUUID()}`;

async function http(path: string, cookie = "", body?: object, source = origin) {
  const form = body instanceof URLSearchParams;
  return fetch(origin + path, {
    method: body ? "POST" : "GET", redirect: "manual",
    headers: {
      Cookie: cookie, Origin: source, Accept: "application/json",
      ...(!form && body ? { "Content-Type": "application/json" } : {}),
    },
    body: form ? body : body ? JSON.stringify(body) : undefined,
  });
}

async function login(path: string, body: object) {
  const response = await http(path, "", body);
  assert.equal(response.status, 200, `Login: ${path}`);
  const setCookie = response.headers.get("set-cookie")!;
  assert.match(setCookie, /HttpOnly/i);
  if (path.startsWith(api)) assert.match(setCookie, /SameSite=strict/i);
  return setCookie.split(";")[0];
}

async function smoke() {
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/vatrolog_signatures");
  assert.equal(process.env.NODE_ENV === "production" || !!process.env.S3_ENDPOINT, false);
  const [target] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal(target.name, "vatrolog_signatures");
  const admin = { username: `admin-${randomUUID()}`, password: randomUUID() };
  const company = await prisma.company.create({
    data: {
      name: "Test mobilne dostave", oib: randomUUID(), usernameSlug: "test", serviceCode: randomUUID(),
      street: "Test 1", city: "Zagreb", postalCode: "10000", iban: "HR00", phone: "0",
      accounts: { create: { username: admin.username, passwordHash: await bcrypt.hash(admin.password, 10), role: "ADMIN" } },
      customers: { create: { name: "Mobilni primatelj", type: "PERSON" } }, // no email or mail provider
    },
    include: { accounts: true, customers: true },
  });
  const companyId = company.id;
  try {
    const adminCookie = await login("/api/auth/login", new URLSearchParams(admin));
    const credentials = { username, password };
    const provision = { action: "activate", ...credentials };
    assert.equal((await http(adminApi, adminCookie, provision, "https://example.invalid")).status, 403);
    assert.equal((await http(adminApi, adminCookie, provision)).status, 200);
    const phone = await login(`${api}/session`, credentials);
    assert.equal((await http(adminApi, phone, provision)).status, 401);
    assert.equal((await http(`${api}/notes`, adminCookie)).status, 401);
    const order = await prisma.workOrder.create({
      data: {
        companyId, customerId: company.customers[0].id, orderNumber: "27-01-001",
        receivedAt: new Date(), lockedAt: new Date(), status: "LOCKED",
      },
    });
    await ensureRegisterIssuedOnLock(order.id);
    const issued = await issueDeliveryNoteForWorkOrder({
      companyId, accountUserId: company.accounts[0].id, workOrderId: order.id, issueKind: "first",
    });
    const id = issued.deliveryNoteId;
    const noteUrl = `${api}/notes/${id}`;
    const original = await prisma.deliveryNote.findUniqueOrThrow({ where: { id } });
    assert.equal((await http(noteUrl, phone)).status, 409);
    await prisma.deliveryNote.update({ where: { id }, data: { issuedAt: new Date(0) } });
    assert.deepEqual((await (await http(`${api}/notes`, phone)).json()).notes, []);
    assert.equal((await http(`${api}/notes`, phone, { id })).status, 409);
    await prisma.deliveryNote.update({ where: { id }, data: { issuedAt: original.issuedAt } });
    assert.deepEqual((await (await http(`${api}/notes`, phone)).json()).notes.map((n: { id: string }) => n.id), [id]);

    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      await page.goto(`${origin}/mob-otpr`);
      await page.getByRole("button", { name: "U redu, razumijem" }).click();
      await page.getByLabel("Korisničko ime").fill(username);
      await page.getByLabel("Lozinka").fill(password);
      await page.getByRole("button", { name: "Prijavi se" }).click();
      await page.getByRole("button", { name: "Predaj kupcu" }).click();
      await page.locator("canvas[aria-labelledby=signature-label]").waitFor();
      assert.equal(await page.getByRole("checkbox", { name: "Potvrđujem preuzimanje navedenih stavki." }).count(), 0);
      assert.equal(await page.getByRole("button", { name: "Izdaj bez potpisa" }).count(), 0);
      const locked = await (await page.request.get(`${origin}${api}/notes`)).json();
      assert.equal(locked.kind, "locked");
      assert.equal(locked.notes, undefined);
      assert.equal(locked.note.customerName, undefined);
      assert.equal((await page.request.get(`${origin}${api}/notes/other`)).status(), 409);
      assert.equal((await (await http(`${api}/notes`, phone)).json()).kind, "list");
      await page.getByRole("button", { name: "Odustani" }).click();
      await page.reload();
      await page.getByRole("button", { name: "Pregledaj i potpiši" }).click();
      assert.equal(await page.getByRole("checkbox").count(), 0);
      const canvas = page.locator("canvas[aria-labelledby=signature-label]");
      await canvas.scrollIntoViewIfNeeded();
      const box = (await canvas.boundingBox())!;
      const touch = await page.context().newCDPSession(page);
      for (let i = 0; i < 12; i++) {
        await touch.send("Input.dispatchTouchEvent", {
          type: i ? "touchMove" : "touchStart",
          touchPoints: [{ x: box.x + 15 + i * 13, y: box.y + 50 + Math.sin(i) * 25 }],
        });
      }
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      const save = page.getByRole("button", { name: "Spremi potpis" });
      await page.route(`${origin}${noteUrl}`, (route) => route.abort("internetdisconnected"), { times: 1 });
      await save.click();
      await page.getByText("Provjerite internetsku vezu i pokušajte ponovno.").waitFor();
      const posted = page.waitForRequest((r) => r.url().endsWith(noteUrl) && r.method() === "POST");
      await save.click();
      const signature = (await posted).postDataJSON();
      await page.getByText("Otpremnica je potpisana.").waitFor();
      const postAgain = (data: object) => page.request.post(`${origin}${noteUrl}`, { data, headers: { Origin: origin } });
      assert.equal((await postAgain(signature)).status(), 200);
      assert.equal((await postAgain({ ...signature, signerName: "Drugi" })).status(), 409);
      assert.equal((await postAgain({ ...signature, version: "stale" })).status(), 409);
      assert.equal((await page.request.get(`${origin}${noteUrl}`)).status(), 409);
      await page.getByLabel("Lozinka dostavljača").fill(password);
      await page.getByRole("button", { name: "Povratak na popis" }).click();
      await page.getByText("Potpisana", { exact: true }).waitFor();
      assert.equal(await page.getByText("Predaj kupcu").count(), 0);
    } finally {
      await browser.close();
    }
    const signed = await prisma.deliveryNote.findUniqueOrThrow({ where: { id } });
    assert.ok(signed.signedAt);
    assert.equal(signed.number, original.number);
    assert.deepEqual(signed.issuedAt, original.issuedAt);
    assert.equal(await prisma.deliveryNote.count({ where: { companyId } }), 1);
    assert.equal(await prisma.documentMailJob.count({ where: { companyId, recipients: "" } }), 2);
    const reset = { ...provision, password: randomUUID() };
    assert.equal((await http(adminApi, adminCookie, reset)).status, 200);
    assert.equal((await http(`${api}/notes`, phone)).status, 401);
    const newPhone = await login(`${api}/session`, { username, password: reset.password });
    assert.equal((await http(adminApi, adminCookie, { action: "disable" })).status, 200);
    assert.equal((await http(`${api}/notes`, newPhone)).status, 401);
    console.log("Mobile delivery smoke passed");
  } finally {
    await prisma.company.delete({ where: { id: companyId } });
    await rm(`storage/pdf/${companyId}`, { recursive: true, force: true });
  }
}

smoke().catch((err) => { console.error(err); process.exitCode = 1; }).finally(() => prisma.$disconnect());
