// Lokalni Playwright, vlastiti preglednik. Ne koristi tuđi CDP ni postojeći localhost.
// SMOKE_BASE_URL=http://127.0.0.1:3025 node scripts/smoke-order-customer.js
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function run(page, viewportName) {
  const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:3025";
  const existing = { id: "local", name: "Ana Anić", shortName: null, oib: null, city: "Zagreb", address: null, category: "PERSON", categoryReviewRequired: false, kind: "customer" };
  const contactHit = { id: "contact", name: "Meta Room d.o.o.", shortName: null, oib: "12345678901", city: "Zagreb", address: null, category: "COMPANY", categoryReviewRequired: false, kind: "customer" };
  const manager = { id: "mgr", name: "Upravitelj Fixture d.o.o.", shortName: null, oib: "10000000000", city: "Zagreb", address: "Savska 1", category: "MANAGER", categoryReviewRequired: false, kind: "manager" };
  const company = { name: "Primjer d.o.o.", oib: "18928523252", street: "Ulica 2", city: "Zagreb", postalCode: "10000" };
  const missing = "00000000001";
  const leading = "00000000001";
  const buildings = Array.from({ length: 50 }, (_, i) => ({
    id: `b${i + 1}`,
    name: `Zgrada ${i + 1}`,
    address: `Ilica ${i + 1}`,
    city: "Zagreb",
    oib: i === 0 ? "10000000018" : null,
  }));
  const posted = [];
  let registryQueries = 0;
  let lookupQueries = 0;
  let publicQueries = 0;
  let pickerQueries = 0;
  page.setDefaultTimeout(10000);

  function buildingPage(pageNo) {
    const pageSize = 20;
    const start = (pageNo - 1) * pageSize;
    return {
      managerId: manager.id,
      managerName: manager.name,
      managerOib: manager.oib,
      total: 50,
      page: pageNo,
      pageSize,
      buildings: buildings.slice(start, start + pageSize),
    };
  }

  await page.route("**/*", async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    if (request.method() !== "GET") {
      if (pathname === "/api/work-orders/create") {
        const body = new Response(request.postDataBuffer(), { headers: { "content-type": request.headers()["content-type"] } });
        const form = await body.formData();
        posted.push(Object.fromEntries([...form.keys()].map((key) => [key, form.get(key)])));
      } else {
        posted.push({ unexpected: pathname });
      }
      return route.fulfill({ status: 400, json: { error: "Test" } });
    }
    if (pathname === "/api/customers/picker-search") {
      pickerQueries++;
      const term = searchParams.get("q") || "";
      const oib = searchParams.get("oib") || "";
      const pageNo = Number(searchParams.get("buildingPage") || 1);
      if (term === "Greška") return route.abort();
      if (term === "Sporo") await new Promise((resolve) => setTimeout(resolve, 800));
      if (oib === manager.oib || term === manager.name) {
        return route.fulfill({ json: { items: [manager], buildingGroups: [buildingPage(pageNo)] } });
      }
      if (term.toLocaleLowerCase("hr").includes("kontakt")) {
        return route.fulfill({ json: { items: [contactHit], buildingGroups: [] } });
      }
      const hit = Boolean(term) && existing.name.toLocaleLowerCase("hr").includes(term.toLocaleLowerCase("hr"));
      return route.fulfill({ json: { items: hit ? [existing] : [], buildingGroups: [] } });
    }
    if (pathname === "/api/customers/search") {
      throw new Error("Birač ne smije zvati široku /api/customers/search");
    }
    if (pathname === "/api/customers/registry-search") {
      registryQueries++;
      return route.fulfill({ json: { items: [company] } });
    }
    if (pathname === "/api/customers/public-registers") {
      publicQueries++;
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
      lookupQueries++;
      return route.fulfill(searchParams.get("oib") === missing
        ? { status: 404, json: { code: "SUBJECT_NOT_FOUND" } }
        : { json: company });
    }
    if (pathname.endsWith("/departments/list")) {
      if (pathname.includes("/mgr/")) return route.fulfill({ json: { items: [] } });
      return route.fulfill({ json: { items: [{ id: "north", name: "Sjever" }] } });
    }
    if (pathname.startsWith("/api/buildings/")) {
      const buildingId = pathname.split("/").pop();
      const building = buildings.find((item) => item.id === buildingId) ?? buildings[46];
      return route.fulfill({
        json: {
          building: { id: building.id, name: building.name, address: building.address, city: building.city, oib: building.oib },
          manager: { id: manager.id, name: manager.name, shortName: manager.shortName, oib: manager.oib },
          buildingInvoiceTo: "MANAGER",
          suggestedInvoiceTo: "MANAGER",
          suggestedInvoiceSource: "BUILDING",
        },
      });
    }
    return route.continue();
  });

  const button = (name) => page.getByRole("button", { name, exact: true });
  const dialog = () => page.getByRole("dialog");
  const input = (key) => page.locator(`#newCustomer${key}`);
  const name = input("Name");
  const save = page.locator('button[form="work-order-form"]');
  const confirm = button("Potvrdi kupca");
  const newCustomer = button("Novi kupac");
  const openNew = async () => {
    await newCustomer.click();
    await dialog().waitFor();
    assert.equal(await dialog().getByText("prenesen je iz pretrage").count(), 0);
    assert.equal(await dialog().getByText("ostaje u nacrtu").count(), 0);
  };
  const open = async () => {
    await page.goto(`${base}/work-orders/new`);
    await name.waitFor();
    assert.equal(await button("Fizička osoba").count(), 0);
    assert.equal(await page.locator("#newCustomerStreet").count(), 0);
    await newCustomer.waitFor();
    await confirm.waitFor();
  };
  const submit = async (expected) => {
    const before = posted.length;
    await save.click();
    await page.getByText("Spremanje nije uspjelo", { exact: true }).waitFor();
    assert.equal(posted.length, before + 1);
    for (const [key, value] of Object.entries(expected)) assert.equal(posted[before][key], value, key);
  };

  await open();
  assert.equal(registryQueries, 0);
  assert.equal(lookupQueries, 0);
  await name.fill("  Ab ");
  await page.waitForTimeout(1200);
  assert.equal(await dialog().count(), 0);
  await page.getByText("Dopuni naziv ili upiši OIB.").waitFor();
  await input("Oib").fill("0000000000");
  await page.waitForTimeout(600);
  assert.equal(await dialog().count(), 0);
  await input("Oib").fill("00000000002");
  await page.getByText("Kontrolna znamenka OIB-a nije valjana.").waitFor();
  assert.equal(await dialog().count(), 0);
  await input("Oib").fill("");
  await name.fill("Greška");
  await button("Pokušaj ponovno").waitFor();
  await page.waitForTimeout(1000);
  assert.equal(await dialog().count(), 0);

  await name.fill("Ana");
  await page.getByText("Postojeći kupac", { exact: true }).waitFor();
  await page.getByRole("button", { name: /Ana Anić/ }).click();
  await page.locator("[name=departmentId_select]").selectOption("north");
  await page.waitForFunction(() => document.querySelector('button[form="work-order-form"]')?.disabled === true);
  await confirm.click();
  await page.getByText("Potvrđeno", { exact: true }).waitFor();
  await button("Uredi").click();
  await confirm.waitFor();
  await page.waitForFunction(() => document.querySelector('button[form="work-order-form"]')?.disabled === true);
  await confirm.click();
  await submit({ customerId: existing.id, departmentId: "north", createCustomer: undefined });

  await open();
  await name.fill("Kontakt");
  await page.getByRole("button", { name: /Meta Room/ }).waitFor();
  assert.equal(lookupQueries, 0);

  await open();
  const lookupsBeforeUnknown = lookupQueries;
  await name.fill("Nepoznati kupac");
  await page.getByText("Kupac nije pronađen", { exact: true }).waitFor();
  await page.waitForTimeout(1000);
  assert.equal(await dialog().count(), 0);
  assert.equal(lookupQueries, lookupsBeforeUnknown);
  assert.equal(registryQueries, 0);
  await name.press("Enter");
  await page.waitForTimeout(400);
  assert.equal(await dialog().count(), 0);
  await openNew();
  await dialog().getByRole("button", { name: "Fizička osoba", exact: true }).click();
  await page.locator("#modal-firstName").fill("Ivan");
  await page.locator("#modal-lastName").fill("Horvat");
  await page.locator("#modal-oib").fill(leading);
  await page.waitForTimeout(400);
  assert.equal(lookupQueries, lookupsBeforeUnknown);
  await dialog().getByRole("button", { name: "Potvrdi kupca", exact: true }).click();
  await page.getByText("Potvrđeno", { exact: true }).waitFor();
  await submit({
    createCustomer: "1",
    newCustomerType: "PERSON",
    newCustomerFirstName: "Ivan",
    newCustomerLastName: "Horvat",
    newCustomerOib: leading,
  });

  await open();
  await input("Oib").fill(company.oib);
  await page.getByText("Kupac nije pronađen", { exact: true }).waitFor();
  assert.equal(await dialog().count(), 0);
  await openNew();
  assert.equal(await page.locator("#modal-oib").count(), 0);
  assert.equal(lookupQueries, lookupsBeforeUnknown);
  await dialog().getByRole("button", { name: "Pravni subjekt", exact: true }).click();
  await page.getByText("Podaci iz Sudskog registra.").waitFor();
  assert.equal(await page.locator("#modal-oib").inputValue(), company.oib);
  assert.equal(await page.locator("#modal-name").inputValue(), company.name);
  assert.equal(lookupQueries, lookupsBeforeUnknown + 1);
  await dialog().getByRole("button", { name: "Tvrtka", exact: true }).click();
  await dialog().getByRole("button", { name: "Potvrdi kupca", exact: true }).click();
  await page.getByText("Potvrđeno", { exact: true }).waitFor();
  await submit({ createCustomer: "1", newCustomerType: "LEGAL", newCustomerOib: company.oib, newCustomerName: company.name });

  await open();
  await input("Oib").fill(missing);
  await page.getByText("Kupac nije pronađen", { exact: true }).waitFor();
  assert.equal(await dialog().count(), 0);
  await openNew();
  await dialog().getByRole("button", { name: "Pravni subjekt", exact: true }).click();
  await page.getByText(/obrtu ili zgradi/).waitFor();
  const publicBefore = publicQueries;
  await dialog().getByRole("button", { name: "Pretraži ostale registre", exact: true }).click();
  await page.waitForTimeout(300);
  assert.equal(publicQueries, publicBefore + 1);
  await dialog().getByRole("button", { name: "Obrt", exact: true }).click();
  await page.locator("#modal-name").fill("Ručni unos");
  await page.locator("#modal-street").fill("Ulica 1");
  await page.locator("#modal-city").fill("Zagreb");
  await page.locator("#modal-postalCode").fill("10000");
  await dialog().getByRole("button", { name: "Potvrdi kupca", exact: true }).click();
  await page.getByText("Potvrđeno", { exact: true }).waitFor();
  await submit({ newCustomerType: "CRAFT", newCustomerOib: missing, newCustomerPostalCode: "10000" });

  await open();
  await input("Oib").fill(manager.oib);
  await dialog().waitFor();
  await page.getByText("Zgrade upravitelja (50)").waitFor();
  await dialog().getByRole("button", { name: "Sljedeća", exact: true }).click();
  await dialog().getByRole("button", { name: "Sljedeća", exact: true }).click();
  await page.getByRole("button", { name: /Zgrada 47/ }).waitFor();
  await page.getByRole("button", { name: /Zgrada 50/ }).waitFor();
  await page.getByRole("button", { name: /Zgrada 47/ }).click();
  await page.getByText("Zgrada", { exact: true }).waitFor();
  await page.getByText("Upravitelj", { exact: true }).waitFor();
  await page.getByText("Postavka zgrade: upravitelj. Potvrdite izbor.").waitFor();
  assert.equal(await page.locator("[name=buildingId]").first().inputValue(), "b47");
  assert.equal(await page.locator("[name=invoiceTo]").first().inputValue(), "");
  await confirm.click();
  await page.getByText("Odaberi na koga glasi račun.").waitFor();
  await button("Račun glasi na zgradu").click();
  await confirm.click();
  await page.getByText("Potvrđeno", { exact: true }).waitFor();
  await submit({ customerId: manager.id, buildingId: "b47", invoiceTo: "BUILDING" });

  await open();
  await input("Oib").fill(manager.oib);
  await dialog().waitFor();
  await dialog().getByRole("button", { name: /Odaberi upravitelja/ }).click();
  await confirm.click();
  await page.getByText("Potvrđeno", { exact: true }).waitFor();
  await submit({ customerId: manager.id, buildingId: "" });

  await page.goto(`${base}/customers/new`);
  await page.locator("#name").waitFor();
  assert.equal(await page.getByRole("button", { name: "Fizička osoba", exact: true }).count(), 0);
  await page.locator("#name").fill("Nova");
  await page.getByText("Kupac nije pronađen", { exact: true }).waitFor();
  assert.equal(await dialog().count(), 0);
  await page.locator("#name").press("Enter");
  await page.waitForTimeout(400);
  assert.equal(await dialog().count(), 0);
  await button("Novi kupac").click();
  await dialog().waitFor();
  await dialog().getByRole("button", { name: "Zatvori", exact: true }).click();
  assert.equal(await dialog().count(), 0);

  await open();
  await name.fill("Zgrada nacrt");
  await page.getByText("Kupac nije pronađen", { exact: true }).waitFor();
  await openNew();
  await dialog().getByRole("button", { name: "Pravni subjekt", exact: true }).click();
  await dialog().getByRole("button", { name: "Obrt", exact: true }).waitFor();
  await dialog().getByRole("button", { name: "Stambena zgrada", exact: true }).click();
  await dialog().waitFor();
  await page.locator("#modal-buildingName").fill("Zgrada nacrt");
  await page.locator("#modal-buildingStreet").fill("Ilica 10");
  await page.locator("#modal-buildingPostalCode").fill("10000");
  await page.locator("#modal-buildingCity").fill("Zagreb");
  await dialog().getByRole("button", { name: "Novi upravitelj", exact: true }).click();
  await page.locator("#modal-managerName").fill("Novi upravitelj d.o.o.");
  await page.locator("#modal-managerOib").fill(company.oib);
  await page.locator("#modal-managerStreet").fill("Savska 2");
  await page.locator("#modal-managerCity").fill("Zagreb");
  await dialog().getByRole("radio", { name: "Stambena zgrada" }).check();
  await dialog().getByRole("button", { name: "Potvrdi kupca", exact: true }).click();
  await page.getByText("Potvrđeno", { exact: true }).waitFor();
  await page.getByText("Zgrada", { exact: true }).waitFor();
  assert.equal(await dialog().count(), 0);
  await submit({ createBuilding: "1", createManager: "1", invoiceTo: "BUILDING", buildingName: "Zgrada nacrt" });

  console.log(`OK: ${viewportName} picker local search, modals, buildings, request counts`);
  return { pickerQueries, lookupQueries, registryQueries, publicQueries };
}

async function login(page, base) {
  await page.goto(`${base}/login`);
  await page.locator("#username").fill(process.env.SMOKE_USER || "01-mojatvr");
  await page.locator("#password").fill(process.env.SMOKE_PASSWORD || "admin123");
  await page.locator("button[type=submit]").click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 15000 });
}

async function main() {
  const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:3025";
  const browser = await chromium.launch({ headless: true });
  try {
    for (const viewport of [
      { name: "desktop", viewport: { width: 1280, height: 800 } },
      { name: "mobile", viewport: { width: 390, height: 844 } },
    ]) {
      const context = await browser.newContext({ viewport: viewport.viewport });
      const page = await context.newPage();
      await login(page, base);
      await run(page, viewport.name);
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
