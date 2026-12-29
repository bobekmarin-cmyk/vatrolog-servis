// Node 22.15+: node --test scripts/registry-lookup.test.js
// Exercise the Next handler, OIB validation and Sudreg client without a DB or network.
const assert = require("node:assert/strict");
const path = require("node:path");
const { registerHooks } = require("node:module");
const { test } = require("node:test");
const { randomUUID } = require("node:crypto");

require("ts-node").register({ project: "tsconfig.seed.json", transpileOnly: true });
registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith("@/") ? path.resolve("src", name.slice(2)) : name, context);
  },
});
const auth = require("@/lib/auth");
const { GET } = require("@/app/api/customers/registry-lookup/route");

const oib = "00000000001";
const subject = {
  potpuni_oib: oib,
  oib: 1,
  tvrtka: { ime: "Primjer društvo s ograničenom odgovornošću" },
  skracena_tvrtka: { ime: "Primjer d.o.o." },
  sjediste: {
    ulica: "Primjer ulica",
    kucni_broj: 12,
    kucni_podbroj: "A",
    naziv_naselja: "Zagreb",
    postanski_broj: 10000,
  },
  email_adrese: [{ adresa: "kontakt@example.test" }],
};
const token = randomUUID();
const clientId = `${randomUUID()}..`;
const clientSecret = `${randomUUID()}..`;

function setup(t, replies, signedIn = true) {
  process.env.SUDREG_CLIENT_ID = clientId;
  process.env.SUDREG_CLIENT_SECRET = clientSecret;
  t.mock.method(auth, "getSession", async () => (signedIn ? {} : null));
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, init });
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return reply;
  });
  t.after(() => assert.equal(replies.length, 0, "unused mocked responses"));
  return calls;
}

function lookup(input = oib) {
  return GET(new Request(`http://localhost/api/customers/registry-lookup?oib=${input}`));
}

async function checkError(response, status, code) {
  assert.equal(response.status, status);
  const body = await response.json();
  assert.deepEqual(Object.keys(body).sort(), ["code", "error"]);
  assert.equal(body.code, code);
  assert.ok(body.error && !body.error.includes(token) && !body.error.includes(clientSecret));
}

test("rejects a missing session before contacting Sudreg", async (t) => {
  const calls = setup(t, [], false);
  await checkError(await lookup(), 401, "UNAUTHENTICATED");
  assert.equal(calls.length, 0);
});

test("rejects malformed input and a bad check digit locally", async (t) => {
  const calls = setup(t, []);
  for (const invalid of ["", `x${oib}`, "00000000002"]) {
    await checkError(await lookup(invalid), 400, "INVALID_OIB");
  }
  assert.equal(calls.length, 0);
});

test("missing configuration is not a missing subject", async (t) => {
  const calls = setup(t, []);
  delete process.env.SUDREG_CLIENT_SECRET;
  await checkError(await lookup(), 503, "SUDREG_NOT_CONFIGURED");
  assert.equal(calls.length, 0);
});

test("uses OAuth Basic verbatim, the v3 endpoint and the original flat result", async (t) => {
  const calls = setup(t, [Response.json({ access_token: token }), Response.json(subject)]);
  const response = await lookup();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    oib,
    name: subject.tvrtka.ime,
    shortName: subject.skracena_tvrtka.ime,
    street: "Primjer ulica 12 A",
    city: "Zagreb",
    postalCode: "10000",
    address: "Primjer ulica 12 A, 10000 Zagreb",
    email: "kontakt@example.test",
  });
  assert.equal(calls.length, 2);
  const [oauth, details] = calls;
  assert.equal(oauth.url.href, "https://sudreg-data.gov.hr/api/oauth/token");
  assert.equal(oauth.init.method, "POST");
  assert.equal(oauth.init.body, "grant_type=client_credentials");
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  assert.ok(oauth.init.headers.Authorization === `Basic ${basic}`);
  assert.equal(details.url.origin + details.url.pathname, "https://sudreg-data.gov.hr/api/javni/detalji_subjekta");
  assert.deepEqual(Object.fromEntries(details.url.searchParams), {
    tip_identifikatora: "oib",
    identifikator: oib,
    no_data_error: "1",
  });
  assert.ok(details.init.headers.Authorization === `Bearer ${token}`);
  for (const { init } of calls) {
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    assert.ok(init.signal instanceof AbortSignal);
  }
});

test("preserves leading zeros and never fills missing fields from unrelated records", async (t) => {
  setup(t, [
    Response.json({ access_token: token }),
    Response.json({
      oib: 1,
      tvrtka: subject.tvrtka,
      sjediste: { naziv_opcine: "Zagreb" },
      podruznice: [subject],
    }),
  ]);
  assert.deepEqual(await (await lookup()).json(), {
    oib, name: subject.tvrtka.ime, address: "Zagreb", city: "Zagreb",
    shortName: null, email: null, street: null, postalCode: null,
  });
});

const noData = { error_code: 505 };
for (const [phase, reply, status, code] of [
  ["details", Response.json(noData, { status: 400 }), 404, "SUBJECT_NOT_FOUND"],
  ["details", Response.json([noData], { status: 400 }), 404, "SUBJECT_NOT_FOUND"],
  ["details", Response.json({ error_code: 500 }, { status: 400 }), 502, "SUDREG_BAD_REQUEST"],
  ["details", Response.json(noData, { status: 404 }), 502, "SUDREG_SERVER_ERROR"],
  ["details", Response.json(noData, { status: 500 }), 502, "SUDREG_SERVER_ERROR"],
  ["details", new Response(null, { status: 403 }), 502, "SUDREG_UNAUTHORIZED"],
  ["details", new Response(null, { status: 429 }), 429, "SUDREG_RATE_LIMITED"],
  ["details", new DOMException("timeout", "TimeoutError"), 503, "SUDREG_NETWORK_ERROR"],
  ["details", new Response("<html>"), 502, "SUDREG_PARSE_FAILED"],
  ["details", Response.json({}), 502, "SUDREG_PARSE_FAILED"],
  ["details", Response.json({ ...subject, oib: 2 }), 502, "SUDREG_PARSE_FAILED"],
  ["details", Response.json({ ...subject, tvrtka: null }), 502, "SUDREG_PARSE_FAILED"],
  ["token", Response.json(noData, { status: 400 }), 502, "SUDREG_BAD_REQUEST"],
  ["token", Response.json({ error: "invalid_client" }, { status: 400 }), 502, "SUDREG_UNAUTHORIZED"],
  ["token", new Response(null, { status: 401 }), 502, "SUDREG_UNAUTHORIZED"],
  ["token", new Response(null, { status: 429 }), 429, "SUDREG_RATE_LIMITED"],
  ["token", new Response(null, { status: 503 }), 502, "SUDREG_SERVER_ERROR"],
  ["token", new TypeError(clientSecret), 503, "SUDREG_NETWORK_ERROR"],
  ["token", Response.json({}), 502, "SUDREG_PARSE_FAILED"],
]) {
  test(`${phase}: ${reply.status ?? reply.name} → ${code}`, async (t) => {
    const replies = phase === "details" ? [Response.json({ access_token: token }), reply] : [reply];
    const expectedCalls = replies.length;
    const calls = setup(t, replies);
    await checkError(await lookup(), status, code);
    assert.equal(calls.length, expectedCalls);
  });
}

test("reuses an unexpired token and drops it after an authorization error", async (t) => {
  const calls = setup(t, [
    Response.json({ access_token: token, expires_in: 3600 }),
    Response.json(subject),
    new Response(null, { status: 401 }),
    Response.json({ access_token: randomUUID() }),
    Response.json(subject),
  ]);
  assert.equal((await lookup()).status, 200);
  await checkError(await lookup(), 502, "SUDREG_UNAUTHORIZED");
  assert.equal((await lookup()).status, 200);
  assert.equal(calls.length, 5);
});
