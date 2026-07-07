import test from "node:test";
import assert from "node:assert/strict";
import {
  buildWasmerPostgresManifest,
  envForWasmerPostgresManifest,
} from "../scripts/create-wasmer-postgres-manifest.js";

const env = {
  DATABASE_URL: "postgresql://user:secret@example.com/app?sslmode=require",
  SESSION_SECRET: "12345678901234567890123456789012",
  ADMIN_EMAIL: "admin@example.com",
  ADMIN_PASSWORD: "strong-password",
  EMAIL_FROM: "Apontiq <reviews@apontiq.com>",
};

test("wasmer postgres manifest includes required postgres envs", () => {
  const manifest = buildWasmerPostgresManifest(env);

  assert.match(manifest, /name: apontiq-review-hub/);
  assert.match(manifest, /STORE_DRIVER: 'postgres'/);
  assert.match(manifest, /DATABASE_URL: 'postgresql:\/\/user:secret@example\.com\/app\?sslmode=require'/);
  assert.match(manifest, /SESSION_SECRET: '12345678901234567890123456789012'/);
  assert.match(manifest, /ADMIN_EMAIL: 'admin@example.com'/);
  assert.match(manifest, /EMAIL_FROM: 'Apontiq <reviews@apontiq.com>'/);
  assert.doesNotMatch(manifest, /DATA_FILE/);
});

test("wasmer postgres manifest defaults safe non-secret runtime envs", () => {
  const values = envForWasmerPostgresManifest(env);

  assert.equal(values.NODE_ENV, "production");
  assert.equal(values.PORT, "4000");
  assert.equal(values.APP_LOCALE, "pt-BR");
  assert.equal(values.DATABASE_POOL_MAX, "5");
  assert.equal(values.STORE_DRIVER, "postgres");
});

test("wasmer postgres manifest escapes single quotes for yaml", () => {
  const manifest = buildWasmerPostgresManifest({
    ...env,
    EMAIL_SUBJECT: "Douglas's review",
  });

  assert.match(manifest, /EMAIL_SUBJECT: 'Douglas''s review'/);
});

