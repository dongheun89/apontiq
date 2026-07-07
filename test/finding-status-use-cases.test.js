import test from "node:test";
import assert from "node:assert/strict";
import { updateFindingStatus } from "../src/application/finding-status-use-cases.js";

const structuredReview = {
  id: "review-1",
  format: "structured",
  data: {
    title: "Review",
    findings: [
      {
        severity: "high",
        title: "Total errado",
        body: "Calcule total no servidor.",
      },
    ],
  },
};

function fakePorts({ review = structuredReview } = {}) {
  const calls = { status: [] };
  return {
    calls,
    ports: {
      reviews: {
        find: (id) => (review && review.id === id ? review : null),
      },
      findingStatus: {
        set: (reviewId, findingId, status, actor) => {
          calls.status.push({ reviewId, findingId, status, actor });
          return {
            status,
            previous: "open",
            changed: true,
            event: { findingId, from: "open", to: status, userId: actor.id, userRole: actor.role },
          };
        },
      },
    },
  };
}

test("updateFindingStatus rejects non-admin actors before writing", async () => {
  const { calls, ports } = fakePorts();
  const result = await updateFindingStatus({
    actor: { id: "viewer-1", role: "viewer" },
    reviewId: "review-1",
    findingId: "finding-1-total-errado",
    status: "resolved",
    ports,
  });

  assert.deepEqual(result, { ok: false, statusCode: 403, error: "Apenas admin pode alterar status." });
  assert.deepEqual(calls.status, []);
});

test("updateFindingStatus reports missing or non-structured review", async () => {
  const missing = fakePorts({ review: null });
  const result = await updateFindingStatus({
    actor: { id: "admin-1", role: "admin" },
    reviewId: "missing",
    findingId: "finding-1-total-errado",
    status: "resolved",
    ports: missing.ports,
  });

  assert.deepEqual(result, { ok: false, statusCode: 404, error: "Review estruturado não encontrado." });
  assert.deepEqual(missing.calls.status, []);
});

test("updateFindingStatus validates finding id and status before writing", async () => {
  const missingFinding = fakePorts();
  const findingResult = await updateFindingStatus({
    actor: { id: "admin-1", role: "admin" },
    reviewId: "review-1",
    findingId: "finding-2-nao-existe",
    status: "resolved",
    ports: missingFinding.ports,
  });

  assert.deepEqual(findingResult, { ok: false, statusCode: 404, error: "Finding não encontrado." });
  assert.deepEqual(missingFinding.calls.status, []);

  const invalidStatus = fakePorts();
  const statusResult = await updateFindingStatus({
    actor: { id: "admin-1", role: "admin" },
    reviewId: "review-1",
    findingId: "finding-1-total-errado",
    status: "done",
    ports: invalidStatus.ports,
  });

  assert.deepEqual(statusResult, { ok: false, statusCode: 400, error: "Status inválido." });
  assert.deepEqual(invalidStatus.calls.status, []);
});

test("updateFindingStatus normalizes status and writes through port", async () => {
  const { calls, ports } = fakePorts();
  const result = await updateFindingStatus({
    actor: { id: "admin-1", role: "admin" },
    reviewId: "review-1",
    findingId: "finding-1-total-errado",
    status: "resolved",
    ports,
  });

  assert.equal(result.ok, true);
  assert.equal(result.findingId, "finding-1-total-errado");
  assert.equal(result.status, "resolved");
  assert.equal(result.previous, "open");
  assert.equal(result.changed, true);
  assert.deepEqual(calls.status, [
    {
      reviewId: "review-1",
      findingId: "finding-1-total-errado",
      status: "resolved",
      actor: { id: "admin-1", role: "admin" },
    },
  ]);
});
