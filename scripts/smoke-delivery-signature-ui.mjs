// Run against an isolated local Next server: node scripts/smoke-delivery-signature-ui.mjs
// Optional workshop test: UI_TEST_ORDER_ID (locked, no issuance), UI_TEST_USER,
// UI_TEST_PASS (local seed). Only the login and read/preview routes are real.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { PDFDocument } from "pdf-lib";

const baseURL = "http://localhost:3003";
const browser = await chromium.launch();
const doc = await PDFDocument.create();
doc.addPage().drawText("Otpremnica za pregled");
doc.addPage().drawText("Druga stranica");
const pdf = Buffer.from(await doc.save());
const version = "a".repeat(64);
const pad = (page) => page.locator("dialog canvas[aria-labelledby=signature-label]");
const save = (page) => page.getByRole("button", { name: "Spremi potpis" });
const unsignedIssue = (page) => page.getByRole("button", { name: "Izdaj bez potpisa", exact: true });
const btn = (page, name) => page.getByRole("button", { name, exact: true });
async function assertNoAcceptanceCheckbox(page) {
  assert.equal(await page.getByRole("checkbox", { name: "Potvrđujem preuzimanje navedenih stavki." }).count(), 0);
  assert.equal(await page.getByText("Potvrđujem preuzimanje navedenih stavki.").count(), 0);
}

async function draw(page, input) {
  await pad(page).scrollIntoViewIfNeeded();
  const box = await pad(page).boundingBox();
  const coords = [[.12,.67],[.27,.23],[.23,.68],[.42,.33],[.35,.67],[.52,.4],[.58,.6],[.79,.48]];
  const points = coords.map(([x, y]) => ({ x: box.x + x * box.width, y: box.y + y * box.height }));
  const session = await page.context().newCDPSession(page);
  if (input === "touch") {
    for (const [index, point] of points.entries()) {
      await session.send("Input.dispatchTouchEvent", {
        type: index ? "touchMove" : "touchStart", touchPoints: [point],
      });
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    for (const [index, point] of points.entries()) {
      await session.send("Input.dispatchMouseEvent", {
        type: index ? "mouseMoved" : "mousePressed", ...point,
        pointerType: input, button: "left", buttons: 1, clickCount: 1,
      });
    }
    await session.send("Input.dispatchMouseEvent", {
      type: "mouseReleased", ...points.at(-1), button: "left", pointerType: input,
    });
  }
  await session.detach();
}

async function mobile() {
  const page = await browser.newPage({
    baseURL, isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 },
  });
  const requests = [];
  const unexpected = [];
  let hasVersion = false;
  let worker = false;
  page.on("response", (response) => {
    if (response.url().startsWith(`${baseURL}/_next/`) && response.url().includes("pdf.worker") && response.ok()) worker = true;
  });
  await page.route("**/api/**", (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (pathname === "/api/mob-otpr/notes") {
      return route.fulfill({ json: {
        kind: "locked", note: { id: "test", number: "01-270001", signed: false },
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      } });
    }
    if (pathname !== "/api/mob-otpr/notes/test") {
      unexpected.push(pathname);
      return route.abort();
    }
    if (req.method() === "GET") {
      return route.fulfill({ body: pdf, contentType: "application/pdf", headers: hasVersion ? { "X-Delivery-Version": version } : {} });
    }
    requests.push(req.postDataJSON());
    if (requests.length === 1) return route.abort();
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto("/mob-otpr");
  await btn(page, "Pregledaj i potpiši").click();
  await page.locator("dialog [role=alert]").waitFor();
  assert(await save(page).isDisabled(), "no version, no signing");
  hasVersion = true;
  await btn(page, "Ponovno učitaj").click();
  await page.getByText("Otpremnica za pregled", { exact: true }).waitFor({ state: "attached" });
  assert(worker, "PDF worker must be bundled locally");
  await btn(page, "Sljedeća stranica").click();
  await page.getByText("Druga stranica", { exact: true }).waitFor({ state: "attached" });
  await btn(page, "Povećaj prikaz").click();
  assert.equal(await page.locator("dialog").evaluate((d) => d.scrollWidth <= d.clientWidth), true);
  await assertNoAcceptanceCheckbox(page);
  assert.equal(await unsignedIssue(page).count(), 0, "mobile signing is not an issue flow");
  assert(await save(page).isDisabled());
  await pad(page).tap();
  assert(await save(page).isDisabled(), "dot");
  await draw(page, "touch");
  assert(await save(page).isEnabled());
  const bitmap = await pad(page).evaluate((canvas) => canvas.toDataURL());
  await page.setViewportSize({ width: 844, height: 390 });
  assert.equal(await pad(page).evaluate((canvas) => canvas.toDataURL()), bitmap);
  await btn(page, "Obriši potpis").click();
  assert(await save(page).isDisabled());
  await btn(page, "Odustani").click();
  assert.equal(requests.length, 0);
  await btn(page, "Pregledaj i potpiši").click();
  await assertNoAcceptanceCheckbox(page);
  assert(await save(page).isDisabled(), "cancel discards signature");
  await pad(page).scrollIntoViewIfNeeded();
  const { x, y } = await pad(page).boundingBox();
  await page.mouse.move(x + 20, y + 20);
  await page.mouse.down();
  await page.mouse.move(x + 120, y + 60);
  await pad(page).dispatchEvent("pointercancel", { pointerId: 1 });
  await page.mouse.up();
  assert(await save(page).isDisabled(), "interrupted stroke");
  await draw(page, "pen");
  await save(page).click();
  await page.locator("dialog [role=alert]").waitFor();
  await save(page).evaluate((button) => { button.click(); button.click(); });
  await page.getByText("Otpremnica je potpisana.").waitFor();
  assert.equal(requests.length, 2, "one failed request and one retry");
  assert.deepEqual(requests[0], requests[1]);
  assert.match(requests[0].signatureDataUrl, /^data:image\/png;base64,/);
  assert.equal(requests[0].version, version);
  assert.equal(requests[0].accepted, true);
  assert(!requests[0].signerName);
  assert.deepEqual(unexpected, [], "no workshop API on mobile");
  assert(!await page.evaluate(() => JSON.stringify(localStorage).includes("data:image/png")));
  await page.close();
  console.log("OK: mobile PDF, version, pages, touch/pen, rotation, cancel, clear, retry and single submit");
}

async function workshop(id) {
  const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 940 } });
  const login = await page.request.post("/api/auth/login", {
    form: { username: process.env.UI_TEST_USER, password: process.env.UI_TEST_PASS },
    headers: { Origin: baseURL, Accept: "application/json" },
  });
  assert(login.ok(), `Local fixture login: ${login.status()}`);
  const submitted = [];
  const base = `/api/work-orders/${id}`;
  const menu = btn(page, "Dokumenti");
  const issue = btn(page, "Izdaj otpremnicu");
  const unsigned = unsignedIssue(page);
  const signExisting = btn(page, "Potpiši");
  let mocked = false;
  let changed = false;
  let issueSuccess = false;
  let previewVersion;
  const signedAt = "2027-01-04T23:30:00.000Z";
  const active = { id: "note", number: "01-270002", issuedAtLabel: "02.01.2027.", signedAt, hasPdf: true, superseded: false };
  const signPath = `${base}/delivery-notes/${active.id}/sign`;
  let canSign = false;
  let statusId = active.id;
  let signVersion = version;
  let signAttempts = 0;
  const pdfPath = `/work-orders/${id}/delivery-note/pdf?note=${active.id}`;
  await page.context().route(`**${pdfPath}`, (route) => route.fulfill({ body: pdf, contentType: "application/pdf" }));
  await page.context().route("**/api/**", async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() !== "GET") {
      submitted.push({ pathname, body: req.postDataJSON() });
      if (issueSuccess && pathname === `${base}/delivery-notes/issue`) {
        active.signedAt = req.postData() ? signedAt : null;
        mocked = true;
        changed = false;
        canSign = !active.signedAt;
        return route.fulfill({ json: { ok: true, deliveryNoteId: active.id, signedAt: active.signedAt } });
      }
      if (pathname === signPath) {
        signAttempts++;
        if (signAttempts === 1) return route.fulfill({ status: 409, json: { error: "Pregled više nije aktualan." } });
        if (signAttempts === 2) return route.abort();
        active.signedAt = signedAt;
        canSign = false;
        return route.fulfill({ json: { ok: true, deliveryNoteId: active.id, number: active.number, signedAt } });
      }
      return route.fulfill({ status: 409, json: { error: "Sadržaj se promijenio." } });
    }
    if (pathname === signPath) {
      return route.fulfill({ body: pdf, contentType: "application/pdf", headers: { "X-Delivery-Version": signVersion } });
    }
    if (mocked && pathname === `${base}/register/issues`) {
      return route.fulfill({ json: {
        locked: true, hasActiveDeliveryNote: true, canReissueDeliveryNote: changed,
        deliveryNotes: [active, { ...active, id: "older", number: "01-270001", issuedAtLabel: "01.01.2027.", signedAt: null, superseded: true }],
        registerIssues: [{ id: "register", version: 2, hasPdf: true }],
      } });
    }
    if (mocked && pathname === `${base}/delivery-notes/status`) {
      return route.fulfill({ json: { canIssue: false, canReissue: changed, canSign, active: { ...active, id: statusId } } });
    }
    if (mocked && pathname === `${base}/document-mail`) {
      const common = { kind: "delivery-note", at: new Date().toISOString(), recipients: ["test@example.invalid"] };
      return route.fulfill({ json: { documents: [
        ...(active.signedAt ? [{ ...common, documentId: "note", status: "SENT" }] : []),
        { ...common, documentId: "older", status: "FAILED", error: "Provjerite adresu." },
        { ...common, kind: "register", documentId: "register", status: "PENDING" },
      ] } });
    }
    if (pathname === `${base}/delivery-notes/preview`) {
      const response = await route.fetch();
      previewVersion = response.headers()["x-delivery-version"];
      return route.fulfill({ response });
    }
    return route.continue();
  });
  await page.goto(`/work-orders/${id}`);
  await menu.click();
  assert.equal(await btn(page, "Izdaj otpremnicu s potpisom").count(), 0);
  assert.equal(await btn(page, "Izdaj otpremnicu bez potpisa").count(), 0);
  await issue.click();
  await assertNoAcceptanceCheckbox(page);
  await unsigned.waitFor();
  await page.getByLabel(/Ime i prezime primatelja/).fill("  Test Primatelj  ");
  await draw(page, "mouse");
  assert(await save(page).isEnabled());
  if (process.env.UI_TEST_CAPTURE) {
    const path = process.env.UI_TEST_CAPTURE;
    await page.locator("dialog").screenshot({ path: `${path}-desktop.png` });
    await page.setViewportSize({ width: 430, height: 932 });
    await save(page).scrollIntoViewIfNeeded();
    await page.locator("dialog").screenshot({ path: `${path}-narrow.png` });
    await page.setViewportSize({ width: 1440, height: 940 });
  }
  await save(page).click();
  await page.getByText(/Sadržaj se promijenio/).waitFor();
  assert(await save(page).isDisabled(), "stale preview cannot be resubmitted");
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].pathname, `${base}/delivery-notes/issue`);
  assert.equal(submitted[0].body.signerName, "Test Primatelj");
  assert.equal(submitted[0].body.version, previewVersion);
  await btn(page, "Odustani").click();
  mocked = true;
  await menu.click();
  await page.getByRole("button", { name: /E-pošta: Otpremnica 01-270002 — Poslužitelj je prihvatio/ }).waitFor();
  assert(!await issue.count(), "new register alone is not a replacement");
  await page.getByRole("button", { name: /E-pošta: Otpremnica 01-270001 — Slanje nije uspjelo/ }).click();
  await page.getByText("Provjerite adresu.").waitFor();
  assert.match(await page.locator("dialog").innerText(), /test@example.invalid/);
  await btn(page, "Zatvori").click();
  changed = true;
  await menu.click();
  await page.getByText("Novo izdanje zamijenit će postojeću otpremnicu.").waitFor();
  await issue.click();
  await page.getByText("Zamijeni otpremnicu").waitFor();
  await btn(page, "Odustani").click();
  assert.equal(submitted.length, 1, "no issue or email on cancel");
  mocked = false;
  issueSuccess = true;
  await menu.click();
  // Headless Chromium may download the PDF rather than commit a navigation.
  const pdfRequest = () => page.context().waitForEvent("request", (req) => req.url() === baseURL + pdfPath);
  const inPopup = pdfRequest();
  const popup = page.waitForEvent("popup");
  await issue.click();
  await unsigned.click();
  const tab = await popup;
  assert((await inPopup).frame().page() === tab);
  assert.equal(submitted.at(-1).body, null, "unsigned request has no signature");
  await tab.close();
  // No manual menu reopen or page reload after issuing without a signature.
  await signExisting.waitFor();
  assert.equal(await signExisting.count(), 1, "only the active note may be signed");
  await page.getByRole("button", { name: /E-pošta: Otpremnica 01-270002 — Nije poslano/ }).waitFor();
  await signExisting.click();
  await page.getByText("Otpremnica za pregled", { exact: true }).waitFor({ state: "attached" });
  await assertNoAcceptanceCheckbox(page);
  assert.equal(await unsigned.count(), 0, "existing signature cannot issue unsigned");
  await draw(page, "mouse");
  await save(page).click();
  await page.getByText(/Pregled više nije aktualan/).waitFor();
  assert(await save(page).isDisabled(), "no retries on a stale original");
  assert.equal(submitted.at(-1).pathname, signPath);
  assert.equal(submitted.at(-1).body.version, version);
  canSign = false;
  await btn(page, "Odustani").click();
  const originalPdf = btn(page, "Otvori PDF otpremnice 01-270002");
  await originalPdf.waitFor();
  assert.equal(await signExisting.count(), 0, "unsigned is not sufficient without canSign");
  await menu.click();
  canSign = true;
  statusId = "other-note";
  await menu.click();
  await originalPdf.waitFor();
  assert.equal(await signExisting.count(), 0, "mixed register/status snapshots fail closed");
  await menu.click();
  statusId = active.id;
  signVersion = "b".repeat(64);
  await menu.click();
  await signExisting.click();
  await assertNoAcceptanceCheckbox(page);
  assert(await save(page).isDisabled(), "new preview must not retain ink");
  await draw(page, "mouse");
  await save(page).click();
  await page.getByText(/Nema potvrde o potpisu/).waitFor();
  const signedPdf = pdfRequest();
  const signedPopup = page.waitForEvent("popup");
  await save(page).evaluate((button) => { button.click(); button.click(); });
  const signedTab = await signedPopup;
  assert((await signedPdf).frame().page() === signedTab);
  await signedTab.close();
  assert.equal(submitted.length, 5);
  assert.deepEqual(submitted.slice(2).map((request) => request.pathname), [signPath, signPath, signPath]);
  assert.deepEqual(submitted[3].body, submitted[4].body);
  assert.equal(submitted[4].body.version, signVersion);
  assert.equal(submitted[4].body.accepted, true);
  assert.match(submitted[4].body.signatureDataUrl, /^data:image\/png;base64,/);
  await page.getByText("Potpisana 05.01.2027.").waitFor();
  await page.getByText("Izdana 02.01.2027.", { exact: true }).waitFor();
  await page.getByRole("button", { name: /E-pošta: Otpremnica 01-270002 — Poslužitelj je prihvatio/ }).waitFor();
  assert.equal(await signExisting.count(), 0, "signed note cannot be signed again");
  await menu.click();
  mocked = false;
  await menu.click();
  await issue.click();
  await assertNoAcceptanceCheckbox(page);
  await draw(page, "mouse");
  await page.evaluate(() => { window.open = () => null; });
  const inPlace = pdfRequest();
  await save(page).click();
  assert((await inPlace).frame().page() === page);
  assert.equal(submitted.length, 6);
  assert.equal(submitted.at(-1).pathname, `${base}/delivery-notes/issue`);
  assert.equal(submitted.at(-1).body.version, previewVersion);
  console.log("OK: workshop issue, existing signature, eligibility, stale/retry, mail refresh, replacement confirmation, PDF tab/fallback");
}

try {
  await mobile();
  if (process.env.UI_TEST_ORDER_ID) await workshop(process.env.UI_TEST_ORDER_ID);
} finally {
  await browser.close();
}
