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
const { GET: searchGET } = require("@/app/api/customers/registry-search/route");

// Keep the real in-memory limiter, but isolate quota windows and caches per test.
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
let now = Date.now();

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
  now += 7_200_000;
  t.mock.method(Date, "now", () => now);
  process.env.SUDREG_CLIENT_ID = clientId;
  process.env.SUDREG_CLIENT_SECRET = clientSecret;
  t.mock.method(auth, "getSession", async () => (signedIn ? {} : null));
  t.mock.method(auth, "requireActiveSession", async () => {
    if (!signedIn) throw new auth.AppAuthError("UNAUTHENTICATED", "Niste prijavljeni.", 401);
    return { companyId: "test-tenant" };
  });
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

function search(name = "Primjer") {
  return searchGET(new Request(`http://localhost/api/customers/registry-search?name=${encodeURIComponent(name)}`));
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
  now += 60_001; // Details expired, but the OAuth token is still valid.
  await checkError(await lookup(), 502, "SUDREG_UNAUTHORIZED");
  assert.equal((await lookup()).status, 200);
  assert.equal(calls.length, 5);
});

const oauth = () => Response.json({ access_token: token, expires_in: 3600 });
const match = { status: 1, oib: 1 };
const notFound = () => Response.json(noData, { status: 400 });

test("name search requires an active tenant before contacting Sudreg", async (t) => {
  const calls = setup(t, [], false);
  await checkError(await search(), 401, "UNAUTHENTICATED");
  assert.equal(calls.length, 0);
});

test("rejects blank, short, long and wildcard searches before contacting Sudreg", async (t) => {
  const calls = setup(t, []);
  for (const invalid of ["", "   ", "AB", "A".repeat(101), " %%% ", "Pod_ra", "Primjer%", "..."]) {
    await checkError(await search(invalid), 400, "INVALID_NAME");
  }
  assert.equal(calls.length, 0);
});

test("searches active subjects by prefix, resolving distinct verified OIBs only", async (t) => {
  const other = { ...subject, oib: 18928523252, potpuni_oib: "18928523252", tvrtka: { ime: "Primjer drugi" } };
  const calls = setup(t, [
    oauth(), Response.json([match, match, { status: 1, oib: other.oib }]),
    Response.json(subject), Response.json(other),
  ]);
  const response = await search(" Primjer ");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Cache-Control"), /no-store/);
  const item = {
    oib, name: subject.tvrtka.ime, shortName: subject.skracena_tvrtka.ime,
    address: "Primjer ulica 12 A, 10000 Zagreb", city: "Zagreb",
  };
  assert.deepEqual(await response.json(), {
    items: [item, { ...item, oib: other.potpuni_oib, name: other.tvrtka.ime }],
  });
  const { url, init } = calls[1];
  assert.equal(url.origin + url.pathname, "https://sudreg-data.gov.hr/api/javni/subjekti");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    tvrtka_naziv: "Primjer%", only_active: "1", limit: "4", no_data_error: "1",
  });
  assert.ok(init.headers.Authorization === `Bearer ${token}`);
  assert.equal(init.redirect, "error");
  assert.deepEqual(calls.slice(2).map((call) => call.url.searchParams.get("identifikator")), [oib, other.potpuni_oib]);
  const selected = await (await lookup()).json();
  assert.equal(selected.email, subject.email_adrese[0].adresa);
  assert.equal(calls.length, 4, "selection reuses the verified public result");
});

test("a fourth candidate requests refinement before any detail call", async (t) => {
  const calls = setup(t, [oauth(), Response.json(Array(4).fill(match))]);
  await checkError(await search(), 400, "SEARCH_TOO_BROAD");
  assert.equal(calls.length, 2);
});

test("only an empty search or the official no-data code returns an empty list", async (t) => {
  setup(t, [oauth(), notFound(), Response.json([])]);
  for (const q of ["Primjer", "Nepostojeći"]) {
    const response = await search(q);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { items: [] });
  }
});

test("search does not report outages, invalid IDs or missing details as no matches", async (t) => {
  setup(t, [
    oauth(), new TypeError(clientSecret), new Response(null, { status: 503 }),
    new Response(null, { status: 429 }), Response.json({}), Response.json([match, { status: 1, oib: 2 }]),
    Response.json([match]), notFound(), Response.json([match]), Response.json(subject),
  ]);
  await checkError(await search(), 503, "SUDREG_NETWORK_ERROR");
  await checkError(await search(), 502, "SUDREG_SERVER_ERROR");
  await checkError(await search(), 429, "SUDREG_RATE_LIMITED");
  for (let i = 0; i < 3; i++) await checkError(await search(), 502, "SUDREG_PARSE_FAILED");
  assert.equal((await search()).status, 200, "failed details must not be cached");
});

test("repeated name searches use a tenant-specific limit", async (t) => {
  const calls = setup(t, [oauth(), ...Array.from({ length: 11 }, notFound)]);
  for (let i = 0; i < 10; i++) assert.equal((await search()).status, 200);
  await checkError(await search(), 429, "SUDREG_RATE_LIMITED");
  assert.equal(calls.length, 11);
  auth.requireActiveSession.mock.mockImplementation(async () => ({ companyId: "other-tenant" }));
  assert.equal((await search()).status, 200);
});

test("direct lookups and searches share the six-detail budget, coalescing simultaneous requests", async (t) => {
  const calls = setup(t, [
    oauth(), ...Array.from({ length: 6 }, notFound), Response.json([match]), Response.json(subject),
  ]);
  const responses = await Promise.all([lookup(), lookup()]);
  for (const response of responses) await checkError(response, 404, "SUBJECT_NOT_FOUND");
  assert.equal(calls.length, 2);
  for (let i = 0; i < 5; i++) await checkError(await lookup(), 404, "SUBJECT_NOT_FOUND");
  await checkError(await search(), 429, "SUDREG_RATE_LIMITED");
  assert.equal(calls.length, 8);
  now += 60_001;
  assert.equal((await lookup()).status, 200);
});
