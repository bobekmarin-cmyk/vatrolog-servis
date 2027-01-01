// node --import tsx --test scripts/work-order-header-edit.test.ts
// DB tests: isolated vatrolog_signatures[_test] on 127.0.0.1.
// Route tests: TEST_HEADER_HTTP=1 and a local server (HEADER_HTTP_ORIGIN, default :3017).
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
import { hashDocumentContent } from "@/lib/documentContentHash";
import {
  deliveryNoteContentSnapshotFromPdfData,
  type DeliveryNoteContentSnapshot,
} from "@/lib/deliveryNotePdf";
import { renderPdfToBuffer } from "@/lib/renderPdfToBuffer";
import {
  updateWorkOrderHeader,
  WorkOrderHeaderUpdateError,
} from "@/lib/workOrderHeaderUpdate";
import type { SessionPayload } from "@/lib/auth";
import DeliveryNotePdfDocument, { type DeliveryNotePdfData } from "@/pdf/DeliveryNotePdfDocument";

const origin = process.env.HEADER_HTTP_ORIGIN ?? "http://127.0.0.1:3017";

async function verifyIsolatedDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.match(url.pathname, /^\/vatrolog_signatures(_test)?$/);
  assert.ok(!process.env.S3_ENDPOINT && !process.env.DIRECT_URL && !process.env.SHADOW_DATABASE_URL);
  const [db] = await prisma.$queryRaw<{ name: string; host: string }[]>`
    SELECT current_database() AS name, host(inet_server_addr()) AS host`;
  assert.deepEqual(db, { name: url.pathname.slice(1), host: "127.0.0.1" });
}

function pdfText(buf: Buffer) {
  const dir = mkdtempSync(path.join(tmpdir(), "wo-header-"));
  const file = path.join(dir, "note.pdf");
  writeFileSync(file, buf);
  try {
    return execFileSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" });
  } finally {
    unlinkSync(file);
  }
}

function basePdfData(overrides: Partial<DeliveryNotePdfData> = {}): DeliveryNotePdfData {
  return {
    company: { name: "Servis", oib: "123", street: "Ulica", city: "Zagreb", postalCode: "10000", iban: "HR00" },
    customer: {
      displayName: "Kupac", fullName: "Kupac", oib: null, address: "Zagreb", street: null,
      postalCode: null, city: null, contactPerson: null, phone: null, email: null, department: null,
    },
    dates: { receiptDate: "21.12.2026.", orderDate: "21.12.2026.", deliveryNoteDate: "31.12.2026." },
    orderNumber: "27-011", status: "LOCKED", docId: "01-270001", generatedAtLabel: "31.12.2026. 12:30",
    appVersion: "1.0", qrDataUrl: null, labels: [], partsAggregated: [],
    services: [{ kindLabel: "Pregled", itemLabel: "Aparat S1", code: "172", quantity: 1 }],
    serviceFooterLine: "Način isporuke: Dostavlja kupac",
    ...overrides,
  };
}

function snapshotFrom(data: DeliveryNotePdfData, location = "S Radionica"): DeliveryNoteContentSnapshot {
  return deliveryNoteContentSnapshotFromPdfData(data, {
    location,
    serviceMode: "Dostavlja kupac",
  });
}

test("PDF shows filled header fields and hides empty ones, location and Kreirao", async () => {
  const filled = await renderPdfToBuffer(createElement(DeliveryNotePdfDocument, {
    data: basePdfData({
      contractNumber: "UG-19/27",
      contractDate: "15.01.2027.",
      purchaseOrderNumber: "NAR-88",
    }),
  }));
  const filledText = pdfText(filled);
  assert.match(filledText, /Ugovor/);
  assert.match(filledText, /UG-19\/27/);
  assert.match(filledText, /Datum ugovora/);
  assert.match(filledText, /15\.01\.2027/);
  assert.match(filledText, /Narudžbenica/);
  assert.match(filledText, /NAR-88/);
  assert.match(filledText, /Način isporuke/);
  assert.doesNotMatch(filledText, /Lokacija/);
  assert.doesNotMatch(filledText, /Kreirao/);
  assert.doesNotMatch(filledText, /Ugovor:\s*—/);

  const empty = await renderPdfToBuffer(createElement(DeliveryNotePdfDocument, {
    data: basePdfData(),
  }));
  const emptyText = pdfText(empty);
  assert.doesNotMatch(emptyText, /Ugovor/);
  assert.doesNotMatch(emptyText, /Datum ugovora/);
  assert.doesNotMatch(emptyText, /Narudžbenica/);
  assert.doesNotMatch(emptyText, /Lokacija/);
  assert.doesNotMatch(emptyText, /Kreirao/);
  assert.match(emptyText, /Način isporuke/);
});

test("delivery-note snapshot includes filled optional fields and delivery mode", () => {
  const empty = snapshotFrom(basePdfData());
  const filled = snapshotFrom(basePdfData({
    contractNumber: "UG-1",
    contractDate: "15.01.2027.",
    purchaseOrderNumber: "NAR-1",
  }));
  assert.equal(empty.contractNumber, null);
  assert.equal(empty.contractDate, null);
  assert.equal(empty.purchaseOrderNumber, null);
  assert.equal(filled.contractNumber, "UG-1");
  assert.equal(filled.purchaseOrderNumber, "NAR-1");
  assert.equal(filled.serviceMode, "Dostavlja kupac");
  assert.notEqual(hashDocumentContent(empty), hashDocumentContent(filled));
  const modeChanged = snapshotFrom(basePdfData({ serviceFooterLine: "Način isporuke: Preuzima serviser" }));
  modeChanged.serviceMode = "Preuzima serviser";
  assert.notEqual(hashDocumentContent(empty), hashDocumentContent(modeChanged));
});

type Fixture = {
  companyId: string;
  admin: SessionPayload;
  workshop: SessionPayload;
  orderId: string;
  createdByAccountUserId: string;
  stationaryId: string;
  otherStationaryId: string;
  vehicleId: string;
  adminUsername: string;
};

let fx: Fixture | null = null;
const password = "header-test-pass";

async function createFixture(): Promise<Fixture> {
  await verifyIsolatedDatabase();
  const uid = randomUUID().slice(0, 8);
  const passwordHash = await bcrypt.hash(password, 10);
  const company = await prisma.company.create({
    data: {
      name: `Header ${uid}`,
      usernameSlug: `h${uid}`.slice(0, 12),
      serviceCode: String(Math.floor(10 + Math.random() * 89)),
      oib: `${Math.floor(10000000000 + Math.random() * 89999999999)}`.slice(0, 11),
      email: "header@example.invalid",
      street: "Ulica 1",
      city: "Zagreb",
      postalCode: "10000",
      iban: "HR1210010051863000160",
      phone: "01",
    },
  });
  const stationary = await prisma.companyServiceLocation.create({
    data: { companyId: company.id, kind: "STATIONARY", ordinal: 1, label: "Radionica 1", active: true },
  });
  const otherStationary = await prisma.companyServiceLocation.create({
    data: { companyId: company.id, kind: "STATIONARY", ordinal: 2, label: "Radionica 2", active: true },
  });
  const vehicle = await prisma.companyServiceLocation.create({
    data: { companyId: company.id, kind: "VEHICLE", ordinal: 1, label: "Vozilo 1", active: true },
  });
  const admin = await prisma.accountUser.create({
    data: {
      companyId: company.id, username: `adm-${uid}`, passwordHash, role: "ADMIN", active: true,
    },
  });
  const workshop = await prisma.accountUser.create({
    data: {
      companyId: company.id, username: `ws-${uid}`, passwordHash, role: "WORKSHOP", active: true,
      serviceLocationId: stationary.id,
    },
  });
  await prisma.accountUser.create({
    data: {
      companyId: company.id, username: `ws2-${uid}`, passwordHash, role: "WORKSHOP", active: true,
      serviceLocationId: otherStationary.id,
    },
  });
  await prisma.accountUser.create({
    data: {
      companyId: company.id, username: `wv-${uid}`, passwordHash, role: "WORKSHOP", active: true,
      serviceLocationId: vehicle.id,
    },
  });
  const customer = await prisma.customer.create({
    data: {
      companyId: company.id, type: "LEGAL", name: "Kupac Header", oib: "11111111119",
      street: "Ilica 1", postalCode: "10000", city: "Zagreb", address: "Ilica 1, Zagreb",
    },
  });
  const order = await prisma.workOrder.create({
    data: {
      companyId: company.id,
      orderNumber: `27-h${uid}`.slice(0, 20),
      status: "IN_PROGRESS",
      customerId: customer.id,
      receivedAt: new Date(2027, 0, 2, 12, 0, 0, 0),
      receivedQty: 0,
      deliveryMode: "CUSTOMER",
      serviceLocationId: stationary.id,
      createdByAccountUserId: admin.id,
    },
  });
  return {
    companyId: company.id,
    admin: {
      accountUserId: admin.id, companyId: company.id, role: "ADMIN", serviceLocationId: null,
    },
    workshop: {
      accountUserId: workshop.id, companyId: company.id, role: "WORKSHOP", serviceLocationId: stationary.id,
    },
    orderId: order.id,
    createdByAccountUserId: admin.id,
    stationaryId: stationary.id,
    otherStationaryId: otherStationary.id,
    vehicleId: vehicle.id,
    adminUsername: admin.username,
  };
}

function form(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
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

test("unlocked order saves location, delivery mode and optional fields; Kreirao stays", async (t) => {
  if (!fx) return t.skip("DATABASE_URL nije postavljen");
  await updateWorkOrderHeader({
    session: fx.admin,
    orderId: fx.orderId,
    form: form({
      serviceLocationId: fx.otherStationaryId,
      deliveryMode: "SERVISER",
      contractNumber: "UG-77",
      contractDate: "15.01.2027.",
      purchaseOrderNumber: "NAR-12",
    }),
  });
  const saved = await prisma.workOrder.findFirstOrThrow({
    where: { id: fx.orderId, companyId: fx.companyId },
  });
  assert.equal(saved.serviceLocationId, fx.otherStationaryId);
  assert.equal(saved.deliveryMode, "SERVISER");
  assert.equal(saved.contractNumber, "UG-77");
  assert.equal(saved.purchaseOrderNumber, "NAR-12");
  assert.ok(saved.contractDate);
  assert.equal(saved.createdByAccountUserId, fx.createdByAccountUserId);
});

test("empty optional fields stay null", async (t) => {
  if (!fx) return t.skip("DATABASE_URL nije postavljen");
  await prisma.workOrder.update({
    where: { id: fx.orderId },
    data: {
      status: "IN_PROGRESS",
      serviceLocationId: fx.stationaryId,
      deliveryMode: "CUSTOMER",
      contractNumber: "OLD",
      purchaseOrderNumber: "OLD-PO",
    },
  });
  await updateWorkOrderHeader({
    session: fx.workshop,
    orderId: fx.orderId,
    form: form({
      serviceLocationId: fx.stationaryId,
      deliveryMode: "CUSTOMER",
      contractNumber: "  ",
      contractDate: "",
      purchaseOrderNumber: "",
    }),
  });
  const saved = await prisma.workOrder.findFirstOrThrow({
    where: { id: fx.orderId, companyId: fx.companyId },
  });
  assert.equal(saved.contractNumber, null);
  assert.equal(saved.contractDate, null);
  assert.equal(saved.purchaseOrderNumber, null);
  assert.equal(saved.createdByAccountUserId, fx.createdByAccountUserId);
});

test("workshop cannot change location; admin can", async (t) => {
  if (!fx) return t.skip("DATABASE_URL nije postavljen");
  await prisma.workOrder.update({
    where: { id: fx.orderId },
    data: { serviceLocationId: fx.stationaryId, deliveryMode: "CUSTOMER" },
  });
  await assert.rejects(
    () => updateWorkOrderHeader({
      session: fx!.workshop,
      orderId: fx!.orderId,
      form: form({
        serviceLocationId: fx!.otherStationaryId,
        deliveryMode: "SERVISER",
        contractNumber: "",
        contractDate: "",
        purchaseOrderNumber: "",
      }),
    }),
    (err: unknown) => err instanceof WorkOrderHeaderUpdateError && err.status === 403,
  );
  const afterWorkshop = await prisma.workOrder.findFirstOrThrow({ where: { id: fx.orderId } });
  assert.equal(afterWorkshop.serviceLocationId, fx.stationaryId);

  await updateWorkOrderHeader({
    session: fx.admin,
    orderId: fx.orderId,
    form: form({
      serviceLocationId: fx.vehicleId,
      deliveryMode: "CUSTOMER",
      contractNumber: "",
      contractDate: "",
      purchaseOrderNumber: "",
    }),
  });
  const afterAdmin = await prisma.workOrder.findFirstOrThrow({ where: { id: fx.orderId } });
  assert.equal(afterAdmin.serviceLocationId, fx.vehicleId);
  assert.equal(afterAdmin.deliveryMode, null);
});

test("locked order rejects header update", async (t) => {
  if (!fx) return t.skip("DATABASE_URL nije postavljen");
  await prisma.workOrder.update({
    where: { id: fx.orderId },
    data: { status: "LOCKED", lockedAt: new Date(), serviceLocationId: fx.stationaryId, deliveryMode: "CUSTOMER" },
  });
  await assert.rejects(
    () => updateWorkOrderHeader({
      session: fx!.admin,
      orderId: fx!.orderId,
      form: form({
        serviceLocationId: fx!.stationaryId,
        deliveryMode: "SERVISER",
        contractNumber: "X",
        contractDate: "",
        purchaseOrderNumber: "",
      }),
    }),
    (err: unknown) => err instanceof WorkOrderHeaderUpdateError && err.status === 409,
  );
  const saved = await prisma.workOrder.findFirstOrThrow({ where: { id: fx.orderId } });
  assert.equal(saved.deliveryMode, "CUSTOMER");
  assert.equal(saved.contractNumber, null);
  await prisma.workOrder.update({
    where: { id: fx.orderId },
    data: { status: "IN_PROGRESS", lockedAt: null },
  });
});

async function http(pathname: string, cookie: string, body?: FormData) {
  return fetch(origin + pathname, {
    redirect: "manual",
    method: body ? "POST" : "GET",
    headers: {
      Cookie: cookie,
      Origin: origin,
      Accept: "application/json",
    },
    body,
  });
}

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

test("update-header route: lock, workshop location, admin location, empty fields, Kreirao", {
  skip: process.env.TEST_HEADER_HTTP !== "1",
}, async (t) => {
  if (!fx) return t.skip("DATABASE_URL nije postavljen");
  await verifyIsolatedDatabase();
  await prisma.workOrder.update({
    where: { id: fx.orderId },
    data: {
      status: "IN_PROGRESS",
      lockedAt: null,
      serviceLocationId: fx.stationaryId,
      deliveryMode: "CUSTOMER",
      contractNumber: null,
      contractDate: null,
      purchaseOrderNumber: null,
    },
  });

  const workshopUser = await prisma.accountUser.findFirstOrThrow({
    where: { id: fx.workshop.accountUserId },
    select: { username: true },
  });
  const adminCookie = await login(fx.adminUsername);
  const workshopCookie = await login(workshopUser.username);

  const workshopDenied = await http(`/api/work-orders/${fx.orderId}/update-header`, workshopCookie, form({
    serviceLocationId: fx.otherStationaryId,
    deliveryMode: "SERVISER",
    contractNumber: "",
    contractDate: "",
    purchaseOrderNumber: "",
  }));
  assert.equal(workshopDenied.status, 403);

  const workshopOk = await http(`/api/work-orders/${fx.orderId}/update-header`, workshopCookie, form({
    serviceLocationId: fx.stationaryId,
    deliveryMode: "SERVISER",
    contractNumber: "",
    contractDate: "",
    purchaseOrderNumber: "",
  }));
  assert.equal(workshopOk.status, 200);

  const adminOk = await http(`/api/work-orders/${fx.orderId}/update-header`, adminCookie, form({
    serviceLocationId: fx.otherStationaryId,
    deliveryMode: "CUSTOMER",
    contractNumber: "UG-HTTP",
    contractDate: "16.01.2027.",
    purchaseOrderNumber: "PO-HTTP",
  }));
  assert.equal(adminOk.status, 200);

  const afterAdmin = await prisma.workOrder.findFirstOrThrow({ where: { id: fx.orderId } });
  assert.equal(afterAdmin.serviceLocationId, fx.otherStationaryId);
  assert.equal(afterAdmin.deliveryMode, "CUSTOMER");
  assert.equal(afterAdmin.contractNumber, "UG-HTTP");
  assert.equal(afterAdmin.createdByAccountUserId, fx.createdByAccountUserId);

  const clearEmpty = await http(`/api/work-orders/${fx.orderId}/update-header`, adminCookie, form({
    serviceLocationId: fx.otherStationaryId,
    deliveryMode: "CUSTOMER",
    contractNumber: "",
    contractDate: "",
    purchaseOrderNumber: "",
  }));
  assert.equal(clearEmpty.status, 200);
  const cleared = await prisma.workOrder.findFirstOrThrow({ where: { id: fx.orderId } });
  assert.equal(cleared.contractNumber, null);
  assert.equal(cleared.contractDate, null);
  assert.equal(cleared.purchaseOrderNumber, null);
  assert.equal(cleared.createdByAccountUserId, fx.createdByAccountUserId);

  await prisma.workOrder.update({
    where: { id: fx.orderId },
    data: { status: "LOCKED", lockedAt: new Date() },
  });
  const locked = await http(`/api/work-orders/${fx.orderId}/update-header`, adminCookie, form({
    serviceLocationId: fx.otherStationaryId,
    deliveryMode: "SERVISER",
    contractNumber: "NOPE",
    contractDate: "",
    purchaseOrderNumber: "",
  }));
  assert.equal(locked.status, 409);
  const stillLocked = await prisma.workOrder.findFirstOrThrow({ where: { id: fx.orderId } });
  assert.equal(stillLocked.contractNumber, null);
  assert.equal(stillLocked.createdByAccountUserId, fx.createdByAccountUserId);
});
