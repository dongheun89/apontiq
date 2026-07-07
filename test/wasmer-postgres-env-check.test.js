import test from "node:test";
import assert from "node:assert/strict";
import { checkWasmerPostgresEnv } from "../scripts/wasmer-postgres-env-check.js";

const validEnv = {
  STORE_DRIVER: "postgres",
  DATABASE_URL: "postgresql://user:pass@db.example.com/app?sslmode=require",
  SESSION_SECRET: "12345678901234567890123456789012",
  ADMIN_EMAIL: "admin@example.com",
  ADMIN_PASSWORD: "strong-password",
};

test("wasmer postgres env check accepts required remote configuration", () => {
  const result = checkWasmerPostgresEnv(validEnv);

  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.summary.DATABASE_URL, "set");
  assert.equal(result.summary.DATABASE_HOST, "db.example.com");
});

test("wasmer postgres env check rejects missing database and deterministic admin envs", () => {
  const result = checkWasmerPostgresEnv({});

  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /STORE_DRIVER/);
  assert.match(result.errors.join("\n"), /DATABASE_URL/);
  assert.match(result.errors.join("\n"), /SESSION_SECRET/);
  assert.match(result.errors.join("\n"), /ADMIN_EMAIL/);
  assert.match(result.errors.join("\n"), /ADMIN_PASSWORD/);
});

test("wasmer postgres env check requires ssl for non-local database urls", () => {
  const result = checkWasmerPostgresEnv({
    ...validEnv,
    DATABASE_URL: "postgresql://user:pass@db.example.com/app",
  });

  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /sslmode=require/);
});

test("wasmer postgres env check allows local postgres without ssl", () => {
  const result = checkWasmerPostgresEnv({
    ...validEnv,
    DATABASE_URL: "postgresql://user:pass@127.0.0.1:55432/app?sslmode=disable",
  });

  assert.equal(result.ok, true);
});

