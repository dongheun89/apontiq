import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseReviewSource, ReviewValidationError } from "../src/review-format.js";

test("parseReviewSource normalizes markdown review fixtures", () => {
  const source = readFileSync(new URL("../examples/sample-review.md", import.meta.url), "utf8");
  const { kind, data } = parseReviewSource(source);

  assert.equal(kind, "markdown");
  assert.equal(data.title, "PR #482 — Cadastro de assinaturas");
  assert.equal(data.repo, "acme/billing");
  assert.equal(data.pr, "482");
  assert.equal(data.verdict, "request_changes");
  assert.equal(data.findings.length, 3);
  assert.deepEqual(data.findings[0].lines, [18, 24]);
  assert.equal(data.findings[0].severity, "high");
  assert.equal(data.findings[0].suggestion.language, "ruby");
  assert.match(data.findings[0].suggestion.after, /includes\(:plan\)/);
  assert.equal(data.findings[1].suggestion.code, "amount_cents: plan.amount_cents");
});

test("parseReviewSource normalizes JSON review fixtures", () => {
  const source = readFileSync(new URL("../examples/sample-review.json", import.meta.url), "utf8");
  const { kind, data } = parseReviewSource(source);

  assert.equal(kind, "json");
  assert.equal(data.title, "PR #491 — Exportação de relatórios em CSV");
  assert.equal(data.verdict, "comment");
  assert.equal(data.findings.length, 3);
  assert.equal(data.findings[0].severity, "medium");
  assert.deepEqual(data.findings[0].lines, [12, 20]);
  assert.match(data.findings[0].suggestion.after, /CSV\.generate/);
  assert.match(data.findings[1].suggestion.code, /find_each/);
});

test("parseReviewSource reports validation errors with actionable fields", () => {
  assert.throws(
    () => parseReviewSource(JSON.stringify({ title: "", findings: [{ severity: "urgent", title: "", body: "" }] })),
    (error) => {
      assert.ok(error instanceof ReviewValidationError);
      assert.match(error.errors.join("\n"), /title: obrigatório/);
      assert.match(error.errors.join("\n"), /severity/);
      assert.match(error.errors.join("\n"), /body: obrigatório/);
      return true;
    }
  );
});
