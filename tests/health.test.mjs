import assert from "node:assert/strict";
import { test } from "node:test";
import pg from "pg";
import { checkReadiness } from "../src/lib/health.ts";

const UNREACHABLE_DATABASE_URL = "postgres://postgres:postgres@127.0.0.1:1/none";

function pingDatabase(connectionString) {
  return async () => {
    const client = new pg.Client({ connectionString });
    try {
      await client.connect();
      await client.query("SELECT 1");
    } finally {
      await client.end().catch(() => {});
    }
  };
}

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
    database: pingDatabase(UNREACHABLE_DATABASE_URL),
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
      database: pingDatabase(process.env.TEST_DATABASE_URL),
    });
    assert.deepEqual(result, { httpStatus: 200, body: { status: "ok" } });
  },
);
