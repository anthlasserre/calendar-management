import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { after, describe, test } from "node:test";
import pg from "pg";
import { checkReadiness } from "../src/lib/health.ts";

const require = createRequire(import.meta.url);
const { getMiddlewareMatchers } = require("next/dist/build/analysis/get-page-static-info.js");

const UNREACHABLE_DATABASE_URL = "postgres://postgres:postgres@127.0.0.1:1/none";

const pools = [];
function pingThroughPool(connectionString) {
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5_000 });
  pools.push(pool);
  return () => pool.query("SELECT 1");
}
after(() => Promise.all(pools.map((pool) => pool.end())));

describe("checkReadiness", () => {
  test("returns 200 when every dependency answers", async () => {
    const result = await checkReadiness({ database: async () => {} });
    assert.deepEqual(result, { httpStatus: 200, body: { status: "ok" } });
  });

  test("returns 503 naming the dependency that rejects", async () => {
    const result = await checkReadiness({
      database: async () => {
        throw new Error("password authentication failed for user secret");
      },
    });
    assert.deepEqual(result, {
      httpStatus: 503,
      body: { status: "unavailable", failed: ["database"] },
    });
  });

  test("returns 503 when a dependency exceeds the timeout", async () => {
    const startedAt = Date.now();
    const result = await checkReadiness(
      { database: () => new Promise(() => {}) },
      100,
    );
    assert.equal(result.httpStatus, 503);
    assert.deepEqual(result.body.failed, ["database"]);
    assert.ok(Date.now() - startedAt < 1_000);
  });

  test("returns 503 when PostgreSQL is unreachable", async () => {
    const result = await checkReadiness({
      database: pingThroughPool(UNREACHABLE_DATABASE_URL),
    });
    assert.deepEqual(result, {
      httpStatus: 503,
      body: { status: "unavailable", failed: ["database"] },
    });
  });

  test(
    "returns 200 when PostgreSQL answers",
    { skip: !process.env.TEST_DATABASE_URL && "TEST_DATABASE_URL not set" },
    async () => {
      const result = await checkReadiness({
        database: pingThroughPool(process.env.TEST_DATABASE_URL),
      });
      assert.deepEqual(result, { httpStatus: 200, body: { status: "ok" } });
    },
  );
});

describe("auth middleware matcher", () => {
  const middlewareSource = readFileSync(
    new URL("../src/middleware.ts", import.meta.url),
    "utf8",
  );
  const [matcherSource] = middlewareSource.match(/matcher:\s*\[\s*"([^"]+)"/).slice(1);
  const [{ regexp }] = getMiddlewareMatchers([matcherSource], {});
  const isProtected = (path) => new RegExp(regexp).test(path);

  test("leaves /health and /ready public", () => {
    assert.equal(isProtected("/health"), false);
    assert.equal(isProtected("/ready"), false);
  });

  test("still protects lookalike paths", () => {
    for (const path of ["/healthz", "/ready-x", "/ready/x", "/health/x", "/settings"]) {
      assert.equal(isProtected(path), true, path);
    }
  });
});
