// node --import tsx --test scripts/placeholder-primka-footer.test.ts
// HTTP: TEST_PLACEHOLDER_HTTP=1 and a local server (PLACEHOLDER_HTTP_ORIGIN, default :3018).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { after, before, test } from "node:test";
import { createElement } from "react";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { renderPdfToBuffer } from "@/lib/renderPdfToBuffer";
import {
  canShowWorkOrderItemDelete,
  decideWorkOrderItemDelete,
} from "@/lib/workOrderItemDelete";
import PrimkaPdfDocument, { type PrimkaPdfData } from "@/pdf/PrimkaPdfDocument";

const origin = process.env.PLACEHOLDER_HTTP_ORIGIN ?? "http://127.0.0.1:3018";

function pdfContentStreams(buf: Buffer): string {
  const parts: string[] = [];
  const source = buf.toString("latin1");
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    const raw = Buffer.from(match[1] ?? "", "latin1");
    try {
      parts.push(inflateSync(raw).toString("latin1"));
    } catch {
      parts.push(raw.toString("latin1"));
    }
  }
  return parts.join("\n");
}

function pdfText(buf: Buffer) {
  const dir = mkdtempSync(path.join(tmpdir(), "primka-footer-"));
  const file = path.join(dir, "primka.pdf");
  writeFileSync(file, buf);
  try {
    return execFileSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" });
  } finally {
    unlinkSync(file);
  }
}

function basePrimkaData(overrides: Partial<PrimkaPdfData> = {}): PrimkaPdfData {
  return {
    company: {
      name: "Servis",
      oib: "12345678901",
      street: "Ulica 1",
      city: "Zagreb",
      postalCode: "10000",
      iban: "HR00",
    },
    orderNumber: "27-01-001",
    primkaVersion: 2,
    customer: {
      displayName: "Kupac",
      fullName: "Kupac",
      oib: null,
      address: "Zagreb",
      street: null,
      postalCode: null,
      city: null,
      contactPerson: null,
      phone: null,
      email: null,
      department: null,
    },
    dates: { receiptDate: "02.01.2027.", dueDate: "09.01.2027.", printDate: "02.01.2027." },
    deliveryModeLabel: "Dostavlja kupac",
    status: "IN_PROGRESS",
    docId: "01-270001",
    generatedAtLabel: "02.01.2027. 08:00",
    appVersion: "1.0",
    qrDataUrl: null,
    rows: [],
    receiptDeliveryLines: ["Primljeno 02.01.2027.: 1 aparat"],
    unidentifiedPlaceholderCount: 1,
    note: null,
    ...overrides,
  };
}

test("radionica brise placeholder i neservisiran aparat, servisirani ostaje adminu", () => {
  assert.deepEqual(
    decideWorkOrderItemDelete({
      role: "WORKSHOP",
      orderStatus: "IN_PROGRESS",
      isPlaceholder: true,
      servicedAt: null,
    }),
    { allowed: true },
  );
  assert.deepEqual(
    decideWorkOrderItemDelete({
      role: "WORKSHOP",
      orderStatus: "IN_PROGRESS",
      isPlaceholder: false,
      servicedAt: null,
    }),
    { allowed: true },
  );
  const workshopServiced = decideWorkOrderItemDelete({
    role: "WORKSHOP",
    orderStatus: "IN_PROGRESS",
    isPlaceholder: false,
    servicedAt: new Date(),
  });
  assert.equal(workshopServiced.allowed, false);
  if (!workshopServiced.allowed) assert.equal(workshopServiced.status, 403);
  assert.deepEqual(
    decideWorkOrderItemDelete({
      role: "ADMIN",
      orderStatus: "IN_PROGRESS",
      isPlaceholder: false,
      servicedAt: new Date(),
    }),
    { allowed: true },
  );
  assert.deepEqual(
    decideWorkOrderItemDelete({
      role: "ADMIN",
      orderStatus: "IN_PROGRESS",
      isPlaceholder: true,
      servicedAt: null,
    }),
    { allowed: true },
  );
  const lockedAdmin = decideWorkOrderItemDelete({
    role: "ADMIN",
    orderStatus: "LOCKED",
    isPlaceholder: true,
    servicedAt: null,
  });
  assert.equal(lockedAdmin.allowed, false);
  if (!lockedAdmin.allowed) assert.equal(lockedAdmin.status, 409);
  const lockedWorkshop = decideWorkOrderItemDelete({
    role: "WORKSHOP",
    orderStatus: "LOCKED",
    isPlaceholder: false,
    servicedAt: null,
  });
  assert.equal(lockedWorkshop.allowed, false);
  if (!lockedWorkshop.allowed) assert.equal(lockedWorkshop.status, 409);
  assert.equal(canShowWorkOrderItemDelete("WORKSHOP", false), true);
  assert.equal(canShowWorkOrderItemDelete("WORKSHOP", true), false);
  assert.equal(canShowWorkOrderItemDelete("ADMIN", true), true);
  assert.equal(canShowWorkOrderItemDelete("ADMIN", false), true);
});

test("primka PDF nema Primka #N u zaglavlju, a podnozje ga prikazuje podebljano", async () => {
  const buf = Buffer.from(await renderPdfToBuffer(createElement(PrimkaPdfDocument, {
    data: basePrimkaData(),
  })));
  const text = pdfText(buf);
  assert.match(text, /Primka/);
  assert.match(text, /27-01-001/);
  assert.match(text, /RADNI NALOG/);
  const headerChunk = text.split("PRIMLJENI APARATI")[0] ?? text;
  assert.doesNotMatch(headerChunk, /Primka\s*#\s*\d+/);
  assert.match(text, /Primka #2/);

  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: Uint8Array.from(buf) });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const { items } = await page.getTextContent();
    const texts = items.filter((item): item is typeof item & { str: string; transform: number[]; fontName: string } => "str" in item);
    const numbered = texts.filter((item) => /Primka\s*#\s*\d+/.test(item.str));
    assert.equal(numbered.length, 1);
    assert.match(numbered[0]!.str, /Primka #2/);
    const y = numbered[0]!.transform[5] ?? 0;
    assert.ok(y < 80, `Primka #N treba biti u podnozju, y=${y}`);

    const headerHits = texts.filter((item) => (item.transform[5] ?? 0) > 700 && /Primka\s*#/.test(item.str));
    assert.equal(headerHits.length, 0);

    const regularFooter = texts.find((item) => item.str.includes("Dokument je elektronički"));
    assert.ok(regularFooter);
    assert.notEqual(numbered[0]!.fontName, regularFooter!.fontName);

    const streams = pdfContentStreams(buf);
    assert.match(streams, /\/F14 8 Tf/);
    assert.match(buf.toString("latin1"), /IBMPlexSans-Bold/);
  } finally {
    await task.destroy();
  }
});

async function verifyIsolatedDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/vatrolog_placeholder");
  assert.ok(!process.env.S3_ENDPOINT && !process.env.DIRECT_URL && !process.env.SHADOW_DATABASE_URL);
  const [db] = await prisma.$queryRaw<{ name: string; host: string }[]>`
    SELECT current_database() AS name, host(inet_server_addr()) AS host`;
  assert.deepEqual(db, { name: "vatrolog_placeholder", host: "127.0.0.1" });
}

async function http(pathname: string, cookie: string, body?: object) {
  return fetch(origin + pathname, {
    redirect: "manual",
    method: body === undefined ? "GET" : "POST",
    headers: {
      Cookie: cookie,
      Origin: origin,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function login(username: string, password: string) {
  const form = new FormData();
  form.set("username", username);
  form.set("password", password);
  const response = await fetch(origin + "/api/auth/login", {
    method: "POST",
    headers: { Origin: origin, Accept: "application/json" },
    body: form,
    redirect: "manual",
  });
  assert.equal(response.status, 200);
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  return cookie;
}

test("HTTP: radionica brise placeholder i neservisiran aparat, admin brise servirani, zakljucan nalog je odbijen", {
  skip: process.env.TEST_PLACEHOLDER_HTTP !== "1",
}, async () => {
  await verifyIsolatedDatabase();

  const password = randomUUID();
  const passwordHash = await bcrypt.hash(password, 10);
  const uid = randomUUID().replace(/-/g, "").slice(0, 12);
  const company = await prisma.company.create({
    data: {
      name: "Test brisanja",
      usernameSlug: `p${uid}`.slice(0, 12),
      serviceCode: String(Math.floor(10 + Math.random() * 89)),
      oib: `${Math.floor(10000000000 + Math.random() * 89999999999)}`.slice(0, 11),
      email: "placeholder@example.invalid",
      phone: "0",
      street: "Test",
      city: "Zagreb",
      postalCode: "10000",
      iban: "HR00",
      accounts: {
        create: [
          { role: "ADMIN", username: `a-${uid}`, passwordHash },
          { role: "WORKSHOP", username: `w-${uid}`, passwordHash },
        ],
      },
      customers: { create: { name: "Kupac", type: "PERSON" } },
    },
    include: { accounts: true, customers: true },
  });

  const manufacturer = await prisma.manufacturer.create({
    data: { name: `Mfr ${uid}` },
  });
  const agent = await prisma.agentType.create({ data: { code: `A${uid}`.slice(0, 8), label: "Prah" } });
  const construction = await prisma.construction.create({
    data: { code: `C${uid}`.slice(0, 8), label: "Spremnik" },
  });
  const type = await prisma.extinguisherType.create({
    data: {
      code: `T${uid}`.slice(0, 8),
      name: "P6",
      agentId: agent.id,
      constructionId: construction.id,
    },
  });
  const unservicedEx = await prisma.extinguisher.create({
    data: {
      companyId: company.id,
      internalCode: `INT-${uid}-U`,
      serialNumber: `SN-${uid}-U`,
      productionYear: 2020,
      manufacturerId: manufacturer.id,
      extinguisherTypeId: type.id,
    },
  });
  const servicedEx = await prisma.extinguisher.create({
    data: {
      companyId: company.id,
      internalCode: `INT-${uid}-S`,
      serialNumber: `SN-${uid}-S`,
      productionYear: 2021,
      manufacturerId: manufacturer.id,
      extinguisherTypeId: type.id,
    },
  });

  const order = await prisma.workOrder.create({
    data: {
      companyId: company.id,
      customerId: company.customers[0]!.id,
      orderNumber: `27-${uid.slice(0, 6)}`,
      status: "IN_PROGRESS",
      receivedAt: new Date(),
      dueAt: new Date(Date.now() + 86400000),
      receivedQty: 2,
      items: {
        create: [
          { companyId: company.id, isPlaceholder: true },
          { companyId: company.id, isPlaceholder: true },
          {
            companyId: company.id,
            isPlaceholder: false,
            extinguisherId: unservicedEx.id,
          },
          {
            companyId: company.id,
            isPlaceholder: false,
            extinguisherId: servicedEx.id,
            servicedAt: new Date(),
          },
        ],
      },
    },
    include: { items: true },
  });

  const placeholder = order.items.find((i) => i.isPlaceholder)!;
  const extraPlaceholder = order.items.filter((i) => i.isPlaceholder)[1]!;
  const unservicedItem = order.items.find((i) => i.extinguisherId === unservicedEx.id)!;
  const servicedItem = order.items.find((i) => i.extinguisherId === servicedEx.id)!;
  const adminUser = company.accounts.find((a) => a.role === "ADMIN")!;
  const workshopUser = company.accounts.find((a) => a.role === "WORKSHOP")!;

  try {
    const workshopCookie = await login(workshopUser.username, password);
    const adminCookie = await login(adminUser.username, password);

    const workshopServiced = await http(
      `/api/work-orders/${order.id}/items/${servicedItem.id}/delete`,
      workshopCookie,
      {},
    );
    assert.equal(workshopServiced.status, 403);
    assert.equal(await prisma.workOrderItem.count({ where: { id: servicedItem.id } }), 1);

    const workshopPlaceholder = await http(
      `/api/work-orders/${order.id}/items/${placeholder.id}/delete`,
      workshopCookie,
      {},
    );
    assert.equal(workshopPlaceholder.status, 200);
    assert.equal(await prisma.workOrderItem.count({ where: { id: placeholder.id } }), 0);

    const workshopUnserviced = await http(
      `/api/work-orders/${order.id}/items/${unservicedItem.id}/delete`,
      workshopCookie,
      {},
    );
    assert.equal(workshopUnserviced.status, 200);
    assert.equal(await prisma.workOrderItem.count({ where: { id: unservicedItem.id } }), 0);

    const adminServiced = await http(
      `/api/work-orders/${order.id}/items/${servicedItem.id}/delete`,
      adminCookie,
      {},
    );
    assert.equal(adminServiced.status, 200);
    assert.equal(await prisma.workOrderItem.count({ where: { id: servicedItem.id } }), 0);

    await prisma.workOrder.update({ where: { id: order.id }, data: { status: "LOCKED" } });
    const lockedAdmin = await http(
      `/api/work-orders/${order.id}/items/${extraPlaceholder.id}/delete`,
      adminCookie,
      {},
    );
    assert.equal(lockedAdmin.status, 409);
    const lockedWorkshop = await http(
      `/api/work-orders/${order.id}/items/${extraPlaceholder.id}/delete`,
      workshopCookie,
      {},
    );
    assert.equal(lockedWorkshop.status, 409);
    assert.equal(await prisma.workOrderItem.count({ where: { id: extraPlaceholder.id } }), 1);
  } finally {
    await prisma.workOrderItem.deleteMany({ where: { workOrderId: order.id } });
    await prisma.workOrder.deleteMany({ where: { id: order.id } });
    await prisma.extinguisher.deleteMany({ where: { id: { in: [unservicedEx.id, servicedEx.id] } } });
    await prisma.extinguisherType.deleteMany({ where: { id: type.id } });
    await prisma.construction.deleteMany({ where: { id: construction.id } });
    await prisma.agentType.deleteMany({ where: { id: agent.id } });
    await prisma.manufacturer.deleteMany({ where: { id: manufacturer.id } });
    await prisma.accountUser.deleteMany({ where: { companyId: company.id } });
    await prisma.customer.deleteMany({ where: { companyId: company.id } });
    await prisma.company.delete({ where: { id: company.id } });
  }
});

before(async () => {
  if (process.env.TEST_PLACEHOLDER_HTTP === "1") await verifyIsolatedDatabase();
});

after(async () => {
  await prisma.$disconnect();
});
