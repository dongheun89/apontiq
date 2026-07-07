import test from "node:test";
import assert from "node:assert/strict";
import {
  buildReviewFieldsFromForm,
  createReviewFromForm,
  formList,
  updateReviewFromForm,
} from "../src/application/review-use-cases.js";

const markdownReview = `---
title: "PR #10 — Checkout"
subtitle: Revisao critica
---

Resumo.

## high · correctness · Total errado

O total deve vir do servidor.
`;

function fakePorts({ existingReview = null } = {}) {
  const calls = { created: [], updated: [], assignments: [] };
  return {
    calls,
    ports: {
      reviews: {
        find: (id) => (existingReview && existingReview.id === id ? existingReview : null),
        create: (fields) => {
          const review = { id: "review-1", ...fields };
          calls.created.push(review);
          return review;
        },
        update: (id, fields) => {
          const review = { id, ...fields };
          calls.updated.push(review);
          return review;
        },
      },
      assignments: {
        set: (reviewId, userIds) => calls.assignments.push({ reviewId, userIds }),
      },
      viewers: {
        list: () => [],
      },
    },
  };
}

test("formList normalizes empty, scalar and array form values", () => {
  assert.deepEqual(formList(undefined), []);
  assert.deepEqual(formList(""), []);
  assert.deepEqual(formList("viewer-1"), ["viewer-1"]);
  assert.deepEqual(formList(["viewer-1", "viewer-2"]), ["viewer-1", "viewer-2"]);
});

test("buildReviewFieldsFromForm normalizes structured markdown fields", () => {
  const result = buildReviewFieldsFromForm({ format: "structured", source: markdownReview });

  assert.equal(result.ok, true);
  assert.equal(result.fields.format, "structured");
  assert.equal(result.fields.title, "PR #10 — Checkout");
  assert.equal(result.fields.subtitle, "Revisao critica");
  assert.equal(result.fields.sourceKind, "markdown");
  assert.equal(result.fields.data.findings.length, 1);
});

test("createReviewFromForm creates review and assigns viewers through ports", async () => {
  const { calls, ports } = fakePorts();
  const result = await createReviewFromForm({
    form: {
      format: "html",
      title: "Review legado",
      subtitle: "HTML importado",
      bodyHtml: "<h1>Ok</h1>",
      "viewers[]": ["viewer-1", "viewer-2"],
    },
    createdBy: "admin-1",
    ports,
  });

  assert.equal(result.ok, true);
  assert.equal(result.review.id, "review-1");
  assert.equal(calls.created.length, 1);
  assert.equal(calls.created[0].createdBy, "admin-1");
  assert.equal(calls.created[0].format, "html");
  assert.deepEqual(calls.assignments, [{ reviewId: "review-1", userIds: ["viewer-1", "viewer-2"] }]);
});

test("createReviewFromForm returns validation errors without writing", async () => {
  const { calls, ports } = fakePorts();
  const result = await createReviewFromForm({
    form: { format: "html", title: "", bodyHtml: "", "viewers[]": "viewer-1" },
    createdBy: "admin-1",
    ports,
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "validation_error");
  assert.deepEqual(result.errors, ["Título e HTML são obrigatórios."]);
  assert.deepEqual(result.assignedViewerIds, ["viewer-1"]);
  assert.deepEqual(calls.created, []);
  assert.deepEqual(calls.assignments, []);
});

test("updateReviewFromForm updates an existing review and assignments", async () => {
  const { calls, ports } = fakePorts({ existingReview: { id: "review-7", title: "Antigo" } });
  const result = await updateReviewFromForm({
    reviewId: "review-7",
    form: {
      format: "structured",
      title: "Titulo manual",
      source: markdownReview,
      "viewers[]": "viewer-9",
    },
    ports,
  });

  assert.equal(result.ok, true);
  assert.equal(result.review.id, "review-7");
  assert.equal(calls.updated.length, 1);
  assert.equal(calls.updated[0].title, "Titulo manual");
  assert.equal(calls.updated[0].format, "structured");
  assert.deepEqual(calls.assignments, [{ reviewId: "review-7", userIds: ["viewer-9"] }]);
});

test("updateReviewFromForm reports missing review before writing", async () => {
  const { calls, ports } = fakePorts();
  const result = await updateReviewFromForm({
    reviewId: "missing",
    form: { format: "html", title: "Novo", bodyHtml: "<p>x</p>" },
    ports,
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "not_found");
  assert.deepEqual(calls.updated, []);
  assert.deepEqual(calls.assignments, []);
});
