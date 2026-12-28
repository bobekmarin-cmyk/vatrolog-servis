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
  const mobile = page.viewportSize().width < 720;
  assert.equal(await heading.isVisible(), mobile);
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
  assert.ok(Math.abs(centre.width / final.width - (mobile ? 1 : 1.5)) < .01);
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

async function checkMobile(page, portal, comparison) {
  const dialog = page.getByRole("dialog");
  const button = (name, scope = page) => scope.getByRole("button", { name, exact: true });
  assert.ok(await portal.getByRole("group", { name: /Aparati na skici/ }).isHidden());
  await portal.evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
  await page.locator(".vl-trial-dock a[href='/register']").waitFor();
  await button("Isprobaj upis pregleda", portal).click();
  await dialog.getByRole("button", { name: /Promijeni aparat: Server soba/ }).click();
  assert.equal(await dialog.getByRole("button", { name: /Hodnik/ }).count(), 2);
  await dialog.getByRole("button", { name: /054215/ }).click();
  assert.ok(await button("Evidentiraj pregled", dialog).isDisabled());
  await button("Oštećena plomba", dialog).click();
  await button("Evidentiraj pregled", dialog).click();
  await dialog.getByText("Pregled evidentiran").waitFor();
  await button("Gotovo", dialog).click();
  await button("Isprobaj upis pregleda", portal).click();
  await dialog.getByText("Hodnik · Oštećena plomba").waitFor();
  await button("Ponovi primjer", dialog).click();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await comparison.getByRole("row").count(), 5);
  assert.equal(await comparison.getByRole("button").count(), 0);
  await button("Sve mogućnosti").click();
  await page.getByText("Kupci, odjeli i lokacije").waitFor();
  await button("Prikaži manje").click();
  const faq = page.locator("#faq");
  assert.equal(await faq.locator("details:visible").count(), 3);
  await button("Sva pitanja (7)", faq).click();
  assert.equal(await faq.locator("details:visible").count(), 7);
  await button("Prikaži manje", faq).click();
  await page.locator("#cijene summary").click();
  await page.locator("#cijene details[open]").waitFor();
  await page.locator(".vl-trial-dock").waitFor({ state: "hidden" });
}

async function checkLanding(width, reducedMotion) {
  const mobile = width < 720;
  const page = await browser.newPage({ baseURL, viewport: { width, height: 900 }, reducedMotion, hasTouch: mobile });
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
  if (mobile) {
    // Swipe across the document itself; this should not open its zoom dialog.
    const target = workshop.getByRole("button", { name: /Otvori cijeli dokument: Primka/ });
    await target.evaluate((el) => {
      const point = (clientX) => new Touch({ identifier: 1, target: el, clientX, clientY: 100 });
      el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [point(240)] }));
      el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, changedTouches: [point(60)] }));
    });
    await workshop.getByRole("button", { name: "Servis", pressed: true, exact: true }).waitFor();
    await button("Prethodni korak", workshop).click();
  }
  const heights = [];
  const frames = [];
  const windows = [];
  for (const step of ["Primka", "Servis", "Upisnik", "Otpremnica"]) {
    await button(step, workshop).click();
    // A click during the clipping animation can make the browser scroll a
    // partially hidden field into view, advancing the scroll-driven workshop.
    await workshop.locator("[data-visible]").evaluate((frame) =>
      Promise.all(frame.getAnimations({ subtree: true }).map((animation) => animation.finished))
    );
    assert.equal(await button(step, workshop).getAttribute("aria-pressed"), "true");
    await noOverflow();
    heights.push((await workshop.boundingBox()).height);
    const heading = workshop.locator('svg[role="img"]').filter({ hasText: "Moj Servis d.o.o." });
    frames.push(await heading.evaluate((svg) => {
      const preview = svg.closest("[data-visible]");
      const labels = ["Moj Servis d.o.o.", "VatroLog", "Adriatic Hotel"];
      return [preview.offsetWidth, preview.offsetHeight, ...labels.map((name) => {
        const text = Array.from(svg.querySelectorAll("text")).find((node) => node.textContent.trim() === name);
        const style = getComputedStyle(text);
        const bounds = text.getBoundingClientRect();
        const box = svg.getBoundingClientRect();
        if (bounds.right > box.right + 1 || bounds.top < box.top) throw new Error(`Clipped ${name}`);
        return [style.fontFamily, style.fontSize, Math.round(bounds.height), Math.round(bounds.top - box.top)];
      })];
    }));
    if (step === "Servis") {
      assert.equal(await workshop.locator("select").inputValue(), "1");
      if (!mobile) {
        await button("Ne", workshop).click();
        assert.equal(await button("Ne", workshop).getAttribute("aria-pressed"), "true");
      }
      await button("Povećaj obrazac").click();
      assert.equal(await button(mobile ? "Da" : "Ne", dialog).getAttribute("aria-pressed"), "true");
      await button("Ne", dialog).click();
      await dialog.locator("select").selectOption("0");
      await button("Da", dialog).click();
      await dialog.locator("select").selectOption("1");
      assert.equal(await button("Ne", dialog).getAttribute("aria-pressed"), "true");
      await button("Ivan", dialog).click();
    } else {
      await button(`Otvori cijeli dokument: ${step}`).click();
      const svg = dialog.getByRole("img");
      await svg.waitFor();
      const landscape = await svg.evaluate((el) => el.viewBox.baseVal.width > el.viewBox.baseVal.height);
      assert.equal(landscape, step === "Upisnik");
      if (step === "Upisnik") assert.match(await svg.textContent(), /DA247524220.*NE247524221.*247524227.*Ivan/s);
      if (step === "Otpremnica") {
        assert.match(await svg.textContent(), /IZVRŠENE USLUGE.*Unutarnji pregled P9\+1 kom.*UGRAĐENI DIJELOVI.*SERVISNE NALJEPNICE/s);
        assert.doesNotMatch(await svg.textContent(), /Unutarnji pregled CO₂-5/);
      }
      await button("Uvećaj", dialog).click();
      await button("Prilagodi širini", dialog).waitFor();
    }
    const box = await dialog.boundingBox();
    windows.push([box.width, box.height]);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  }
  assert.ok(Math.max(...heights) - Math.min(...heights) < 2, `Step heights: ${heights}`);
  for (const frame of frames) assert.deepEqual(frame, frames[0]);
  for (const size of windows) assert.deepEqual(size, windows[0]);
  if (!mobile) await button("Što vidi kupac?", workshop).click();
  const portalRequests = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/portal/")) portalRequests.push(request.url());
  });
  assert.match(await portal.innerText(), /najmanje jednom u tri mjeseca/i);
  assert.match(await portal.getByRole("link", { name: /Pravilnik/ }).getAttribute("href"), /narodne-novine\.nn\.hr/);
  if (mobile) {
    await checkMobile(page, portal, comparison);
  } else {
    await checkDesktop(portal, comparison, button, noOverflow, reducedMotion);
  }
  assert.deepEqual(portalRequests, []);
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await page.waitForSelector('header a[href="#kontakt"][aria-current="location"]', { state: "attached" });
  assert.ok(await page.locator(".vl-progress").evaluate((bar) => bar.getBoundingClientRect().width >= innerWidth - 20));
  await noOverflow();
  await page.close();
  console.log(`OK: ${width}px (${reducedMotion})`);
}

async function checkDesktop(portal, comparison, button, noOverflow, reducedMotion) {
  const map = portal.getByRole("group", { name: "Aparati na skici: Adriatic Hotel" });
  const entrance = portal.locator("[data-play]");
  const centerHotel = () => entrance.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  if (reducedMotion !== "reduce") {
    await portal.page().evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await portal.locator('[data-play="wait"]').waitFor();
    // Scrolling past the first edge must not consume the entrance.
    await entrance.evaluate(async el => {
      const box = el.getBoundingClientRect();
      scrollBy({ top: box.top - innerHeight + box.height * .2, behavior: "instant" });
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    assert.equal(await entrance.getAttribute("data-play"), "wait");
    await centerHotel();
    await portal.locator('[data-play="in"]').waitFor();
    await portal.page().evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await portal.locator('[data-play="wait"]').waitFor();
    await centerHotel();
    await portal.locator('[data-play="in"]').waitFor();
    await portal.page().evaluate(() => scrollBy({ top: 60, behavior: "instant" }));
    assert.equal(await entrance.getAttribute("data-play"), "in");
  } else {
    await centerHotel();
  }
  await portal.locator('[data-play="done"]').waitFor();
  const phone = portal.getByRole("group", { name: "Primjer upisa na mobitelu" });
  const list = portal.locator("#hotel-list");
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
  if (reducedMotion !== "reduce") {
    await portal.locator('[data-play="in"]').waitFor();
    const firstRun = await map.elementHandle();
    await button("Ponovi primjer", portal).click();
    assert.ok(await firstRun.evaluate(el => !el.isConnected));
    await portal.locator('[data-play="in"]').waitFor();
    assert.ok(await map.evaluate(el => el.getAnimations().length > 0));
    await portal.locator('[data-play="done"]').waitFor();
  } else {
    assert.equal(await entrance.getAttribute("data-play"), "done");
    assert.equal(await entrance.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
  }
  assert.ok(await button("Skeniraj QR oznaku", phone).isVisible());
  assert.match(await phone.innerText(), /066825/);
  const scene = comparison.locator("[data-entering]");
  if (reducedMotion !== "reduce") {
    const panel = comparison.locator('[data-pinned="true"]');
    await panel.waitFor();
    const section = await comparison.boundingBox();
    const stride = (section.height - (await panel.boundingBox()).height) / 3;
    const page = comparison.page();
    const headerHeight = (await page.locator("header").boundingBox()).height;
    const top = section.y + await page.evaluate(() => scrollY) - headerHeight;
    const steps = ["Prijem aparata", "Dokumenti", "Skladište", "Rokovi"];
    let headingY;
    for (const i of [0, 1, 2, 3, 2, 0]) {
      await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), top + stride * i);
      await comparison.getByRole("button", { name: steps[i], exact: true, pressed: true }).waitFor();
      assert.ok(Math.abs((await panel.boundingBox()).y - headerHeight) < 2);
      const y = (await comparison.getByRole("heading", { name: "Ručno" }).boundingBox()).y;
      headingY ??= y;
      assert.ok(Math.abs(y - headingY) < 2, "Comparison headings moved between steps");
    }
  }
  for (const name of ["Prijem aparata", "Dokumenti", "Skladište", "Rokovi"]) {
    const tab = button(name, comparison);
    await tab.click();
    assert.equal(await tab.getAttribute("aria-pressed"), "true");
    assert.equal(await scene.locator("[data-automated]").count(), 2);
    assert.equal(await comparison.locator('[aria-live] > [aria-hidden="false"]').count(), 1);
    if (reducedMotion === "reduce") {
      assert.equal(await comparison.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
    } else {
      // Seek the active drawing independently of the outgoing slide and scroll speed.
      const crossed = await scene.evaluate(el => {
        const svg = el.querySelector("svg");
        const transfers = svg.getAnimations({ subtree: true }).filter(a => a.effect.target.parentNode === svg);
        return transfers.some(a => {
          a.pause();
          const { delay, duration } = a.effect.getTiming();
          a.currentTime = delay + duration / 2;
          const { x, width } = a.effect.target.getBBox();
          const center = new DOMPoint(x + width / 2, 0).matrixTransform(a.effect.target.getCTM());
          return Math.abs(center.x - svg.clientWidth / 2) < 2;
        });
      });
      assert.ok(crossed, `Missing transfer between illustrations: ${name}`);
    }
    await noOverflow();
  }
  if (reducedMotion !== "reduce") {
    const last = await scene.elementHandle();
    await button("Ponovi prikaz").click();
    assert.ok(await last.evaluate(el => !el.isConnected));
    assert.equal(await button("Rokovi", comparison).getAttribute("aria-pressed"), "true");
  }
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
