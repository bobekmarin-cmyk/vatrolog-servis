// Run with a signed-in local demo Chrome: CHROME_CDP_PORT=... node scripts/smoke-order-customer.js
// Only the new test tab is used. No form submission or registry request reaches the server.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function run(page) {
  const base = "http://localhost:3000";
  const existing = { id: "local", name: "Ana Anić", oib: null };
  const company = { name: "Primjer d.o.o.", oib: "18928523252", street: "Ulica 2", city: "Zagreb" };
  const missing = "00000000001";
  const posted = [];
  let releaseSearch;
  let registryQueries = 0;
  page.setDefaultTimeout(6000);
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
    if (pathname === "/api/customers/search") {
      const term = searchParams.get("q");
      if (term === "Greška") return route.abort();
      if (term === "Sporo") await new Promise((resolve) => { releaseSearch = resolve; });
      return route.fulfill({ json: { items: existing.name.includes(term) ? [existing] : [] } });
    }
    if (pathname === "/api/customers/registry-search") {
      registryQueries++;
      return route.fulfill({ json: { items: [company] } });
    }
    if (pathname === "/api/customers/oib-availability") return route.fulfill({ json: { available: true } });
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
  await name.fill("Novo ");
  await page.waitForTimeout(1100);
  assert(await street.isHidden());
  await street.waitFor();
  await name.fill("Druge riječi");
  await page.waitForTimeout(1000);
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
  await page.waitForTimeout(2100);
  assert(await street.isHidden());
  await name.fill("Ana");
  await page.getByText("Postojeći kupac", { exact: true }).waitFor();
  releaseSearch();
  await page.waitForTimeout(2100);
  assert(await street.isHidden());
  await button("Unesi novog kupca").click();
  await street.waitFor();
  await name.fill("Ana Anić");
  await page.getByText("Postojeći kupac", { exact: true }).waitFor();
  assert(await button("Unesi novog kupca").isHidden());
  assert.equal(registryQueries, 0);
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

  for (const [label, kind] of [["Obrt", "CRAFT"], ["Tvrtka", "LEGAL"]]) {
    await open();
    await input("Oib").fill(missing);
    await button(label).click();
    await name.fill("Ručni unos");
    await street.fill("Ulica 1");
    await input("City").fill("Zagreb");
    if (kind === "CRAFT") assert(await confirm.isDisabled());
    await input("PostalCode").fill("10000");
    await confirm.click();
    await submit({ newCustomerType: kind, newCustomerOib: missing, newCustomerPostalCode: "10000" });
  }
  assert.equal(posted.length, 5);
  await open();
  await name.fill("Primjer");
  await button("Pretraži Sudski registar").click();
  await page.getByRole("button", { name: /Primjer d\.o\.o\./ }).waitFor();
  assert.equal(registryQueries, 2);
  await input("Oib").fill(company.oib);
  await street.waitFor();
  await confirm.click();
  assert(await name.isHidden());
  assert.equal(posted.length, 5);
  await page.goto(`${base}/customers/new`);
  await page.locator("#name").fill("Nova");
  assert(await page.locator("#street").isHidden());
  await page.locator("#street").waitFor();
  assert(await confirm.isHidden());
  await page.locator("#oib").fill(company.oib);
  await page.locator("button[type=submit]:enabled").filter({ hasText: "Spremi kupca" }).waitFor();
  console.log("OK: search, confirmation, edit, departments, five intercepted orders and standalone customer");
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
