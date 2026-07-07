import { normalizeFindingStatus } from "../finding-status.js";
import { reviewFindingIds } from "../domain/review-findings.js";

export async function updateFindingStatus({ actor, reviewId, findingId, status, ports }) {
  if (actor?.role !== "admin") {
    return { ok: false, statusCode: 403, error: "Apenas admin pode alterar status." };
  }

  const review = await ports.reviews.find(reviewId);
  if (!review || review.format !== "structured" || !review.data) {
    return { ok: false, statusCode: 404, error: "Review estruturado não encontrado." };
  }

  if (!reviewFindingIds(review.data).includes(findingId)) {
    return { ok: false, statusCode: 404, error: "Finding não encontrado." };
  }

  const normalized = normalizeFindingStatus(status);
  if (!normalized) return { ok: false, statusCode: 400, error: "Status inválido." };

  const result = await ports.findingStatus.set(review.id, findingId, normalized, actor);
  return {
    ok: true,
    findingId,
    status: result.status,
    previous: result.previous,
    changed: result.changed,
    event: result.event,
  };
}
