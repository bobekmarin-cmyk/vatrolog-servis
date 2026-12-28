// Run against a local Next server: node scripts/smoke-landing.mjs [base URL]
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const baseURL = process.argv[2] ?? "http://localhost:3000";
const errors = [];

async function checkLanding(width, reducedMotion) {
  const page = await browser.newPage({ baseURL, viewport: { width, height: 900 }, reducedMotion });
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name, scope = page) => scope.getByRole("button", { name, exact: true });
  const workshop = page.locator("#kako-radi");
  const portal = page.locator("#portal");
  const dialog = page.getByRole("dialog");
  const noOverflow = async () => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Overflow at ${width}px`);
  };

  const response = await page.goto("/");
  assert.equal(response.status(), 200);
  await button("U redu, razumijem").click();
  await page.evaluate(() => document.fonts.ready);
  await noOverflow();
  assert.equal(await page.locator("header a[href='/login']").count(), 1);
  assert.equal(await page.locator("h1").count(), 1);
  assert.ok(await page.locator("main a[href='/register']").first().isVisible());
  assert.ok(await portal.locator("a[href='/korisnik/login']").isVisible());
  if (width < 900) {
    await button("Otvori izbornik").click();
    await page.getByRole("link", { name: "Kako radi" }).waitFor();
    await page.keyboard.press("Escape");
    await button("Otvori izbornik").waitFor();
  }
  if (reducedMotion === "reduce") {
    assert.ok(await button("Ponovi uvod").isHidden());
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), "auto");
  } else {
    await button("Ponovi uvod").click();
  }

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
  await button("Aparati", portal).click();
  await portal.locator("select").selectOption("Recepcija");
  await portal.getByRole("button", { name: /PASTOR TVA P9\+/ }).click();
  await button("Redovni pregled", portal).click();
  await button("Evidentiraj demo pregled", portal).click();
  await button("Poništi demo pregled", portal).click();
  await button("Dokumenti", portal).click();
  await portal.getByRole("button", { name: /Upisnik/ }).click();
  await button("Zatvori prikaz", dialog).click();
  await noOverflow();
  await page.close();
  console.log(`OK: ${width}px (${reducedMotion})`);
}

try {
  await checkLanding(1440, "no-preference");
  await checkLanding(390, "reduce");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
