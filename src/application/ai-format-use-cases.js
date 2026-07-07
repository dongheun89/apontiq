import { randomUUID } from "node:crypto";
import { parseReviewSource, ReviewValidationError } from "../review-format.js";

const AI_NOT_CONFIGURED = "IA não configurada (defina LLM_API_KEY no .env).";
const AI_FORMAT_VALID_NOTICE = "Formatado pela IA e válido ✓ — confira e clique em Criar review.";
const AI_FORMAT_PENDING_NOTICE = "A IA formatou, mas ainda há pendências — ajuste e salve.";

export function validateReviewSourceForEditor(source) {
  try {
    parseReviewSource(source);
    return { ok: true };
  } catch (e) {
    return { ok: false, errors: e instanceof ReviewValidationError ? e.errors : [e.message] };
  }
}

export async function formatReviewForForm({ form, ports }) {
  let formatted = form.source || "";
  let errors = [];
  let notice = "";

  try {
    const settings = await ports.settings.get();
    formatted = await ports.ai.formatReview(form.source, {
      temperature: settings.temperature,
      maxTokens: settings.maxTokens,
    });
    const validation = validateReviewSourceForEditor(formatted);
    if (validation.ok) notice = AI_FORMAT_VALID_NOTICE;
    else {
      errors = validation.errors;
      notice = AI_FORMAT_PENDING_NOTICE;
    }
  } catch (e) {
    errors = [e?.name === "LlmError" ? e.message : `Erro ao formatar: ${e.message}`];
  }

  return { formatted, errors, notice };
}

export async function aiOptionsFromForm({ form, ports }) {
  const settings = await ports.settings.get();
  return {
    temperature: form.temperature ? Number(form.temperature) : settings.temperature,
    maxTokens: form.max_tokens ? Number(form.max_tokens) : settings.maxTokens,
  };
}

export async function startFormatReviewJob({ form, ports, jobs }) {
  if (!ports.ai.enabled()) return { ok: false, error: AI_NOT_CONFIGURED };
  return { ok: true, jobId: jobs.start(form.source, await aiOptionsFromForm({ form, ports })) };
}

export function getFormatReviewJob({ jobId, jobs }) {
  const job = jobs.get(jobId);
  if (!job) return { ok: false, statusCode: 404, body: { status: "notfound" } };
  return {
    ok: true,
    body: {
      status: job.status,
      result: job.result,
      errors: job.errors || [],
      elapsedMs: job.elapsedMs,
    },
  };
}

export function createAiFormatJobManager({
  formatReview,
  createId = randomUUID,
  now = () => Date.now(),
  ttlMs = 10 * 60 * 1000,
} = {}) {
  const jobs = new Map();

  function sweepJobs() {
    const cutoff = now() - ttlMs;
    for (const [id, job] of jobs) {
      if ((job.finishedAt || job.startedAt) < cutoff) jobs.delete(id);
    }
  }

  function start(source, options) {
    sweepJobs();
    const id = createId();
    const job = { status: "pending", startedAt: now() };
    jobs.set(id, job);
    formatReview(source, options)
      .then((md) => {
        const validation = validateReviewSourceForEditor(md);
        Object.assign(job, {
          status: "done",
          result: md,
          errors: validation.ok ? [] : validation.errors,
          finishedAt: now(),
        });
      })
      .catch((e) => {
        Object.assign(job, { status: "error", errors: [e.message], finishedAt: now() });
      });
    return id;
  }

  function get(id) {
    const job = jobs.get(id);
    if (!job) return null;
    return { ...job, elapsedMs: (job.finishedAt || now()) - job.startedAt };
  }

  return { start, get, sweepJobs };
}
