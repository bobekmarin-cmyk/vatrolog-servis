// Run with a signed-in local demo Chrome: CHROME_CDP_PORT=... node scripts/smoke-order-customer.js
// Only the new test tab is used. No form submission or registry request reaches the server.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function run(page) {
  const base = process.env.SMOKE_BASE_URL || "http://localhost:3015";
  const existing = { id: "local", name: "Ana Anić", shortName: null, oib: null, city: "Zagreb", address: null, category: "PERSON", categoryReviewRequired: false, kind: "customer" };
  const manager = { id: "mgr", name: "Upravitelj Fixture d.o.o.", shortName: null, oib: "10000000000", city: "Zagreb", address: "Savska 1", category: "MANAGER", categoryReviewRequired: false, kind: "manager" };
  const company = { name: "Primjer d.o.o.", oib: "18928523252", street: "Ulica 2", city: "Zagreb" };
  const missing = "00000000001";
  const posted = [];
  let releaseSearch;
  let registryQueries = 0;
  let publicQueries = 0;
  page.setDefaultTimeout(8000);
  await page.route("**/*", async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    if (request.method() !== "GET") {
      if (pathname === "/api/work-orders/create") {
        const body = new Response(request.postDataBuffer(), { headers: { "content-type": request.headers()["content-type"] } });
        posted.push(Object.fromEntries(await body.formData()));
      } else {
        posted.push({ unexpected: pathname });
      }
      return route.fulfill({ status: 400, json: { error: "Test" } });
    }
    if (pathname === "/api/customers/picker-search") {
      const term = searchParams.get("q") || "";
      const oib = searchParams.get("oib") || "";
      if (term === "Greška") return route.abort();
      if (term === "Sporo") await new Promise((resolve) => { releaseSearch = resolve; });
      if (oib === manager.oib) {
        return route.fulfill({
          json: {
            items: [manager],
            buildingGroups: [{
              managerId: manager.id,
              managerName: manager.name,
              managerOib: manager.oib,
              total: 50,
              page: Number(searchParams.get("buildingPage") || 1),
              pageSize: 20,
              buildings: [{ id: "b47", name: "Zgrada 47", address: "Ilica 47", city: "Zagreb", oib: null }],
            }],
          },
        });
      }
      const hit = existing.name.toLocaleLowerCase("hr").includes(term.toLocaleLowerCase("hr"));
      return route.fulfill({ json: { items: hit ? [existing] : [], buildingGroups: [] } });
    }
    if (pathname === "/api/customers/search") {
      throw new Error("Birač ne smije zvati široku /api/customers/search");
    }
    if (pathname === "/api/customers/registry-search") {
      registryQueries++;
      if (searchParams.get("name") === "Limit") {
        return route.fulfill({ status: 429, json: { code: "SUDREG_RATE_LIMITED" } });
      }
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
      const oib = searchParams.get("oib");
      if (oib === manager.oib) {
        return route.fulfill({
          json: {
            available: false,
            existingCustomer: manager,
            existingCustomers: [manager],
            buildingGroups: [{
              managerId: manager.id, managerName: manager.name, managerOib: manager.oib,
              total: 50, page: 1, pageSize: 20,
              buildings: [{ id: "b47", name: "Zgrada 47", address: "Ilica 47", city: "Zagreb", oib: null }],
            }],
          },
        });
      }
      return route.fulfill({ json: { available: true, existingCustomers: [], buildingGroups: [] } });
    }
    if (pathname === "/api/customers/registry-lookup") {
      return route.fulfill(searchParams.get("oib") === missing
        ? { status: 404, json: { code: "SUBJECT_NOT_FOUND" } }
        : { json: company });
    }
    if (pathname.endsWith("/departments/list")) {
      return route.fulfill({ json: { items: [{ id: "north", name: "Sjever" }] } });
    }
    return route.continue();
  });

  const button = (name) => page.getByRole("button", { name, exact: true });
  const input = (key) => page.locator(`#newCustomer${key}`);
  const name = input("Name");
  const street = input("Street");
  const save = button("Spremi");
  const confirm = button("Potvrdi kupca");
  const open = async () => {
    await page.goto(`${base}/work-orders/new`);
    await confirm.waitFor();
    assert(await save.isDisabled());
    assert(await street.isHidden());
    assert(await button("Pretraži ostale registre").isHidden());
    assert(await button("Ručni unos").isHidden());
  };
  const submit = async (expected) => {
    const before = posted.length;
    await save.click();
    await page.getByText("Spremanje nije uspjelo", { exact: true }).waitFor();
    assert.equal(posted.length, before + 1);
    for (const [key, value] of Object.entries(expected)) assert.equal(posted[before][key], value, key);
  };

  await open();
  await name.fill("  Ab ");
  await page.waitForTimeout(2100);
  assert(await street.isHidden());
  await name.fill("Novo");
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: /Primjer d\.o\.o\./ }).waitFor();
  assert.equal(registryQueries, 1);
  await name.fill("Druge riječi");
  await page.waitForTimeout(1100);
  await button("Fizička osoba").click();
  await page.waitForTimeout(1100);
  await button("Natrag na tvrtku").click();
  assert.equal(await name.inputValue(), "Druge riječi");
  assert(await street.isHidden());
  await name.fill("Greška");
  await button("Pokušaj ponovno").waitFor();
  await page.waitForTimeout(2100);
  assert(await street.isHidden());
  await name.fill("Sporo");
  await page.waitForTimeout(400);
  assert(await street.isHidden());
  await name.fill("Ana");
  await page.getByText("Postojeći kupac", { exact: true }).waitFor();
  releaseSearch();
  await page.waitForTimeout(1000);
  assert(await street.isHidden());
  await page.getByRole("button", { name: /Ana Anić/ }).click();
  await page.locator("[name=departmentId_select]").selectOption("north");
  assert(await save.isDisabled());
  await confirm.click();
  await button("Uredi").click();
  assert(await save.isDisabled());
  await confirm.click();
  await submit({ customerId: existing.id, departmentId: "north", createCustomer: undefined });

  await open();
  await name.fill("Primjer");
  await name.press("Enter");
  await page.getByRole("button", { name: /Primjer d\.o\.o\./ }).click();
  await street.waitFor();
  await button("Tvrtka").click();
  await input("Phone").fill("1234");
  await button("Fizička osoba").click();
  await input("FirstName").fill("Ana");
  await input("LastName").fill("Anić");
  await button("Dodaj drugu osobu istog imena").waitFor();
  assert(await confirm.isDisabled());
  await input("LastName").fill("Marić");
  assert(await confirm.isDisabled());
  await page.locator("#work-order-form").getByText("Tražim među kupcima…").waitFor({ state: "hidden" });
  await input("LastName").press("Enter");
  await page.locator("#work-order-form").evaluate((form) => form.requestSubmit());
  await confirm.click();
  assert.equal(posted.length, 1);
  assert(await input("FirstName").isHidden());
  await button("Uredi").click();
  assert.equal(await input("LastName").inputValue(), "Marić");
  await button("Natrag na tvrtku").click();
  assert.equal(await input("Phone").inputValue(), "1234");
  await input("Street").fill("  ");
  assert(await confirm.isDisabled());
  await input("Street").fill(company.street);
  await confirm.click();
  await submit({ createCustomer: "1", newCustomerType: "LEGAL", newCustomerOib: company.oib,
    newCustomerStreet: company.street, newCustomerName: company.name, newCustomerPhone: "1234" });

  await open();
  await page.locator("[name=note]").fill("Napomena");
  await page.locator("[name=baseReceivedQty]").fill("7");
  await button("Fizička osoba").click();
  await input("FirstName").fill("Ivan");
  await input("LastName").fill("Horvat");
  await page.locator("summary").click();
  await input("Email").fill("neispravno");
  await confirm.click();
  assert(await save.isDisabled());
  await input("Email").fill("ivan@example.test");
  await confirm.click();
  await button("Uredi").click();
  assert.equal(await input("Email").inputValue(), "ivan@example.test");
  await confirm.click();
  await submit({ newCustomerType: "PERSON", newCustomerFirstName: "Ivan", newCustomerLastName: "Horvat",
    newCustomerEmail: "ivan@example.test", newCustomerOib: "", note: "Napomena", baseReceivedQty: "7" });

  await open();
  await input("Oib").fill(missing);
  await button("Ručni unos").waitFor();
  await button("Pretraži ostale registre").click();
  await page.getByText("RNO nije aktiviran").waitFor();
  assert.equal(publicQueries, 1);
  await button("Ručni unos").click();
  await button("Obrt").click();
  await name.fill("Ručni unos");
  await street.fill("Ulica 1");
  await input("City").fill("Zagreb");
  assert(await confirm.isDisabled());
  await input("PostalCode").fill("10000");
  await confirm.click();
  await submit({ newCustomerType: "CRAFT", newCustomerOib: missing, newCustomerPostalCode: "10000" });

  await open();
  await input("Oib").fill(manager.oib);
  await page.getByText("Zgrade upravitelja (50)").waitFor();
  await page.getByRole("button", { name: /Zgrada 47/ }).click();
  await page.getByText("Zgrada", { exact: true }).waitFor();
  await page.getByText("Upravitelj", { exact: true }).waitFor();
  assert.equal(await page.locator("[name=buildingId]").inputValue(), "b47");
  await button("Račun glasi na zgradu").click();
  await confirm.click();
  await submit({ customerId: manager.id, buildingId: "b47", invoiceTo: "BUILDING" });

  await open();
  await name.fill("Limit");
  await page.waitForTimeout(1200);
  await page.getByText("Dosegnuto je ograničenje Sudskog registra. Pokušaj ponovno za minutu.").waitFor();
  assert(await street.isHidden());

  await page.goto(`${base}/customers/new`);
  await page.locator("#name").fill("Nova");
  assert(await page.locator("#street").isHidden());
  await page.waitForTimeout(1200);
  assert(await page.locator("#street").isHidden());
  await page.locator("#oib").fill(company.oib);
  await page.locator("#street").waitFor();
  await page.getByRole("button", { name: "Tvrtka", exact: true }).click();
  await page.locator("button[type=submit]:enabled").filter({ hasText: "Spremi kupca" }).waitFor();
  console.log("OK: picker search, auto Sudreg, buildings, other registers and confirmation");
}

async function main() {
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${Number(process.env.CHROME_CDP_PORT)}`);
  const page = await browser.contexts()[0].newPage();
  try {
    await run(page);
  } finally {
    await page.close();
    await browser.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
