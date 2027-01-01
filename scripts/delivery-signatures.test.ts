import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import bcrypt from "bcryptjs";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import {
  acceptMobileDeliverySignature, assertCurrentDeliveryNote, assertCurrentRegister,
  deliveryNoteReissueWouldChangeContent, getSignableDeliveryPdf, issueDeliveryNoteForWorkOrder,
  listSignableDeliveryNotes, previewDeliveryNote,
} from "@/lib/deliveryNoteIssue";
import { readDeliveryNotePdf, pdfDigest } from "@/lib/deliveryNoteFiles";
import { DELIVERY_ACCEPTANCE_TEXT } from "@/lib/deliverySignatureContract";
import { signDeliveryPdf, validateDeliverySignature } from "@/lib/deliverySignaturePdf";
import { ensureRegisterIssuedOnLock } from "@/lib/registerIssue";
import { ownerCanAccessDeliveryNote } from "@/lib/ownerPortalData";
import { readPdf } from "@/lib/pdfStorage";

// Run after migrating and seeding a dedicated local vatrolog_signatures[_test] database.
async function verifyIsolatedDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.match(url.pathname, /^\/vatrolog_signatures(_test)?$/);
  assert.ok(!process.env.S3_ENDPOINT && !process.env.DIRECT_URL && !process.env.SHADOW_DATABASE_URL);
  const [db] = await prisma.$queryRaw<{ name: string; host: string }[]>`
    SELECT current_database() AS name, host(inet_server_addr()) AS host`;
  assert.deepEqual(db, { name: url.pathname.slice(1), host: "127.0.0.1" });
}

async function exampleSignature(version: string) {
  const png = await sharp(Buffer.from(
    '<svg width="180" height="60"><path d="M10 30 Q90 0 40 40 L150 10" fill="none" stroke="black" stroke-width="4"/></svg>',
  )).png().toBuffer();
  return {
    version, signerName: "Ana Žurić", accepted: true as const,
    signatureDataUrl: `data:image/png;base64,${png.toString("base64")}`,
  };
}

test("bounded, non-blank signature; signed PDF preserves all original pages", async () => {
  const input = await exampleSignature("a".repeat(64));
  const valid = await validateDeliverySignature(input, "actor");
  const blank = await sharp({ create: { width: 50, height: 25, channels: 3, background: "white" } }).png().toBuffer();
  for (const invalid of [
    { accepted: false }, { signerName: "x".repeat(101) }, { signatureDataUrl: "data:image/png;base64,AAAA" },
    { signatureDataUrl: `data:image/png;base64,${blank.toString("base64")}` },
    { signatureDataUrl: `data:image/png;base64,${"A".repeat(710_000)}` },
  ]) {
    await assert.rejects(validateDeliverySignature({ ...input, ...invalid }, "actor"), /INVALID_SIGNATURE/);
  }
  const original = await PDFDocument.create();
  for (const height of [501, 502, 503]) original.addPage([400, height]);
  const signed = await signDeliveryPdf(Buffer.from(await original.save()), "01-270001", new Date(), valid);
  const pages = (await PDFDocument.load(signed)).getPages();
  assert.equal(pages.length, 4);
  assert.deepEqual(pages.slice(0, 3).map((page) => page.getHeight()), [501, 502, 503]);
});

test("delivery lifecycle on a real locked order, local storage and transactional outbox", async (t) => {
  await verifyIsolatedDatabase();
  const uid = randomUUID();
  const company = await prisma.company.create({ data: {
    name: "Potpis test", usernameSlug: "potpis", serviceCode: uid, oib: uid,
    street: "Adresa", city: "Zagreb", postalCode: "10000", iban: "HR00",
  } });
  const companyId = company.id;
  t.after(async () => {
    await prisma.workOrderItem.deleteMany({ where: { companyId } });
    await prisma.company.delete({ where: { id: companyId } });
    await prisma.ownerOrg.deleteMany({ where: { oib: uid } });
    await rm(path.join(process.cwd(), "storage/pdf", companyId), { recursive: true, force: true });
    await prisma.$disconnect();
  });
  const admin = await prisma.accountUser.create({
    data: { companyId, username: uid, role: "ADMIN", passwordHash: "disabled" },
  });
  const workshop = await prisma.accountUser.create({
    data: { companyId, username: `${uid}-workshop`, role: "WORKSHOP", passwordHash: "disabled" },
  });
  const customer = await prisma.customer.create({ data: { companyId, name: "Kupac", type: "LEGAL" } });
  const department = await prisma.customerDepartment.create({
    data: { companyId, customerId: customer.id, name: "Odjel" },
  });
  const org = await prisma.ownerOrg.create({ data: {
    oib: uid, links: { create: { companyId, customerId: customer.id, status: "ACTIVE", invitedEmail: "test@example.invalid" } },
  } });
  const type = await prisma.manufacturerExtinguisherType.findFirstOrThrow();
  const ex = await prisma.extinguisher.create({ data: {
    companyId, serialNumber: "S1", internalCode: "P1", productionYear: 2025,
    manufacturerId: type.manufacturerId, extinguisherTypeId: type.extinguisherTypeId,
  } });
  const order = await prisma.workOrder.create({ data: {
    companyId, customerId: customer.id, departmentId: department.id, orderNumber: "27-01-001", receivedAt: new Date(),
    items: { create: { companyId, extinguisherId: ex.id, servicedAt: new Date(), periodicDone: true } },
  } });
  const workOrderId = order.id;
  const first = { companyId, workOrderId, accountUserId: admin.id, issueKind: "first" as const };
  const reissue = { ...first, issueKind: "reissue" as const };
  const unlock = () => prisma.workOrder.update({
    where: { id: workOrderId }, data: { status: "IN_PROGRESS", lastUnlockedAt: new Date(), lockedAt: null },
  });
  async function lock() {
    await prisma.workOrder.update({ where: { id: workOrderId }, data: { status: "LOCKED", lockedAt: new Date() } });
    const issue = await ensureRegisterIssuedOnLock(workOrderId);
    assert.ok(issue);
    return issue.issueId;
  }
  const sequence = async () => (await prisma.deliveryNoteYearCounter.findFirst({ where: { companyId } }))?.lastSeq ?? 0;
  const jobs = () => prisma.documentMailJob.findMany({ where: { companyId } });
  await assert.rejects(issueDeliveryNoteForWorkOrder(first), /NOT_LOCKED/);
  const reg1 = await lock();
  const preview = await previewDeliveryNote(first);
  assert.ok(preview.buffer.length);
  assert.equal(await sequence(), 0);
  const unsigned = await issueDeliveryNoteForWorkOrder({ ...first, accountUserId: workshop.id });
  assert.equal(unsigned.signedAt, null);
  assert.equal((await jobs()).length, 0);
  const noteId = unsigned.deliveryNoteId;
  const getNote = () => prisma.deliveryNote.findUniqueOrThrow({ where: { id: noteId } });
  assert.equal((await getNote()).registerIssueId, reg1);
  const original = await getSignableDeliveryPdf(companyId, noteId);
  assert.deepEqual(original.buffer, await readPdf(unsigned.pdfStoragePath));
  await assert.rejects(readDeliveryNotePdf({ ...await getNote(), originalPdfHash: "invalid" }), /PDF_INTEGRITY/);
  await prisma.deliveryNote.update({ where: { id: noteId }, data: { customerId: null } });
  await assert.rejects(getSignableDeliveryPdf(companyId, noteId), /STALE_NOTE/);
  assert.equal(await ownerCanAccessDeliveryNote(org.id, noteId), null);
  await prisma.deliveryNote.update({ where: { id: noteId }, data: { customerId: customer.id } });
  await assert.rejects(getSignableDeliveryPdf("other", noteId), /NOTE_NOT_FOUND/);
  assert.equal((await listSignableDeliveryNotes(companyId, new Date(0), new Date(Date.now() + 1000))).length, 1);
  await unlock();
  assert.equal(await ownerCanAccessDeliveryNote(org.id, noteId), null);
  await assert.rejects(getSignableDeliveryPdf(companyId, noteId), /NOT_LOCKED/);
  await prisma.extinguisher.update({ where: { id: ex.id }, data: { serialNumber: "S2" } });
  const reg2 = await lock();
  assert.notEqual(reg1, reg2);
  assert.equal(await deliveryNoteReissueWouldChangeContent(first), false);
  await assert.rejects(issueDeliveryNoteForWorkOrder(reissue), /SAME_CONTENT/);
  const mobile = { companyId, noteId, accountId: "mobile", authorize: async () => {} };
  await assert.rejects(acceptMobileDeliverySignature({
    ...mobile, signature: await exampleSignature(original.version),
  }), /STALE_NOTE/);
  const refreshed = await getSignableDeliveryPdf(companyId, noteId);
  assert.deepEqual(refreshed.buffer, original.buffer);
  const signature = await exampleSignature(refreshed.version);
  await assert.rejects(acceptMobileDeliverySignature({
    ...mobile, signature, authorize: async () => { throw new Error("session expired"); },
  }), /session expired/);
  assert.equal((await getNote()).signedAt, null);
  assert.equal((await jobs()).length, 0);
  const requests = [signature, { ...signature, signerName: "Drugi uređaj" }];
  const race = await Promise.allSettled(requests.map((s) => acceptMobileDeliverySignature({ ...mobile, signature: s })));
  assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
  const winner = requests[race.findIndex((r) => r.status === "fulfilled")];
  await acceptMobileDeliverySignature({ ...mobile, signature: winner });
  const signed = await getNote();
  assert.equal(signed.signedRegisterIssueId, reg2);
  assert.equal(signed.signatureChannel, "MOBILE");
  assert.equal(signed.acceptanceText, DELIVERY_ACCEPTANCE_TEXT);
  assert.equal(signed.originalPdfHash, pdfDigest(original.buffer));
  assert.deepEqual(await readPdf(unsigned.pdfStoragePath), original.buffer);
  const access = await ownerCanAccessDeliveryNote(org.id, noteId);
  assert.ok(access);
  assert.equal(pdfDigest(await readDeliveryNotePdf(access)), signed.signedPdfHash);
  await assert.rejects(readDeliveryNotePdf({ ...access, signedPdfHash: "invalid" }), /PDF_INTEGRITY/);
  await assert.rejects(readDeliveryNotePdf({ ...access, signedPdfStoragePath: null }), /PDF_MISSING/);
  assert.deepEqual((await jobs()).map((j) => j.documentId).sort(), [noteId, reg2].sort());
  assert.equal(await sequence(), 1);
  await prisma.customerDepartment.update({ where: { id: department.id }, data: { email: "new@example.invalid" } });
  await assert.rejects(assertCurrentDeliveryNote(companyId, noteId), /STALE_NOTE/);
  await assertCurrentDeliveryNote(companyId, noteId, { allowEmailCorrection: true });
  await assertCurrentRegister(companyId, workOrderId, reg2, { allowEmailCorrection: true });
  await prisma.customerDepartment.update({ where: { id: department.id }, data: { email: null } });
  await unlock();
  await prisma.extinguisher.update({ where: { id: ex.id }, data: { serialNumber: "S3" } });
  await lock();
  await assert.rejects(assertCurrentRegister(companyId, workOrderId, reg2), /STALE_REGISTER/);
  assert.equal(await deliveryNoteReissueWouldChangeContent(first), false);
  assert.deepEqual(await getNote(), signed);
  assert.equal((await jobs()).length, 2);
  await unlock();
  await prisma.workOrder.update({ where: { id: workOrderId }, data: { departmentId: null } });
  await lock();
  assert.equal(await ownerCanAccessDeliveryNote(org.id, noteId), null);
  await assert.rejects(assertCurrentDeliveryNote(companyId, noteId, { allowEmailCorrection: true }), /STALE_NOTE/);
  await assert.rejects(previewDeliveryNote({ ...reissue, accountUserId: workshop.id }), /FORBIDDEN/);
  const stale = await previewDeliveryNote(reissue);
  await unlock();
  await prisma.workOrder.update({ where: { id: workOrderId }, data: { note: "Promjena stavki" } });
  const reg4 = await lock();
  await assert.rejects(issueDeliveryNoteForWorkOrder({
    ...reissue, signature: await exampleSignature(stale.version),
  }), /STALE_NOTE/);
  const next = await previewDeliveryNote(reissue);
  const request = { ...reissue, signature: await exampleSignature(next.version) };
  const register = await prisma.workOrderRegisterIssue.findUniqueOrThrow({ where: { id: reg4 } });
  await prisma.workOrderRegisterIssue.update({ where: { id: reg4 }, data: { pdfStoragePath: `${register.pdfStoragePath}.missing` } });
  await assert.rejects(issueDeliveryNoteForWorkOrder(request), /ENOENT/);
  assert.equal(await sequence(), 1);
  assert.equal((await getNote()).supersededAt, null);
  assert.equal((await jobs()).length, 2);
  await prisma.workOrderRegisterIssue.update({ where: { id: reg4 }, data: { pdfStoragePath: register.pdfStoragePath } });
  const [a, b] = await Promise.all([issueDeliveryNoteForWorkOrder(request), issueDeliveryNoteForWorkOrder(request)]);
  assert.deepEqual(a, b);
  assert.ok(a.signedAt);
  assert.equal(await sequence(), 2);
  const outbox = await jobs();
  assert.equal(outbox.length, 4);
  assert.deepEqual(outbox.filter((j) => j.deliveryNoteId === a.deliveryNoteId)
    .map((j) => j.documentId).sort(), [a.deliveryNoteId, reg4].sort());
  assert.ok(outbox.every((job) => job.attempts === 1 && job.status === "FAILED")); // no recipients
  assert.equal((await assertCurrentDeliveryNote(companyId, a.deliveryNoteId)).signatureChannel, "WORKSHOP");
  assert.ok((await getNote()).supersededAt);
  assert.equal(await ownerCanAccessDeliveryNote(org.id, noteId), null);
  await assert.rejects(acceptMobileDeliverySignature({ ...mobile, signature: winner }), /STALE_NOTE/);
  const other = await prisma.customer.create({ data: { companyId, name: customer.name, type: "LEGAL" } });
  await prisma.workOrder.update({ where: { id: workOrderId }, data: { customerId: other.id } });
  await prisma.ownerCustomerLink.create({ data: {
    companyId, customerId: other.id, ownerOrgId: org.id, invitedEmail: "other@example.invalid", status: "ACTIVE",
  } });
  assert.equal(await ownerCanAccessDeliveryNote(org.id, a.deliveryNoteId), null);
  await assert.rejects(assertCurrentDeliveryNote(companyId, a.deliveryNoteId), /STALE_NOTE/);
});

test("workshop preview, atomic first issue and signed download via HTTP", {
  skip: process.env.TEST_DELIVERY_HTTP !== "1",
}, async (t) => {
  await verifyIsolatedDatabase();
  const uid = randomUUID();
  const password = randomUUID();
  const company = await prisma.company.create({
    data: {
      name: "Radionica", usernameSlug: "test", serviceCode: uid, oib: uid, email: "test@example.invalid",
      street: "Ulica", city: "Zagreb", postalCode: "10000", iban: "HR00", phone: "000",
      accounts: { create: { username: uid, passwordHash: await bcrypt.hash(password, 10), role: "ADMIN" } },
      customers: { create: { name: "Kupac", type: "PERSON" } },
    },
    include: { customers: true },
  });
  t.after(async () => {
    await prisma.company.delete({ where: { id: company.id } });
    await rm(path.join(process.cwd(), "storage/pdf", company.id), { recursive: true, force: true });
    await prisma.$disconnect();
  });
  const order = await prisma.workOrder.create({ data: {
    companyId: company.id, customerId: company.customers[0].id, orderNumber: "27-01-002",
    status: "LOCKED", lockedAt: new Date(), receivedAt: new Date(),
  } });
  const register = await ensureRegisterIssuedOnLock(order.id);
  const origin = "http://localhost:3003";
  const api = `${origin}/api/work-orders/${order.id}`;
  const login = await fetch(`${origin}/api/auth/login`, {
    method: "POST", redirect: "manual", headers: { Origin: origin, Accept: "application/json" },
    body: new URLSearchParams({ username: uid, password }),
  });
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  const headers = { Cookie: cookie, Origin: origin, Accept: "application/json" };
  const preview = await fetch(`${api}/delivery-notes/preview?kind=first`, { headers });
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get("content-type"), "application/pdf");
  const version = preview.headers.get("x-delivery-version");
  assert.ok(version);
  assert.equal(await prisma.deliveryNote.count({ where: { workOrderId: order.id } }), 0);
  const submit = (body: string) => fetch(`${api}/delivery-notes/issue`, {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body,
  });
  assert.equal((await submit("null")).status, 400);
  const data = JSON.stringify(await exampleSignature(version));
  const response = await submit(data);
  assert.equal(response.status, 200);
  const issued = await response.json();
  assert.ok(issued.signedAt);
  assert.deepEqual(await (await submit(data)).json(), issued);
  const note = await assertCurrentDeliveryNote(company.id, issued.deliveryNoteId);
  const pdf = await fetch(`${origin}/work-orders/${order.id}/delivery-note/pdf?note=${note.id}`, { headers });
  assert.equal(pdfDigest(Buffer.from(await pdf.arrayBuffer())), note.signedPdfHash);
  const issues = await (await fetch(`${api}/register/issues`, { headers })).json();
  assert.equal(issues.deliveryNotes[0].signedAt, issued.signedAt);
  const jobs = await prisma.documentMailJob.findMany({ where: { deliveryNoteId: note.id } });
  assert.deepEqual(jobs.map((j) => j.documentId).sort(), [note.id, register!.issueId].sort());
});
