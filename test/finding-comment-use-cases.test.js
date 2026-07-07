import test from "node:test";
import assert from "node:assert/strict";
import { addFindingComment, listFindingComments } from "../src/application/finding-comment-use-cases.js";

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

function fakePorts({ review = structuredReview, assigned = ["viewer-1"], comments = [] } = {}) {
  const calls = { add: [] };
  return {
    calls,
    ports: {
      reviews: {
        find: (id) => (review && review.id === id ? review : null),
      },
      assignments: {
        listForReview: () => assigned,
      },
      findingComments: {
        listForReview: () => comments,
        add: (reviewId, findingId, body, actor) => {
          const comment = { id: "comment-1", reviewId, findingId, body, userId: actor.id, userRole: actor.role };
          calls.add.push(comment);
          return comment;
        },
      },
    },
  };
}

test("listFindingComments enforces review access", async () => {
  const allowed = fakePorts({ comments: [{ id: "comment-1" }] });
  const result = await listFindingComments({
    actor: { id: "viewer-1", role: "viewer" },
    reviewId: "review-1",
    ports: allowed.ports,
  });

  assert.equal(result.ok, true);
  assert.deepEqual(result.comments, [{ id: "comment-1" }]);

  const denied = fakePorts({ assigned: [] });
  const deniedResult = await listFindingComments({
    actor: { id: "viewer-1", role: "viewer" },
    reviewId: "review-1",
    ports: denied.ports,
  });

  assert.deepEqual(deniedResult, { ok: false, statusCode: 403, error: "Você não tem acesso a este review." });
});

test("addFindingComment validates actor, review, finding and body", async () => {
  const unauthenticated = fakePorts();
  assert.deepEqual(await addFindingComment({
    actor: null,
    reviewId: "review-1",
    findingId: "finding-1-total-errado",
    body: "ok",
    ports: unauthenticated.ports,
  }), { ok: false, statusCode: 401, error: "Autenticação obrigatória." });

  const missing = fakePorts({ review: null });
  assert.deepEqual(await addFindingComment({
    actor: { id: "admin-1", role: "admin" },
    reviewId: "missing",
    findingId: "finding-1-total-errado",
    body: "ok",
    ports: missing.ports,
  }), { ok: false, statusCode: 404, error: "Review estruturado não encontrado." });

  const denied = fakePorts({ assigned: [] });
  assert.deepEqual(await addFindingComment({
    actor: { id: "viewer-1", role: "viewer" },
    reviewId: "review-1",
    findingId: "finding-1-total-errado",
    body: "ok",
    ports: denied.ports,
  }), { ok: false, statusCode: 403, error: "Você não tem acesso a este review." });

  const invalidFinding = fakePorts();
  assert.deepEqual(await addFindingComment({
    actor: { id: "viewer-1", role: "viewer" },
    reviewId: "review-1",
    findingId: "finding-2-nao-existe",
    body: "ok",
    ports: invalidFinding.ports,
  }), { ok: false, statusCode: 404, error: "Finding não encontrado." });

  const empty = fakePorts();
  assert.deepEqual(await addFindingComment({
    actor: { id: "viewer-1", role: "viewer" },
    reviewId: "review-1",
    findingId: "finding-1-total-errado",
    body: "   ",
    ports: empty.ports,
  }), { ok: false, statusCode: 400, error: "Comentário obrigatório." });
});

test("addFindingComment writes through port for admin and assigned viewer", async () => {
  const viewer = fakePorts();
  const viewerResult = await addFindingComment({
    actor: { id: "viewer-1", role: "viewer" },
    reviewId: "review-1",
    findingId: "finding-1-total-errado",
    body: "  Vou ajustar.  ",
    ports: viewer.ports,
  });

  assert.equal(viewerResult.ok, true);
  assert.equal(viewerResult.comment.body, "Vou ajustar.");
  assert.equal(viewer.calls.add.length, 1);

  const admin = fakePorts({ assigned: [] });
  const adminResult = await addFindingComment({
    actor: { id: "admin-1", role: "admin" },
    reviewId: "review-1",
    findingId: "finding-1-total-errado",
    body: "Obrigado.",
    ports: admin.ports,
  });

  assert.equal(adminResult.ok, true);
  assert.equal(adminResult.comment.userRole, "admin");
});
