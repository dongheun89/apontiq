import { parseReviewSource, ReviewValidationError } from "../review-format.js";

export function formList(value) {
  if (Array.isArray(value)) return value;
  if (value == null || value === "") return [];
  return [value];
}

export function buildReviewFieldsFromForm(form) {
  if (form.format === "structured") {
    try {
      const { kind, data } = parseReviewSource(form.source);
      return {
        ok: true,
        fields: {
          format: "structured",
          title: (form.title || "").trim() || data.title,
          subtitle: (form.subtitle || "").trim() || data.subtitle || "",
          data,
          source: form.source,
          sourceKind: kind,
        },
      };
    } catch (e) {
      return { ok: false, errors: e instanceof ReviewValidationError ? e.errors : [e.message] };
    }
  }
  if (!form.title || !form.bodyHtml) return { ok: false, errors: ["Título e HTML são obrigatórios."] };
  return {
    ok: true,
    fields: { format: "html", title: form.title, subtitle: form.subtitle || "", bodyHtml: form.bodyHtml },
  };
}

export async function createReviewFromForm({ form, createdBy, ports }) {
  const assignedViewerIds = formList(form["viewers[]"]);
  const built = buildReviewFieldsFromForm(form);
  if (!built.ok) {
    return { ok: false, reason: "validation_error", errors: built.errors, assignedViewerIds };
  }

  const review = await ports.reviews.create({ ...built.fields, createdBy });
  await ports.assignments.set(review.id, assignedViewerIds);
  return { ok: true, review, assignedViewerIds };
}

export async function updateReviewFromForm({ reviewId, form, ports }) {
  const existingReview = await ports.reviews.find(reviewId);
  if (!existingReview) return { ok: false, reason: "not_found" };

  const assignedViewerIds = formList(form["viewers[]"]);
  const built = buildReviewFieldsFromForm(form);
  if (!built.ok) {
    return {
      ok: false,
      reason: "validation_error",
      errors: built.errors,
      existingReview,
      assignedViewerIds,
    };
  }

  const review = await ports.reviews.update(reviewId, built.fields);
  await ports.assignments.set(reviewId, assignedViewerIds);
  return { ok: true, review, assignedViewerIds };
}
