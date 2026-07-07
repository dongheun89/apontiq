import test from "node:test";
import assert from "node:assert/strict";
import {
  createAiFormatJobManager,
  formatReviewForForm,
  getFormatReviewJob,
  startFormatReviewJob,
  validateReviewSourceForEditor,
} from "../src/application/ai-format-use-cases.js";

const validMarkdown = `---
title: "PR #20 — Pagamentos"
---

## high · correctness · Total incorreto

O total deve vir do servidor.
`;

function ports({ enabled = true, settings = { temperature: 0.2, maxTokens: 8192 }, formatReview } = {}) {
  return {
    settings: {
      get: () => settings,
    },
    ai: {
      enabled: () => enabled,
      formatReview: formatReview || (async () => validMarkdown),
    },
  };
}

test("validateReviewSourceForEditor returns ok or actionable errors", () => {
  assert.deepEqual(validateReviewSourceForEditor(validMarkdown), { ok: true });

  const invalid = validateReviewSourceForEditor("");
  assert.equal(invalid.ok, false);
  assert.match(invalid.errors[0], /Conteúdo vazio/);
});

test("formatReviewForForm formats and validates source with stored settings", async () => {
  const calls = [];
  const result = await formatReviewForForm({
    form: { source: "review cru" },
    ports: ports({
      settings: { temperature: 0.45, maxTokens: 4096 },
      formatReview: async (source, options) => {
        calls.push({ source, options });
        return validMarkdown;
      },
    }),
  });

  assert.equal(result.formatted, validMarkdown);
  assert.deepEqual(result.errors, []);
  assert.match(result.notice, /Formatado pela IA e válido/);
  assert.deepEqual(calls, [{ source: "review cru", options: { temperature: 0.45, maxTokens: 4096 } }]);
});

test("formatReviewForForm reports validation errors from AI output", async () => {
  const result = await formatReviewForForm({
    form: { source: "review cru" },
    ports: ports({ formatReview: async () => "---\ntitle: Sem findings\n---\n" }),
  });

  assert.equal(result.formatted, "---\ntitle: Sem findings\n---\n");
  assert.equal(result.errors.length > 0, true);
  assert.match(result.notice, /pendências/);
});

test("formatReviewForForm preserves LLM errors for the form", async () => {
  const error = new Error("IA não configurada: defina LLM_API_KEY no .env.");
  error.name = "LlmError";
  const result = await formatReviewForForm({
    form: { source: "review cru" },
    ports: ports({ formatReview: async () => { throw error; } }),
  });

  assert.deepEqual(result.errors, ["IA não configurada: defina LLM_API_KEY no .env."]);
  assert.equal(result.formatted, "review cru");
});

test("startFormatReviewJob checks AI availability and applies form overrides", async () => {
  const disabled = await startFormatReviewJob({
    form: { source: "raw" },
    ports: ports({ enabled: false }),
    jobs: { start: () => "job-disabled" },
  });
  assert.deepEqual(disabled, { ok: false, error: "IA não configurada (defina LLM_API_KEY no .env)." });

  const calls = [];
  const enabled = await startFormatReviewJob({
    form: { source: "raw", temperature: "0.7", max_tokens: "2048" },
    ports: ports({ settings: { temperature: 0.1, maxTokens: 1000 } }),
    jobs: {
      start: (source, options) => {
        calls.push({ source, options });
        return "job-1";
      },
    },
  });

  assert.deepEqual(enabled, { ok: true, jobId: "job-1" });
  assert.deepEqual(calls, [{ source: "raw", options: { temperature: 0.7, maxTokens: 2048 } }]);
});

test("createAiFormatJobManager tracks done, error and missing jobs", async () => {
  let now = 100;
  const jobs = createAiFormatJobManager({
    createId: () => "job-1",
    now: () => now,
    formatReview: async () => validMarkdown,
  });

  const id = jobs.start("raw", { temperature: 0.2, maxTokens: 8192 });
  assert.equal(id, "job-1");
  assert.equal(jobs.get(id).status, "pending");

  now = 175;
  await Promise.resolve();
  await Promise.resolve();

  const done = getFormatReviewJob({ jobId: id, jobs });
  assert.equal(done.ok, true);
  assert.equal(done.body.status, "done");
  assert.equal(done.body.result, validMarkdown);
  assert.deepEqual(done.body.errors, []);
  assert.equal(done.body.elapsedMs, 75);

  const missing = getFormatReviewJob({ jobId: "missing", jobs });
  assert.deepEqual(missing, { ok: false, statusCode: 404, body: { status: "notfound" } });
});

test("createAiFormatJobManager stores async errors", async () => {
  const jobs = createAiFormatJobManager({
    createId: () => "job-error",
    formatReview: async () => { throw new Error("timeout"); },
  });

  jobs.start("raw", {});
  await Promise.resolve();
  await Promise.resolve();

  const result = getFormatReviewJob({ jobId: "job-error", jobs });
  assert.equal(result.ok, true);
  assert.equal(result.body.status, "error");
  assert.deepEqual(result.body.errors, ["timeout"]);
});
