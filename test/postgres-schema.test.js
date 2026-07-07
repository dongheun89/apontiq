import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const schemaPath = new URL("../docs/infra/postgres-schema.sql", import.meta.url);

async function readSchema() {
  return readFile(schemaPath, "utf8");
}

test("postgres schema covers current store entities", async () => {
  const schema = await readSchema();
  for (const table of [
    "schema_migrations",
    "app_meta",
    "users",
    "reviews",
    "assignments",
    "finding_states",
    "finding_status_events",
    "finding_comments",
    "magic_links",
  ]) {
    assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  }
});

test("postgres schema stores structured review data and magic link hashes", async () => {
  const schema = await readSchema();

  assert.match(schema, /data_json JSONB/);
  assert.match(schema, /CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users \(lower\(email\)\)/);
  assert.match(schema, /token_hash TEXT NOT NULL UNIQUE/);
  assert.doesNotMatch(schema, /\btoken\s+TEXT\b/i);
});

