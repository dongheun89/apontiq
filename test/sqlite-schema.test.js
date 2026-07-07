import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const schemaPath = new URL("../docs/infra/sqlite-schema.sql", import.meta.url);

async function readSchema() {
  return readFile(schemaPath, "utf8");
}

function tableBlock(schema, table) {
  const match = new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\(([^;]+)\\);`, "s").exec(schema);
  assert.ok(match, `missing ${table} table`);
  return match[1];
}

test("sqlite schema covers current JSON store entities", async () => {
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

test("sqlite schema preserves access and review state constraints", async () => {
  const schema = await readSchema();
  const assignments = tableBlock(schema, "assignments");
  const reviews = tableBlock(schema, "reviews");
  const states = tableBlock(schema, "finding_states");
  const events = tableBlock(schema, "finding_status_events");
  const comments = tableBlock(schema, "finding_comments");

  assert.match(assignments, /review_id TEXT NOT NULL REFERENCES reviews\(id\) ON DELETE CASCADE/);
  assert.match(assignments, /user_id TEXT NOT NULL REFERENCES users\(id\) ON DELETE CASCADE/);
  assert.match(assignments, /UNIQUE \(review_id, user_id\)/);
  assert.match(reviews, /format TEXT NOT NULL CHECK \(format IN \('structured', 'html'\)\)/);
  assert.match(reviews, /data_json TEXT/);
  assert.match(states, /PRIMARY KEY \(review_id, finding_id\)/);
  assert.match(events, /previous_status TEXT NOT NULL/);
  assert.match(events, /next_status TEXT NOT NULL/);
  assert.match(comments, /review_id TEXT NOT NULL REFERENCES reviews\(id\) ON DELETE CASCADE/);
  assert.match(comments, /finding_id TEXT NOT NULL/);
  assert.match(comments, /body TEXT NOT NULL/);
  assert.match(comments, /created_at INTEGER NOT NULL/);
});

test("sqlite schema stores only magic link hashes", async () => {
  const schema = await readSchema();
  const magicLinks = tableBlock(schema, "magic_links");

  assert.match(magicLinks, /token_hash TEXT NOT NULL UNIQUE/);
  assert.match(magicLinks, /expires_at INTEGER NOT NULL/);
  assert.match(magicLinks, /used_at INTEGER/);
  assert.match(magicLinks, /revoked_at INTEGER/);
  assert.doesNotMatch(magicLinks, /\btoken\s+TEXT\b/i);
});
