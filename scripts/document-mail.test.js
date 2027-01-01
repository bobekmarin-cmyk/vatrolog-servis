// node --test scripts/document-mail.test.js — zahtijeva lokalnu migriranu testnu bazu.
const { after, before, test } = require("node:test");
const assert = require("node:assert/strict");
const { registerHooks } = require("node:module");
const { parseEnv } = require("node:util");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");

require("ts-node").register({ project: "tsconfig.seed.json", transpileOnly: true });
registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith("@/") ? path.resolve("src", name.slice(2)) : name, context);
  },
});

const env = parseEnv(readFileSync(path.resolve(".env"), "utf8"));
const url = new URL(env.DATABASE_URL);
assert.ok(["127.0.0.1", "localhost"].includes(url.hostname));
assert.match(url.pathname, /^\/vatrolog_(signatures|test)$/);
process.env.DATABASE_URL = url.href;
const db = new PrismaClient({ datasourceUrl: url.href });
let companyId;
// Cron smije vidjeti isključivo poslove trenutne testne tvrtke.
global.prisma = db.$extends({
  query: { documentMailJob: { findMany({ args, query }) {
    if (args.where?.OR) args.where.companyId = companyId;
    return query(args);
  } } },
});
before(async () => {
  const [row] = await db.$queryRaw`SELECT current_database() AS db`;
  assert.equal(row.db, url.pathname.slice(1));
});
after(() => db.$disconnect());

function substitute(name, exports) {
  const id = require.resolve(name);
  require.cache[id] = { exports, id, filename: id, loaded: true };
}
const pdf = (name) => Buffer.from(`%PDF-${name}`);
substitute("@/lib/pdfStorage", { readPdf: async (name) => pdf(name) });
substitute("@/lib/auth", { getSession: async () => ({ companyId, role: "ADMIN" }) });
substitute("@/lib/registerIssue", { ensureRegisterIssuedOnLock: assert.fail });
substitute("@/lib/primkaIssue", { ensureInitialPrimkaIssued: assert.fail });
let transport;
substitute("@/lib/gmail", {
  decryptToken: () => "mock",
  sendGmailWithAttachment: (_token, _from, to, subject, _html, attachment) =>
    transport({ to, subject, pdf: attachment.data }),
});
substitute("nodemailer", {
  createTransport: () => ({
    sendMail: ({ to, subject, attachments }) => transport({ to, subject, pdf: attachments[0].content }),
  }),
});
const { pdfDigest } = require("@/lib/deliveryNoteFiles");
const { hashDocumentContent } = require("@/lib/documentContentHash");
const { buildCurrentDeliveryNoteSnapshot } = require("@/lib/deliveryNotePdf");
const { buildRegisterPdfData } = require("@/lib/pdf/workOrderDocumentBuilders");
const { enqueueDeliveryMail, processDeliveryMail, recoverDocumentMail, retryDocumentMail } = require("@/lib/documentMail");
const status = require("@/app/api/work-orders/[id]/document-mail/route");
const cron = require("@/app/api/cron/document-mail/route");
const manual = require("@/app/api/gmail/send-work-order-pdf/route");
const legacy = require("@/app/api/gmail/send-register/route");
const request = (data) => new Request("http://localhost/", { method: "POST", body: JSON.stringify(data) });

async function fixture(t, provider = "GMAIL") {
  const key = crypto.randomUUID();
  const company = await db.company.create({ data: {
    name: "Mail", serviceCode: key, oib: key, usernameSlug: "mail",
    street: "A", city: "B", postalCode: "10000", iban: "test",
    mailProvider: provider, gmailEmail: "sender@example.test", gmailAccessToken: "mock", gmailRefreshToken: "mock",
    smtpHost: "mock.invalid", smtpPort: 465, smtpUser: "smtp@example.test", smtpPassEncrypted: "mock",
  } });
  companyId = company.id;
  t.after(() => db.company.delete({ where: { id: company.id } }));
  const customer = await db.customer.create({ data: {
    companyId, type: "LEGAL", name: "Firma", email: "  A@example.test ",
  } });
  const customerId = customer.id;
  const department = await db.customerDepartment.create({ data: {
    companyId, customerId, name: "Odjel", email: "b@example.test",
  } });
  const departmentId = department.id;
  const order = await db.workOrder.create({ data: {
    companyId, customerId, departmentId, orderNumber: "123", receivedAt: new Date(), status: "LOCKED",
  } });
  const workOrderId = order.id;
  const { snapshot } = await buildRegisterPdfData(workOrderId);
  const contentSnapshot = await buildCurrentDeliveryNoteSnapshot(db, companyId, workOrderId);
  const register = await db.workOrderRegisterIssue.create({ data: {
    companyId, workOrderId, version: 1, contentHash: hashDocumentContent(snapshot), pdfStoragePath: "register",
    snapshot,
  } });
  const note = await db.deliveryNote.create({ data: {
    companyId, customerId, departmentId, workOrderId, number: "OT-1", year: 2027, seq: 1,
    contentSnapshot, contentHash: hashDocumentContent(contentSnapshot),
    pdfStoragePath: "original", signedAt: new Date(), signedRegisterIssueId: register.id,
    signedPdfStoragePath: "signed", signedPdfHash: pdfDigest(pdf("signed")),
  } });
  const input = { companyId, workOrderId, deliveryNoteId: note.id, registerIssueId: register.id };
  const sent = [];
  transport = async (message) => { sent.push(message); return { messageId: key }; };
  const context = { params: Promise.resolve({ id: workOrderId }) };
  return {
    ...input, departmentId, customerId, sent, context,
    enqueue: (tx) => enqueueDeliveryMail(tx, input),
    queue: () => db.$transaction((tx) => enqueueDeliveryMail(tx, input)),
    process: () => processDeliveryMail(companyId, note.id),
    jobs: () => db.documentMailJob.findMany({ where: { companyId }, orderBy: { documentKind: "asc" } }),
    statuses: async () => (await (await status.GET(null, context)).json()).documents,
    updateNote: (data) => db.deliveryNote.update({ where: { id: note.id }, data }),
    updateCustomer: (email) => db.customer.update({ where: { id: customerId }, data: { email } }),
    updateDepartment: (email) => db.customerDepartment.update({ where: { id: departmentId }, data: { email } }),
  };
}

test("potpis i red su atomski; dva radnika i ponovljena potvrda šalju samo dva točna PDF-a", async (t) => {
  const f = await fixture(t);
  await f.updateNote({ signedAt: null });
  await f.queue();
  assert.deepEqual(await f.jobs(), []);
  await f.updateNote({ signedAt: new Date() });
  await assert.rejects(db.$transaction(async (tx) => { await f.enqueue(tx); throw Error("rollback"); }), /rollback/);
  assert.deepEqual(await f.jobs(), []);
  await Promise.all([f.queue(), f.queue()]);
  assert.deepEqual((await f.statuses()).map((row) => row.status), ["PENDING", "PENDING"]);
  await Promise.all([f.process(), f.process(), recoverDocumentMail()]);
  await f.queue();
  await f.process();
  assert.equal(f.sent.length, 2);
  for (const msg of f.sent) {
    assert.equal(msg.to, "A@example.test, b@example.test");
    assert.deepEqual(msg.pdf, pdf(msg.subject.startsWith("Otpremnica") ? "signed" : "register"));
  }
  assert.deepEqual((await f.jobs()).map((j) => [j.documentId, j.status, j.attempts]), [
    [f.deliveryNoteId, "SENT", 1], [f.registerIssueId, "SENT", 1],
  ]);
});

test("djelomičan SMTP uspjeh: ponovi samo odbijenu adresu istog izdanja", async (t) => {
  const f = await fixture(t, "SMTP");
  transport = async (msg) => {
    f.sent.push(msg);
    return { accepted: f.sent.length === 1 ? ["a@example.test"] : msg.to.split(", ") };
  };
  await f.queue();
  await f.process();
  const row = (await f.statuses()).find((row) => row.status === "FAILED");
  assert.equal(row.documentId, f.deliveryNoteId);
  assert.match(row.error, /b@example\.test/);
  await assert.rejects(retryDocumentMail("wrong", f.workOrderId, row.retryJobId));
  await assert.rejects(retryDocumentMail(companyId, "wrong", row.retryJobId));
  const attempts = await Promise.all([1, 2].map(() => status.POST(request({ retryJobId: row.retryJobId }), f.context)));
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409]);
  assert.equal(f.sent.length, 3);
  assert.equal(f.sent[2].to, "b@example.test");
  assert.deepEqual(f.sent[2].pdf, pdf("signed"));
  assert.ok((await f.statuses()).every((row) => row.status === "SENT"));
});

test("nema adresa, ispravak i deduplikacija na oba dokumenta", async (t) => {
  const f = await fixture(t);
  await f.updateCustomer(null);
  await f.updateDepartment(null);
  await f.queue();
  await f.process();
  const [job, register] = await f.jobs();
  assert.match(job.error, /Nedostaje/);
  await f.updateCustomer("c@example.test");
  await f.updateDepartment(" C@example.test ");
  await retryDocumentMail(companyId, f.workOrderId, job.id);
  await retryDocumentMail(companyId, f.workOrderId, register.id);
  assert.deepEqual(f.sent.map((m) => m.to), ["c@example.test", "c@example.test"]);
  assert.equal(await db.emailLog.count({ where: { companyId, status: "FAILED" } }), 2);
});

test("samo odjel, predložak tvrtke i novije izdanje upisnika: bez zamjene priloga", async (t) => {
  const f = await fixture(t);
  await f.updateCustomer(null);
  await db.emailTemplate.create({ data: {
    companyId, type: "DELIVERY_NOTE", label: "Otpremnica", subject: "OT {nalog} {kupac}",
    greeting: "Pozdrav", bodyText: "Dokument", calloutText: "Tekst", closingText: "Kraj",
  } });
  await f.queue();
  const original = await db.workOrderRegisterIssue.findUniqueOrThrow({ where: { id: f.registerIssueId } });
  await db.workOrderRegisterIssue.create({ data: {
    companyId, workOrderId: f.workOrderId, version: 2, pdfStoragePath: "new",
    snapshot: original.snapshot, contentHash: original.contentHash,
  } });
  await f.process();
  assert.deepEqual(f.sent, [{ to: "b@example.test", subject: "OT 123 Firma", pdf: pdf("signed") }]);
  const [, reg] = await f.jobs();
  assert.equal(reg.status, "FAILED");
  assert.equal(reg.documentId, f.registerIssueId);
  assert.equal((await f.statuses()).find((row) => row.documentId === reg.documentId).retryJobId, null);
});

test("promijenjeni primatelji traže potvrdu, promijenjeni odjel blokira i ponavljanje", async (t) => {
  const f = await fixture(t);
  await f.queue();
  await f.updateCustomer("other@example.test");
  await f.process();
  const [job] = await f.jobs();
  assert.match(job.error, /promijenjena/);
  await db.workOrder.update({ where: { id: f.workOrderId }, data: { departmentId: null } });
  await assert.rejects(retryDocumentMail(companyId, f.workOrderId, job.id));
  assert.equal(f.sent.length, 0);
});

test("zastarjela otpremnica, izmijenjena veza upisnika i plan START ne prolaze", async (t) => {
  const f = await fixture(t);
  await f.queue();
  await f.updateNote({ supersededAt: new Date() });
  await f.process();
  assert.ok((await f.statuses()).every((row) => row.status === "FAILED" && !row.retryJobId));
  const [note, reg] = await f.jobs();
  await f.updateNote({ supersededAt: null, signedRegisterIssueId: "different" });
  await assert.rejects(retryDocumentMail(companyId, f.workOrderId, reg.id));
  await db.company.update({ where: { id: companyId }, data: { plan: "START" } });
  await assert.rejects(retryDocumentMail(companyId, f.workOrderId, note.id), /Standard/);
  assert.equal(f.sent.length, 0);
});

test("cron oporavlja pripremu, ne ponavlja nepotvrđeno slanje ili grešku transporta", async (t) => {
  const f = await fixture(t);
  await f.queue();
  const [note, reg] = await f.jobs();
  const updatedAt = new Date(0);
  await db.documentMailJob.update({ where: { id: note.id }, data: { status: "SENDING", updatedAt } });
  await db.documentMailJob.update({ where: { id: reg.id }, data: { status: "PREPARING", updatedAt } });
  transport = async (m) => { f.sent.push(m); throw Error("private debug data"); };
  process.env.CRON_SECRET = "fixture";
  assert.equal((await cron.GET(request({}))).status, 401);
  for (const handler of [cron.GET, cron.POST]) {
    const res = await handler(new Request("http://localhost", { headers: { authorization: "Bearer fixture" } }));
    assert.equal(res.status, 200);
  }
  assert.equal(f.sent.length, 1);
  assert.deepEqual(f.sent[0].pdf, pdf("register"));
  assert.ok((await f.jobs()).every((j) => j.status === "FAILED" && !j.error.includes("private")));
});

test("ručni PDF: bez pretpostavke kupca, potpis bez fallbacka, status po točnom izdanju", async (t) => {
  const f = await fixture(t);
  const { workOrderId, deliveryNoteId, registerIssueId } = f;
  const send = () => manual.POST(request({ workOrderId, deliveryNoteId, kind: "delivery-note" }));
  await f.updateNote({ customerId: null, signedAt: null });
  assert.equal((await send()).status, 409);
  await f.updateNote({ customerId: f.customerId, signedAt: new Date(), signedPdfStoragePath: null });
  assert.equal((await send()).status, 503);
  assert.equal(f.sent.length, 0);
  await f.updateNote({ signedPdfStoragePath: "signed" });
  assert.equal((await send()).status, 200);
  assert.deepEqual(f.sent[0].pdf, pdf("signed"));
  const primka = await db.workOrderPrimkaIssue.create({ data: {
    companyId, workOrderId, version: 1, pdfStoragePath: "primka", contentKey: "2027-01-01:2",
  } });
  assert.equal((await manual.POST(request({ workOrderId, kind: "primka", primkaIssueId: primka.id }))).status, 200);
  assert.equal((await legacy.POST(request({ workOrderId, registerIssueId }))).status, 200);
  assert.equal((await legacy.POST(request({ workOrderId, registerIssueId: "unknown" }))).status, 404);
  const rows = await f.statuses();
  assert.deepEqual(rows.map((r) => r.documentId).sort(), [deliveryNoteId, registerIssueId, primka.id].sort());
  assert.ok(rows.every((r) => r.status === "SENT" && r.retryJobId === null));
});
