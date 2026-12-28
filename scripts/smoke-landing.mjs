// Run against a local Next server: node scripts/smoke-landing.mjs [base URL]
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const baseURL = process.argv[2] ?? "http://localhost:3000";
const errors = [];

async function checkIntro(page) {
  const hero = page.locator("[data-intro]");
  const pair = hero.getByRole("img", { name: /Skice aparata/ });
  const heading = hero.locator("h1");
  const replay = hero.getByRole("button", { name: "Ponovi uvod" });
  const skip = hero.getByRole("button", { name: "Preskoči uvod" });
  if (await skip.isVisible()) await skip.click();
  await replay.click();
  // Seek all animation layers together, without waiting on the speed of the machine.
  await hero.evaluate((el) => {
    for (const animation of el.getAnimations({ subtree: true })) {
      animation.pause();
      animation.currentTime = 3100;
    }
  });
  assert.ok(await heading.isHidden());
  const centre = await pair.boundingBox();
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  assert.ok(Math.abs(centre.x + centre.width / 2 - width / 2) < 2);
  assert.ok(await pair.evaluate((el) => {
    const needle = el.querySelector('circle[cx="145"][r="2.5"]').previousElementSibling;
    const matrix = needle.getScreenCTM();
    const tip = needle.getPointAtLength(needle.getTotalLength() / 2 - 1.6).matrixTransform(matrix);
    const pivot = new DOMPoint(145, 150).matrixTransform(matrix);
    return Math.abs(tip.x - pivot.x) < 1 && tip.y < pivot.y;
  }));
  await skip.click();
  const final = await pair.boundingBox();
  assert.ok(Math.abs(centre.width / final.width - 1.5) < .01);
  assert.ok(await heading.isVisible());
  await page.reload();
  await page.locator('[data-intro="brief"], [data-intro="done"]').waitFor({ timeout: 4000 });
  await replay.waitFor();
}

async function checkScroll(page, workshop) {
  const section = await workshop.boundingBox();
  const panel = workshop.locator('[data-pinned="true"]');
  await panel.waitFor();
  const stride = (section.height - (await panel.boundingBox()).height) / 3;
  const headerHeight = (await page.locator("header").boundingBox()).height;
  const top = section.y + await page.evaluate(() => scrollY) - headerHeight;
  const steps = ["Primka", "Servis", "Upisnik", "Otpremnica"];
  for (const i of [0, 1, 2, 3, 2, 1, 0]) {
    await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), top + stride * i);
    await workshop.getByRole("button", { name: steps[i], exact: true, pressed: true }).waitFor();
    assert.ok(Math.abs((await panel.boundingBox()).y - headerHeight) < 2);
  }
  await workshop.getByRole("button", { name: "Samo ručno" }).click();
  await workshop.getByRole("button", { name: "Prati pomicanje" }).click();
  await panel.waitFor();
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
}

async function checkLanding(width, reducedMotion) {
  const page = await browser.newPage({ baseURL, viewport: { width, height: 900 }, reducedMotion });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /hydrat/i.test(message.text())) errors.push(message.text());
  });
  const button = (name, scope = page) => scope.getByRole("button", { name, exact: true });
  const workshop = page.locator("#kako-radi");
  const portal = page.locator("#portal");
  const comparison = page.locator("#znacajke");
  const dialog = page.getByRole("dialog");
  const noOverflow = async () => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Overflow at ${width}px`);
  };

  const response = await page.goto("/");
  assert.equal(response.status(), 200);
  assert.equal((await page.title()).match(/VatroLog/g)?.length, 1);
  assert.ok(await page.locator('meta[name="description"]').getAttribute("content"));
  assert.equal(new URL(await page.locator('link[rel="canonical"]').getAttribute("href")).pathname, "/");
  assert.equal(await page.locator('meta[property="og:locale"]').getAttribute("content"), "hr_HR");
  assert.deepEqual(await page.locator('a[href^="#"]').evaluateAll((links) =>
    links.filter((link) => !document.getElementById(link.hash.slice(1))).map((link) => link.hash)
  ), []);
  await button("U redu, razumijem").click();
  await page.evaluate(() => document.fonts.ready);
  await noOverflow();
  assert.equal(await page.locator("header a[href='/login']").count(), 1);
  assert.equal(await page.locator("h1").count(), 1);
  assert.ok(await portal.locator("a[href='/korisnik/login']").isVisible());
  if (width <= 1000) {
    await button("Otvori izbornik").click();
    await page.getByRole("link", { name: "Kako radi" }).waitFor();
    await page.keyboard.press("Escape");
    await button("Otvori izbornik").waitFor();
  }
  if (reducedMotion === "reduce") {
    assert.ok(await button("Ponovi uvod").isHidden());
    assert.ok(await button("Preskoči uvod").isHidden());
    assert.ok(await button("Ponovi prikaz").isHidden());
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), "auto");
  } else {
    await checkIntro(page);
    if (width >= 1024) await checkScroll(page, workshop);
  }
  assert.ok(await page.locator("main a[href='/register']").first().isVisible());

  await button("Isprobaj QR za PASTOR TVA P9+").click();
  const record = page.getByRole("region", { name: "PASTOR TVA P9+" });
  await record.waitFor();
  for (const value of ["Adriatic Hotel", "066825", "247524220", "Recepcija", "09/2027"]) {
    assert.ok((await record.innerText()).includes(value), value);
  }
  await button("Zatvori podatke").click();
  await button("Isprobaj QR za KLALEDA CO₂-5").click();
  await button("Pogledaj primku").click();
  const heights = [];
  for (const step of ["Primka", "Servis", "Upisnik", "Otpremnica"]) {
    await button(step, workshop).click();
    await noOverflow();
    heights.push((await workshop.boundingBox()).height);
    if (step === "Servis") {
      assert.equal(await workshop.locator("select").inputValue(), "1");
      await button("Povećaj obrazac").click();
      await button("Ivan", dialog).click();
    } else {
      await button(`Otvori cijeli dokument: ${step}`).click();
      const svg = dialog.getByRole("img");
      await svg.waitFor();
      const landscape = await svg.evaluate((el) => el.viewBox.baseVal.width > el.viewBox.baseVal.height);
      assert.equal(landscape, step === "Upisnik");
      if (step === "Upisnik") assert.match(await svg.textContent(), /247524220.*247524227.*Ivan/s);
      if (step === "Otpremnica") assert.match(await svg.textContent(), /IZVRŠENE USLUGE.*UGRAĐENI DIJELOVI.*SERVISNE NALJEPNICE/s);
      await button("Uvećaj", dialog).click();
      await button("Prilagodi širini", dialog).waitFor();
    }
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  }
  assert.ok(Math.max(...heights) - Math.min(...heights) < 2, `Step heights: ${heights}`);
  await button("Što vidi kupac?", workshop).click();
  const map = portal.getByRole("group", { name: "Aparati na skici: Adriatic Hotel" });
  const phone = portal.getByRole("group", { name: "Primjer upisa na mobitelu" });
  const list = portal.locator("#hotel-list");
  const portalRequests = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/portal/")) portalRequests.push(request.url());
  });
  assert.match(await portal.innerText(), /najmanje jednom u tri mjeseca/i);
  assert.match(await portal.getByRole("link", { name: /Pravilnik/ }).getAttribute("href"), /narodne-novine\.nn\.hr/);
  assert.equal(await map.getByRole("button").count(), 8);
  assert.match(await phone.innerText(), /083149/); // same CO₂-5 as in the workshop
  await map.getByRole("button", { name: /Recepcija/ }).click();
  assert.match(await phone.innerText(), /066825/);
  await button("Skeniraj QR oznaku", phone).click();
  assert.ok(await button("Evidentiraj pregled", phone).isDisabled());
  await button("Bez nedostataka", phone).click();
  await button("Evidentiraj pregled", phone).click();
  await phone.getByText("Pregled evidentiran").waitFor();
  await button("Sljedeći aparat", phone).click();
  assert.match(await phone.innerText(), /083149/);
  await button("Popis svih aparata", portal).click();
  assert.equal(await list.getByRole("button").count(), 8);
  assert.equal(await list.getByRole("button", { name: /Hodnik/ }).count(), 2);
  assert.match(await list.innerText(), /Bez nedostataka/);
  await noOverflow();
  await list.getByRole("button", { name: /054215/ }).click();
  assert.match(await phone.innerText(), /054215/);
  await button("Skeniraj QR oznaku", phone).click();
  await button("Oštećena plomba", phone).click();
  await button("Evidentiraj pregled", phone).click();
  assert.match(await list.innerText(), /Oštećena plomba/);
  await button("Ponovi primjer", portal).click();
  assert.ok(await list.isHidden());
  assert.ok(await button("Skeniraj QR oznaku", phone).isVisible());
  assert.match(await phone.innerText(), /066825/);
  assert.deepEqual(portalRequests, []);
  for (const name of ["Prijem aparata", "Dokumenti", "Skladište", "Rokovi"]) {
    const tab = button(name, comparison);
    await tab.click();
    assert.equal(await tab.getAttribute("aria-pressed"), "true");
    assert.equal(await comparison.locator("svg[data-automated]").count(), 2);
    await noOverflow();
  }
  if (reducedMotion !== "reduce") await button("Ponovi prikaz").click();
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await page.waitForSelector('header a[href="#kontakt"][aria-current="location"]', { state: "attached" });
  assert.ok(await page.locator(".vl-progress").evaluate((bar) => bar.getBoundingClientRect().width >= innerWidth - 20));
  await noOverflow();
  await page.close();
  console.log(`OK: ${width}px (${reducedMotion})`);
}

try {
  await checkLanding(1440, "no-preference");
  await checkLanding(1024, "no-preference");
  await checkLanding(740, "reduce");
  await checkLanding(390, "no-preference");
  await checkLanding(390, "reduce");
  await checkLanding(320, "reduce");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
