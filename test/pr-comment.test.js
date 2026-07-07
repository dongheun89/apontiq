import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseReviewSource } from "../src/review-format.js";
import { buildPrComment } from "../src/pr-comment.js";

test("buildPrComment creates a concise structured PR comment", () => {
  const source = readFileSync(new URL("../examples/sample-review.md", import.meta.url), "utf8");
  const { data } = parseReviewSource(source);
  const comment = buildPrComment(
    { format: "structured", title: data.title, data },
    "https://apontiq.local/reviews/rev-1"
  );

  assert.match(comment, /^## Apontiq: PR #482 — Cadastro de assinaturas/m);
  assert.match(comment, /Veredito: \*\*Requer mudanças\*\*/);
  assert.match(comment, /Repo: `acme\/billing`/);
  assert.match(comment, /high: 1 · medium: 1 · low: 1/);
  assert.match(comment, /\*\*\[high · correctness\] N\+1 ao listar assinaturas/);
  assert.match(comment, /Review completo: https:\/\/apontiq\.local\/reviews\/rev-1/);
  assert.ok(comment.length < 1200);
});

test("buildPrComment localizes product labels without translating review content", () => {
  const source = readFileSync(new URL("../examples/sample-review.md", import.meta.url), "utf8");
  const { data } = parseReviewSource(source);
  const comment = buildPrComment(
    { format: "structured", title: data.title, data },
    "https://apontiq.local/reviews/rev-1",
    { locale: "en" }
  );

  assert.match(comment, /^## Apontiq: PR #482 — Cadastro de assinaturas/m);
  assert.match(comment, /Verdict: \*\*Request changes\*\*/);
  assert.match(comment, /\*\*Summary:\*\*/);
  assert.match(comment, /\*\*Findings:\*\* high: 1 · medium: 1 · low: 1/);
  assert.match(comment, /\*\*Top findings:\*\*/);
  assert.match(comment, /N\+1 ao listar assinaturas/);
  assert.match(comment, /Full review: https:\/\/apontiq\.local\/reviews\/rev-1/);
});

test("buildPrComment creates a minimal comment for legacy HTML reviews", () => {
  const comment = buildPrComment(
    { format: "html", title: "Review legado", subtitle: "Relatório importado do arquivo HTML" },
    "https://apontiq.local/reviews/html-1"
  );

  assert.match(comment, /## Apontiq: Review legado/);
  assert.match(comment, /Relatório importado do arquivo HTML/);
  assert.match(comment, /Review completo: https:\/\/apontiq\.local\/reviews\/html-1/);
});

test("buildPrComment localizes legacy HTML comments", () => {
  const comment = buildPrComment(
    { format: "html", title: "Imported report", subtitle: "Legacy HTML report" },
    "https://apontiq.local/reviews/html-1",
    { locale: "en", productName: "Apontiq" }
  );

  assert.match(comment, /## Apontiq: Imported report/);
  assert.match(comment, /Legacy HTML report/);
  assert.match(comment, /Full review: https:\/\/apontiq\.local\/reviews\/html-1/);
});
