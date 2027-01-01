// TEST_DELIVERY_HTTP=1 node --import tsx --test scripts/workshop-delivery-signing.test.ts
// Only against the isolated local database and its development server on :3003.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import test from "node:test";
import bcrypt from "bcryptjs";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { deliveryNoteError, issueDeliveryNoteForWorkOrder } from "@/lib/deliveryNoteIssue";
import { pdfDigest } from "@/lib/deliveryNoteFiles";
import { mobileNoteError } from "@/lib/mobileDeliveryNotes";
import { readPdf, savePdf } from "@/lib/pdfStorage";
import { prisma } from "@/lib/prisma";
import { ensureRegisterIssuedOnLock } from "@/lib/registerIssue";

const origin = "http://localhost:3003";

async function http(path: string, cookie: string, body?: object | null) {
  const form = body instanceof URLSearchParams;
  return fetch(origin + path, {
    redirect: "manual",
    method: body === undefined ? "GET" : "POST",
    headers: {
      Cookie: cookie, Origin: origin, Accept: "application/json",
      ...(body && !form ? { "Content-Type": "application/json" } : {}),
    },
    body: form ? body : body ? JSON.stringify(body) : undefined,
  });
}

async function login(path: string, body: object) {
  const response = await http(path, "", body);
  assert.equal(response.status, 200);
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  return cookie;
}

async function expectFailure(response: Response, status: number) {
  assert.equal(response.status, status);
  assert.equal(typeof (await response.json()).error, "string");
}

test("unsafe PDF positions have the same actionable error on both channels", async () => {
  const cause = new Error("PDF_SIGNATURE_POSITION");
  const error = "Na ovoj otpremnici nije pronađeno sigurno mjesto za potpis kupca. Izvorni PDF nije izmijenjen.";
  assert.deepEqual(deliveryNoteError(cause), { status: 422, error });
  const mobile = mobileNoteError(cause);
  assert.equal(mobile.status, 422);
  assert.deepEqual(await mobile.json(), { error });
});

test("sign an earlier issuance in place; serialize workshop retries and mobile handoff", {
  skip: process.env.TEST_DELIVERY_HTTP !== "1",
}, async (t) => {
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/vatrolog_signatures");
  assert.notEqual(process.env.NODE_ENV, "production");
  assert.ok(!process.env.S3_ENDPOINT && !process.env.DIRECT_URL && !process.env.SHADOW_DATABASE_URL);
  const [db] = await prisma.$queryRaw<{ name: string; host: string }[]>`
    SELECT current_database() AS name, host(inet_server_addr()) AS host`;
  assert.deepEqual(db, { name: "vatrolog_signatures", host: "127.0.0.1" });

  const password = randomUUID();
  const passwordHash = await bcrypt.hash(password, 10);
  const uid = randomUUID();
  const company = await prisma.company.create({
    data: {
      name: "Test potpisa", usernameSlug: "test", serviceCode: uid, oib: uid, email: "test@example.invalid",
      deliveryNoteNumberPrefix: "TT",
      street: "Test", city: "Zagreb", postalCode: "10000", iban: "HR00", phone: "0",
      accounts: { create: [
        { role: "ADMIN", username: uid, passwordHash },
        { role: "WORKSHOP", username: `w-${uid}`, passwordHash },
      ] },
      customers: { create: { name: "Kupac bez e-pošte", type: "PERSON" } },
    },
    include: { accounts: true, customers: true },
  });
  const companyId = company.id;
  t.after(async () => {
    await prisma.company.delete({ where: { id: companyId } });
    await rm(`storage/pdf/${companyId}`, { recursive: true, force: true });
    await prisma.$disconnect();
  });
  const auth = (username: string) => login("/api/auth/login", new URLSearchParams({ username, password }));
  const admin = await auth(uid);
  const workshop = await auth(`w-${uid}`);
  const mobile = { username: `m-${uid}`, password };
  assert.equal((await http("/api/admin/users/mobile-delivery", admin, { ...mobile, action: "activate" })).status, 200);
  const phone = await login("/api/mob-otpr/session", mobile);
  const notes = "/api/mob-otpr/notes";
  const ink = await sharp(Buffer.from(
    '<svg width="180" height="60"><path d="M10 30 Q90 0 40 40 L150 10" fill="none" stroke="black" stroke-width="4"/></svg>',
  )).png().toBuffer();
  const signature = (response: Response) => {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "application/pdf");
    const version = response.headers.get("x-delivery-version");
    assert.ok(version && /^[0-9a-f]{64}$/.test(version));
    return { version, accepted: true, signatureDataUrl: `data:image/png;base64,${ink.toString("base64")}` };
  };
  async function lockedOrder(orderNumber: string) {
    const order = await prisma.workOrder.create({ data: {
      companyId, customerId: company.customers[0].id, orderNumber,
      receivedAt: new Date(), lockedAt: new Date(), status: "LOCKED",
    } });
    const register = await ensureRegisterIssuedOnLock(order.id);
    assert.ok(register);
    return { id: order.id, registerId: register.issueId, api: `/api/work-orders/${order.id}/delivery-notes` };
  }
  const jobs = (deliveryNoteId: string) => prisma.documentMailJob.findMany({ where: { companyId, deliveryNoteId } });
  const get = (id: string) => prisma.deliveryNote.findUniqueOrThrow({ where: { companyId, id } });

  // Freeze only this process during issuance: the archived PDF and its DB date agree.
  const earlier = Date.now() - 30 * 86_400_000;
  t.mock.timers.enable({ apis: ["Date"], now: earlier });
  const old = await lockedOrder("TEST-01");
  const { deliveryNoteId: id } = await issueDeliveryNoteForWorkOrder({
    companyId, workOrderId: old.id, issueKind: "first",
    accountUserId: company.accounts.find((a) => a.role === "ADMIN")!.id,
  });
  t.mock.timers.reset();
  const original = await get(id);
  assert.equal(original.issuedAt.getTime(), earlier);
  assert.equal(original.signedAt, null);
  assert.deepEqual(await jobs(id), []);
  await expectFailure(await http(notes, phone, { id }), 409);
  const sign = `${old.api}/${id}/sign`;
  const archive = `/work-orders/${old.id}/delivery-note/pdf?note=${id}`;
  const status = async (cookie: string) => (await http(`${old.api}/status`, cookie)).json();
  for (const cookie of [admin, workshop]) {
    const state = await status(cookie);
    assert.equal(state.canSign, true);
    assert.equal(state.canReissue, false);
  }
  const preview = await http(sign, workshop);
  const input = signature(preview);
  const bytes = Buffer.from(await preview.arrayBuffer());
  assert.equal(pdfDigest(bytes), original.originalPdfHash);
  assert.deepEqual(Buffer.from(await (await http(archive, workshop)).arrayBuffer()), bytes);
  await expectFailure(await http(sign, phone), 401);
  await expectFailure(await http(sign, workshop, null), 400);
  await expectFailure(await http(sign, admin, input), 409); // preview belongs to the workshop actor
  const foreign = randomUUID();
  const tenant = await prisma.company.create({ data: {
    name: "Druga tvrtka", usernameSlug: "test", serviceCode: foreign, oib: foreign, email: "test@example.invalid",
    street: "Test", city: "Zagreb", postalCode: "10000", iban: "HR00", phone: "0",
    accounts: { create: { role: "ADMIN", username: foreign, passwordHash } },
  } });
  try {
    const other = await auth(foreign);
    await expectFailure(await http(sign, other), 404);
    await expectFailure(await http(sign, other, input), 404);
    assert.equal((await http(archive, other)).status, 404);
  } finally {
    await prisma.company.delete({ where: { id: tenant.id } });
  }
  const access = await prisma.companyFeature.create({ data: {
    companyId, key: "WORK_ORDERS", enabledForWorkshop: false,
  } });
  await expectFailure(await http(sign, workshop), 403);
  await expectFailure(await http(sign, workshop, input), 403);
  assert.equal((await http(archive, workshop)).status, 403);
  await prisma.companyFeature.delete({ where: { id: access.id } });

  const where = { id: old.id };
  const buyer = await prisma.customer.create({ data: {
    companyId, name: company.customers[0].name, type: "PERSON",
  } });
  await prisma.workOrder.update({ where, data: { customerId: buyer.id } });
  assert.equal((await status(workshop)).canSign, false);
  await expectFailure(await http(sign, workshop, input), 409);
  await prisma.workOrder.update({ where, data: { customerId: original.customerId! } });
  await prisma.workOrder.update({ where, data: { note: "Izmjena" } });
  assert.equal((await status(admin)).canSign, false);
  assert.equal((await status(admin)).canReissue, true);
  await expectFailure(await http(sign, workshop, input), 409);
  await prisma.workOrder.update({ where, data: { note: null, status: "IN_PROGRESS", lockedAt: null } });
  assert.equal((await status(workshop)).canSign, false);
  assert.equal((await http(archive, admin)).status, 403);
  await expectFailure(await http(sign, workshop), 409);
  await prisma.workOrder.update({ where, data: { status: "LOCKED", lockedAt: new Date() } });
  await expectFailure(await http(sign, workshop, input), 409); // same content, different lock
  const pending = await prisma.workOrderRegisterIssue.create({ data: {
    companyId, workOrderId: old.id, version: 2, contentHash: "pending", snapshot: {},
  } });
  assert.equal((await status(workshop)).canSign, false);
  await expectFailure(await http(sign, workshop), 409);
  await prisma.workOrderRegisterIssue.delete({ where: { id: pending.id } });
  assert.deepEqual(await jobs(id), []);

  const refreshed = signature(await http(sign, workshop));
  const before = Date.now();
  const send = () => http(sign, workshop, refreshed);
  const [first, retry] = await Promise.all([send(), send()]);
  assert.equal(first.status, 200);
  assert.equal(retry.status, 200);
  const signed = await get(id);
  assert.ok(signed.signedAt && signed.signedAt.getTime() >= before && signed.signedAt.getTime() <= Date.now());
  const expected = { ok: true, deliveryNoteId: id, number: original.number, signedAt: signed.signedAt.toISOString() };
  assert.deepEqual(await first.json(), expected);
  assert.deepEqual(await retry.json(), expected);
  assert.equal(signed.signatureChannel, "WORKSHOP");
  assert.equal(signed.signatureActorId, company.accounts.find((a) => a.role === "WORKSHOP")!.id);
  assert.equal(signed.signedRegisterIssueId, old.registerId);
  assert.deepEqual(signed.issuedAt, original.issuedAt);
  assert.equal(signed.pdfStoragePath, original.pdfStoragePath);
  assert.equal(signed.originalPdfHash, original.originalPdfHash);
  assert.deepEqual(await readPdf(original.pdfStoragePath!), bytes);
  assert.equal(await prisma.deliveryNote.count({ where: { companyId } }), 1);
  assert.equal((await status(admin)).canSign, false);
  await expectFailure(await http(sign, workshop), 409);
  await expectFailure(await http(sign, workshop, { ...refreshed, signerName: "Drugi" }), 409);
  const outbox = await jobs(id);
  assert.deepEqual(outbox.map((job) => job.documentId).sort(), [id, old.registerId].sort());
  assert.ok(outbox.every((job) => !job.recipients && job.attempts === 1 && job.status === "FAILED"));
  const archivedHash = async () => pdfDigest(Buffer.from(await (await http(archive, admin)).arrayBuffer()));
  assert.equal(await archivedHash(), signed.signedPdfHash);
  await prisma.deliveryNote.update({ where: { id }, data: { signedPdfStoragePath: null } });
  assert.equal((await http(archive, admin)).status, 500); // never return the unsigned original
  await prisma.deliveryNote.update({ where: { id }, data: { signedPdfStoragePath: signed.signedPdfStoragePath } });
  await prisma.workOrder.update({ where, data: { note: "Zamjena" } });
  assert.equal((await http(`${old.api}/reissue`, admin, null)).status, 200);
  assert.ok((await get(id)).supersededAt);
  assert.equal(await archivedHash(), signed.signedPdfHash);
  await expectFailure(await send(), 409);

  const current = await lockedOrder("TEST-02");
  const unsigned = await http(`${current.api}/issue`, admin, null);
  assert.equal(unsigned.status, 200);
  const { deliveryNoteId: recentId } = await unsigned.json();
  assert.equal((await get(recentId)).signedAt, null);
  assert.deepEqual(await jobs(recentId), []);
  const otherOrder = `${old.api}/${recentId}/sign`;
  await expectFailure(await http(otherOrder, admin), 404);
  await expectFailure(await http(otherOrder, admin, input), 404);
  assert.equal((await http(notes, phone, { id: recentId })).status, 200);
  const desktopUrl = `${current.api}/${recentId}/sign`;
  const mobileUrl = `${notes}/${recentId}`;
  const desktopInput = signature(await http(desktopUrl, admin));
  const mobileInput = signature(await http(mobileUrl, phone));
  assert.notEqual(desktopInput.version, mobileInput.version);
  await expectFailure(await http(desktopUrl, admin, mobileInput), 409);
  const race = await Promise.all([http(desktopUrl, admin, desktopInput), http(mobileUrl, phone, mobileInput)]);
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await get(recentId)).signatureChannel, race[0].ok ? "WORKSHOP" : "MOBILE");
  const sent = await jobs(recentId);
  assert.deepEqual(sent.map((job) => job.documentKind).sort(), ["delivery-note", "register"]);
  assert.ok(sent.every((job) => !job.recipients && job.attempts === 1));

  // Optional real pre-layout archive. Work only with a disposable, local copy.
  if (process.env.TEST_DELIVERY_LEGACY_PDF) {
    const legacy = await lockedOrder("27-011");
    const fixture = await readFile(process.env.TEST_DELIVERY_LEGACY_PDF);
    const pdfStoragePath = await savePdf(companyId, "delivery-note", legacy.id, fixture, {
      fileBase: randomUUID(), immutable: true,
    });
    const issue = await issueDeliveryNoteForWorkOrder({
      companyId, workOrderId: legacy.id, issueKind: "first", accountUserId: signed.signatureActorId,
    });
    const archived = await prisma.deliveryNote.update({
      where: { id: issue.deliveryNoteId },
      data: {
        number: "01-270001", issuedAt: new Date("2026-12-31T12:30:00+01:00"),
        pdfStoragePath, originalPdfHash: pdfDigest(fixture),
      },
    });
    const url = `${legacy.api}/${archived.id}/sign`;
    const request = signature(await http(url, admin));
    const result = await http(url, admin, request);
    assert.equal(result.status, 200, await result.text());
    const accepted = await get(archived.id);
    assert.equal(accepted.number, archived.number);
    assert.deepEqual(accepted.issuedAt, archived.issuedAt);
    assert.deepEqual(await readPdf(pdfStoragePath), fixture);
    const stamped = await readPdf(accepted.signedPdfStoragePath!);
    assert.notEqual(pdfDigest(stamped), archived.originalPdfHash);
    assert.equal((await PDFDocument.load(stamped)).getPageCount(), (await PDFDocument.load(fixture)).getPageCount());
    assert.equal((await jobs(archived.id)).length, 2);
  }
});
