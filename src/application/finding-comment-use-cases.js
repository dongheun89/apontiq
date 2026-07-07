import { reviewFindingIds } from "../domain/review-findings.js";

const MAX_COMMENT_LENGTH = 2000;

async function canAccessReviewAsync(actor, reviewId, ports) {
  if (actor?.role === "admin") return true;
  return (await ports.assignments.listForReview(reviewId)).includes(actor?.id);
}

export async function listFindingComments({ actor, reviewId, ports }) {
  const review = await ports.reviews.find(reviewId);
  if (!review || review.format !== "structured" || !review.data) {
    return { ok: false, statusCode: 404, error: "Review estruturado não encontrado." };
  }
  if (!(await canAccessReviewAsync(actor, review.id, ports))) {
    return { ok: false, statusCode: 403, error: "Você não tem acesso a este review." };
  }
  return { ok: true, comments: await ports.findingComments.listForReview(review.id) };
}

export async function addFindingComment({ actor, reviewId, findingId, body, ports }) {
  if (!actor) return { ok: false, statusCode: 401, error: "Autenticação obrigatória." };

  const review = await ports.reviews.find(reviewId);
  if (!review || review.format !== "structured" || !review.data) {
    return { ok: false, statusCode: 404, error: "Review estruturado não encontrado." };
  }
  if (!(await canAccessReviewAsync(actor, review.id, ports))) {
    return { ok: false, statusCode: 403, error: "Você não tem acesso a este review." };
  }
  if (!reviewFindingIds(review.data).includes(findingId)) {
    return { ok: false, statusCode: 404, error: "Finding não encontrado." };
  }

  const trimmed = String(body || "").trim();
  if (!trimmed) return { ok: false, statusCode: 400, error: "Comentário obrigatório." };
  if (trimmed.length > MAX_COMMENT_LENGTH) {
    return { ok: false, statusCode: 400, error: `Comentário deve ter no máximo ${MAX_COMMENT_LENGTH} caracteres.` };
  }

  return {
    ok: true,
    comment: await ports.findingComments.add(review.id, findingId, trimmed, actor),
  };
}
