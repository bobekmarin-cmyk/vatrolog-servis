// node --import tsx --test scripts/work-order-intake-delivery.test.ts
// DB tests: isolated vatrolog_zaprimanje_test on 127.0.0.1.
// HTTP: TEST_INTAKE_HTTP=1 and INTAKE_HTTP_ORIGIN (default :3041).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { createElement } from "react";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { describeWorkOrderServiceContext } from "@/lib/workOrderDeliveryDisplay";
import { parseOptionalReceiptDeliveryMode } from "@/lib/workOrderDeliveryMode";
import { updateWorkOrderHeader } from "@/lib/workOrderHeaderUpdate";
import { renderPdfToBuffer } from "@/lib/renderPdfToBuffer";
import type { SessionPayload } from "@/lib/auth";
import PrimkaPdfDocument, { type PrimkaPdfData } from "@/pdf/PrimkaPdfDocument";
import DeliveryNotePdfDocument, { type DeliveryNotePdfData } from "@/pdf/DeliveryNotePdfDocument";

const origin = process.env.INTAKE_HTTP_ORIGIN ?? "http://127.0.0.1:3047";
const password = "intake-test-lozinka";

async function verifyIsolatedDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/vatrolog_zaprimanje_test");
  assert.ok(!process.env.S3_ENDPOINT && !process.env.DIRECT_URL && !process.env.SHADOW_DATABASE_URL);
  const [db] = await prisma.$queryRaw<{ name: string; host: string }[]>`
    SELECT current_database() AS name, host(inet_server_addr()) AS host`;
  assert.deepEqual(db, { name: "vatrolog_zaprimanje_test", host: "127.0.0.1" });
}

function pdfText(buf: Buffer) {
  const dir = mkdtempSync(path.join(tmpdir(), "wo-intake-"));
  const file = path.join(dir, "doc.pdf");
  writeFileSync(file, buf);
  try {
    return execFileSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" });
  } finally {
    unlinkSync(file);
  }
}

test("empty delivery mode is allowed; unknown values are rejected", () => {
  assert.deepEqual(parseOptionalReceiptDeliveryMode(""), { ok: true, value: null });
  assert.deepEqual(parseOptionalReceiptDeliveryMode("  "), { ok: true, value: null });
  assert.deepEqual(parseOptionalReceiptDeliveryMode(null), { ok: true, value: null });
  const customer = parseOptionalReceiptDeliveryMode("CUSTOMER");
  const serviser = parseOptionalReceiptDeliveryMode("SERVISER");
  assert.equal(customer.ok && customer.value, "CUSTOMER");
  assert.equal(serviser.ok && serviser.value, "SERVISER");
  assert.deepEqual(parseOptionalReceiptDeliveryMode("KUPAC"), { ok: false });
});

test("documents do not assume customer delivery when mode is empty", () => {
  assert.equal(
    describeWorkOrderServiceContext({ deliveryMode: null, serviceLocationKind: "STATIONARY" }),
    "—",
  );
  assert.equal(
    describeWorkOrderServiceContext({ deliveryMode: "CUSTOMER", serviceLocationKind: "STATIONARY" }),
    "Dostavlja kupac",
  );
  assert.equal(
    describeWorkOrderServiceContext({ deliveryMode: "SERVISER", serviceLocationKind: "STATIONARY" }),
    "Preuzima serviser",
  );
  assert.equal(
    describeWorkOrderServiceContext({ deliveryMode: null, serviceLocationKind: "VEHICLE" }),
    "Servis u vozilu na lokaciji kupca",
  );
});

test("primka and delivery note print dash instead of customer delivery", async () => {
  const primka: PrimkaPdfData = {
    company: { name: "Servis", oib: "123", street: "Ulica", city: "Zagreb", postalCode: "10000", iban: "HR00" },
    orderNumber: "27-01-001",
    primkaVersion: 1,
    customer: {
      displayName: "Kupac", fullName: "Kupac", oib: null, address: "Zagreb", street: null,
      postalCode: null, city: null, contactPerson: null, phone: null, email: null, department: null,
    },
    dates: { receiptDate: "02.01.2027.", dueDate: "07.01.2027.", printDate: "02.01.2027." },
    deliveryModeLabel: "—",
    serviceFooterLine: "Lokacija: S Radionica  ·  Način servisa: —",
    status: "IN_PROGRESS",
    docId: "01-270001",
    generatedAtLabel: "02.01.2027. 12:00",
    appVersion: "1.0",
    qrDataUrl: null,
    rows: [],
    receiptDeliveryLines: [],
    unidentifiedPlaceholderCount: 0,
    note: null,
  };
  const primkaText = pdfText(await renderPdfToBuffer(createElement(PrimkaPdfDocument, { data: primka })));
  assert.match(primkaText, /Način servisa:\s*—/);
  assert.doesNotMatch(primkaText, /Dostavlja kupac/);

  const note: DeliveryNotePdfData = {
    company: { name: "Servis", oib: "123", street: "Ulica", city: "Zagreb", postalCode: "10000", iban: "HR00" },
    customer: {
      displayName: "Kupac", fullName: "Kupac", oib: null, address: "Zagreb", street: null,
      postalCode: null, city: null, contactPerson: null, phone: null, email: null, department: null,
    },
    dates: { receiptDate: "02.01.2027.", orderDate: "02.01.2027.", deliveryNoteDate: "02.01.2027." },
    orderNumber: "27-01-001", status: "LOCKED", docId: "01-270001", generatedAtLabel: "02.01.2027. 12:00",
    appVersion: "1.0", qrDataUrl: null, labels: [], partsAggregated: [],
    services: [{ kindLabel: "Pregled", itemLabel: "Aparat S1", code: "172", quantity: 1 }],
    serviceFooterLine: "Način isporuke: —",
  };
  const noteText = pdfText(await renderPdfToBuffer(createElement(DeliveryNotePdfDocument, { data: note })));
  assert.match(noteText, /Način isporuke:\s*—/);
  assert.doesNotMatch(noteText, /Dostavlja kupac/);
});

type Fixture = {
  companyId: string;
  admin: SessionPayload;
  adminUsername: string;
  stationaryId: string;
  vehicleId: string;
  customerId: string;
  existingOrderId: string;
};

let fx: Fixture | null = null;

async function createFixture(): Promise<Fixture> {
  await verifyIsolatedDatabase();
  const uid = randomUUID().slice(0, 8);
  const passwordHash = await bcrypt.hash(password, 10);
  const company = await prisma.company.create({
    data: {
      name: `Intake ${uid}`,
      oib: `9${uid.replace(/\D/g, "0").padEnd(10, "0")}`.slice(0, 11),
      serviceCode: "91",
      usernameSlug: `in${uid}`.slice(0, 15),
      street: "Ilica 1",
      city: "Zagreb",
      postalCode: "10000",
      iban: "HR0000000000000000000",
      email: "intake@localhost.local",
      phone: "+38500000000",
    },
  });
  const stationary = await prisma.companyServiceLocation.create({
    data: { companyId: company.id, kind: "STATIONARY", ordinal: 1, label: "Radionica", active: true },
  });
  const vehicle = await prisma.companyServiceLocation.create({
    data: { companyId: company.id, kind: "VEHICLE", ordinal: 1, label: "Vozilo", active: true },
  });
  const admin = await prisma.accountUser.create({
    data: {
      companyId: company.id, username: `ia-${uid}`, passwordHash, role: "ADMIN", active: true,
    },
  });
  await prisma.accountUser.create({
    data: {
      companyId: company.id, username: `iw-${uid}`, passwordHash, role: "WORKSHOP", active: true,
      serviceLocationId: stationary.id,
    },
  });
  await prisma.accountUser.create({
    data: {
      companyId: company.id, username: `iv-${uid}`, passwordHash, role: "WORKSHOP", active: true,
      serviceLocationId: vehicle.id,
    },
  });
  const customer = await prisma.customer.create({
    data: {
      companyId: company.id, type: "LEGAL", name: "Kupac Intake", oib: "11111111119",
      street: "Ilica 1", postalCode: "10000", city: "Zagreb", address: "Ilica 1, Zagreb",
    },
  });
  const existing = await prisma.workOrder.create({
    data: {
      companyId: company.id,
      orderNumber: `27-i${uid}`.slice(0, 20),
      status: "IN_PROGRESS",
      customerId: customer.id,
      receivedAt: new Date(2027, 0, 2, 12, 0, 0, 0),
      receivedQty: 1,
      deliveryMode: "CUSTOMER",
      serviceLocationId: stationary.id,
      createdByAccountUserId: admin.id,
    },
  });
  return {
    companyId: company.id,
    admin: { accountUserId: admin.id, companyId: company.id, role: "ADMIN", serviceLocationId: null },
    adminUsername: admin.username,
    stationaryId: stationary.id,
    vehicleId: vehicle.id,
    customerId: customer.id,
    existingOrderId: existing.id,
  };
}

before(async () => {
  if (!process.env.DATABASE_URL) return;
  fx = await createFixture();
});

after(async () => {
  if (fx?.companyId) {
    await prisma.company.delete({ where: { id: fx.companyId } }).catch(() => {});
  }
  await prisma.$disconnect();
});

test("existing stationary order keeps stored delivery mode until changed", async (t) => {
  if (!fx) return t.skip("DATABASE_URL nije postavljen");
  const saved = await prisma.workOrder.findFirstOrThrow({ where: { id: fx.existingOrderId } });
  assert.equal(saved.deliveryMode, "CUSTOMER");
});

test("header update can clear delivery mode on stationary order", async (t) => {
  if (!fx) return t.skip("DATABASE_URL nije postavljen");
  await updateWorkOrderHeader({
    session: fx.admin,
    orderId: fx.existingOrderId,
    form: (() => {
      const fd = new FormData();
      fd.set("serviceLocationId", fx!.stationaryId);
      fd.set("deliveryMode", "");
      fd.set("contractNumber", "");
      fd.set("contractDate", "");
      fd.set("purchaseOrderNumber", "");
      return fd;
    })(),
  });
  const saved = await prisma.workOrder.findFirstOrThrow({ where: { id: fx.existingOrderId } });
  assert.equal(saved.deliveryMode, null);
  assert.equal(
    describeWorkOrderServiceContext({
      deliveryMode: saved.deliveryMode,
      serviceLocationKind: "STATIONARY",
    }),
    "—",
  );
});

test("header update still stores a manual delivery choice", async (t) => {
  if (!fx) return t.skip("DATABASE_URL nije postavljen");
  const fd = new FormData();
  fd.set("serviceLocationId", fx.stationaryId);
  fd.set("deliveryMode", "SERVISER");
  fd.set("contractNumber", "");
  fd.set("contractDate", "");
  fd.set("purchaseOrderNumber", "");
  await updateWorkOrderHeader({ session: fx.admin, orderId: fx.existingOrderId, form: fd });
  const saved = await prisma.workOrder.findFirstOrThrow({ where: { id: fx.existingOrderId } });
  assert.equal(saved.deliveryMode, "SERVISER");
});

async function login(username: string) {
  const body = new FormData();
  body.set("username", username);
  body.set("password", password);
  const response = await fetch(origin + "/api/auth/login", {
    method: "POST",
    headers: { Origin: origin, Accept: "application/json" },
    body,
  });
  assert.equal(response.status, 200);
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  return cookie;
}

function createForm(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

test("create route saves empty, customer and servicer modes", {
  skip: process.env.TEST_INTAKE_HTTP !== "1",
}, async (t) => {
  if (!fx) return t.skip("DATABASE_URL nije postavljen");
  await verifyIsolatedDatabase();
  const cookie = await login(fx.adminUsername);

  async function create(deliveryMode: string, qty: string) {
    const response = await fetch(origin + "/api/work-orders/create", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, Accept: "application/json" },
      body: createForm({
        customerId: fx!.customerId,
        serviceLocationId: fx!.stationaryId,
        deliveryMode,
        receivedAt: "02.01.2027.",
        dueAt: "07.01.2027.",
        baseReceivedQty: qty,
      }),
    });
    const data = await response.json() as { ok?: boolean; redirectTo?: string; error?: string };
    return { response, data };
  }

  const empty = await create("", "2");
  assert.equal(empty.response.status, 200, empty.data.error);
  const emptyId = empty.data.redirectTo?.split("/").pop();
  assert.ok(emptyId);
  const emptyOrder = await prisma.workOrder.findFirstOrThrow({ where: { id: emptyId } });
  assert.equal(emptyOrder.deliveryMode, null);
  assert.equal(emptyOrder.receivedQty, 2);

  const customer = await create("CUSTOMER", "3");
  assert.equal(customer.response.status, 200, customer.data.error);
  const customerId = customer.data.redirectTo?.split("/").pop();
  const customerOrder = await prisma.workOrder.findFirstOrThrow({ where: { id: customerId } });
  assert.equal(customerOrder.deliveryMode, "CUSTOMER");

  const serviser = await create("SERVISER", "4");
  assert.equal(serviser.response.status, 200, serviser.data.error);
  const serviserId = serviser.data.redirectTo?.split("/").pop();
  const serviserOrder = await prisma.workOrder.findFirstOrThrow({ where: { id: serviserId } });
  assert.equal(serviserOrder.deliveryMode, "SERVISER");

  const invalid = await create("KUPAC", "1");
  assert.equal(invalid.response.status, 400);

  const detail = await fetch(`${origin}/work-orders/${emptyId}`, {
    headers: { Cookie: cookie },
  });
  assert.equal(detail.status, 200);
  const html = await detail.text();
  assert.match(html, /Način isporuke/);
  assert.doesNotMatch(html, /Dostavlja kupac/);
});
