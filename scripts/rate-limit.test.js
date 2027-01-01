// node --test scripts/rate-limit.test.js
const assert = require("node:assert/strict");
const path = require("node:path");
const { registerHooks } = require("node:module");
const { test } = require("node:test");

require("ts-node").register({ project: "tsconfig.seed.json", transpileOnly: true });
registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith("@/") ? path.resolve("src", name.slice(2)) : name, context);
  },
});

delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;

const {
  checkLoginRateLimit,
  checkRateLimit,
  recordLoginFailure,
} = require("@/lib/rateLimit");

function hangingFetch(_url, init) {
  return new Promise((_resolve, reject) => {
    const signal = init?.signal;
    const fail = () => {
      const err = new Error("The operation was aborted.");
      err.name = signal?.reason?.name === "TimeoutError" ? "TimeoutError" : "AbortError";
      reject(err);
    };
    if (signal?.aborted) {
      fail();
      return;
    }
    signal?.addEventListener("abort", fail, { once: true });
  });
}

test("bez Redisa login limit koristi memoriju i ne pada otvoreno", async () => {
  const key = `login-memory-${Date.now()}`;
  const first = await checkLoginRateLimit(key);
  assert.equal(first.blocked, false);
  for (let i = 0; i < 25; i += 1) recordLoginFailure(key);
  const blocked = await checkLoginRateLimit(key);
  assert.equal(blocked.blocked, true);
});

test("bez Redisa generički limit i dalje blokira nakon praga", async () => {
  const key = `generic-memory-${Date.now()}`;
  const opts = { limit: 2, windowSec: 60 };
  assert.equal((await checkRateLimit("overlayTest", key, opts)).blocked, false);
  assert.equal((await checkRateLimit("overlayTest", key, opts)).blocked, false);
  const blocked = await checkRateLimit("overlayTest", key, opts);
  assert.equal(blocked.blocked, true);
});

test("Redis timeout pada na memoriju unutar ~1 s i ostavlja limit", async () => {
  process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
  process.env.UPSTASH_REDIS_REST_TOKEN = "test-token";

  const originalFetch = globalThis.fetch;
  const warnings = [];
  const originalWarn = console.warn;
  globalThis.fetch = hangingFetch;
  console.warn = (line) => {
    warnings.push(String(line));
  };

  try {
    const loginKey = `login-redis-timeout-${Date.now()}`;
    const started = Date.now();
    const loginRes = await checkLoginRateLimit(loginKey);
    const loginElapsed = Date.now() - started;
    assert.equal(loginRes.blocked, false);
    assert.ok(loginElapsed < 1500, `login fallback took ${loginElapsed} ms`);

    for (let i = 0; i < 25; i += 1) recordLoginFailure(loginKey);
    const loginBlocked = await checkLoginRateLimit(loginKey);
    assert.equal(loginBlocked.blocked, true);

    const genericKey = `generic-redis-timeout-${Date.now()}`;
    const opts = { limit: 1, windowSec: 60 };
    const genericStarted = Date.now();
    const firstGeneric = await checkRateLimit("timeoutScope", genericKey, opts);
    const genericElapsed = Date.now() - genericStarted;
    assert.equal(firstGeneric.blocked, false);
    assert.ok(genericElapsed < 1500, `generic fallback took ${genericElapsed} ms`);
    const secondGeneric = await checkRateLimit("timeoutScope", genericKey, opts);
    assert.equal(secondGeneric.blocked, true);

    const unavailable = warnings.filter((line) => line.includes("rate_limit_redis_unavailable"));
    assert.ok(unavailable.length >= 2, "očekivan log rate_limit_redis_unavailable");
  } finally {
    globalThis.fetch = originalFetch;
    console.warn = originalWarn;
  }
});
