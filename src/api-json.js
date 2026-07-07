import { config } from "./config.js";
import { signSession, verifyPassword } from "./auth.js";
import { cookie, sendJson } from "./http.js";
import { buildPrComment } from "./pr-comment.js";
import {
  getFormatReviewJob,
  startFormatReviewJob,
  validateReviewSourceForEditor,
} from "./application/ai-format-use-cases.js";
import { addFindingComment, listFindingComments } from "./application/finding-comment-use-cases.js";
import { updateFindingStatus } from "./application/finding-status-use-cases.js";
import { sendMagicLinkInvitation } from "./application/invitation-use-cases.js";
import { consumeMagicLink, createMagicLinkForViewer, revokeMagicLink } from "./application/magic-link-use-cases.js";
import { createReviewFromForm, formList, updateReviewFromForm } from "./application/review-use-cases.js";
import { getAiSettings, updateAiSettingsFromForm } from "./application/settings-use-cases.js";

function json(res, status, body, headers = {}) {
  sendJson(res, status, body, headers);
  return true;
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

async function reviewSummary(review, ports, { includeAssignments = false } = {}) {
  const findingCount = review.format === "structured" && review.data ? review.data.findings.length : 0;
  const summary = {
    id: review.id,
    title: review.title,
    subtitle: review.subtitle,
    format: review.format,
    sourceKind: review.sourceKind,
    verdict: review.data?.verdict || null,
    findingCount,
    createdBy: review.createdBy,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  };
  if (includeAssignments) summary.assignedViewerIds = await ports.assignments.listForReview(review.id);
  return summary;
}

async function reviewDetails(review, ports, { includeAssignments = false } = {}) {
  return {
    ...(await reviewSummary(review, ports, { includeAssignments })),
    bodyHtml: review.bodyHtml,
    source: review.source,
    data: review.data,
    findingStates: await ports.findingStatus.statesForReview(review.id),
    findingStatusHistory: await ports.findingStatus.historyForReview(review.id),
    findingComments: await ports.findingComments.listForReview(review.id),
  };
}

function viewerIdsFromBody(body) {
  return formList(body.viewerIds ?? body.assignedViewerIds ?? body.viewers ?? body["viewers[]"]);
}

function reviewFormFromBody(body) {
  return {
    format: body.format || "structured",
    title: body.title || "",
    subtitle: body.subtitle || "",
    source: body.source || "",
    bodyHtml: body.bodyHtml || "",
    "viewers[]": viewerIdsFromBody(body),
  };
}

function settingsFormFromBody(body) {
  return {
    temperature: body.temperature,
    max_tokens: body.maxTokens ?? body.max_tokens,
  };
}

function aiFormFromBody(body) {
  return {
    source: body.source || "",
    temperature: body.temperature,
    max_tokens: body.maxTokens ?? body.max_tokens,
  };
}

async function reviewAccess(user, review, ports) {
  return !!review && (user?.role === "admin" || (await ports.assignments.listForReview(review.id)).includes(user?.id));
}

function requireLogin(res, user) {
  if (user) return true;
  sendJson(res, 401, { ok: false, error: "authentication_required" });
  return false;
}

function requireAdmin(res, user) {
  if (user?.role === "admin") return true;
  sendJson(res, user ? 403 : 401, { ok: false, error: user ? "admin_required" : "authentication_required" });
  return false;
}

export async function handleApiRoute({
  req,
  res,
  path,
  method,
  user,
  form,
  csrf,
  csrfCookie,
  appPorts,
  aiFormatJobs,
  absoluteUrl,
}) {
  if (!path.startsWith("/api/")) return false;
  let m;

  if (path === "/api/session" && method === "GET") {
    return json(res, 200, { ok: true, user: publicUser(user), csrf }, { "Set-Cookie": csrfCookie });
  }

  if (path === "/api/session" && method === "POST") {
    const found = await appPorts.viewers.findByEmail(form.email || "");
    if (!found || !verifyPassword(form.password || "", found.passwordHash)) {
      return json(res, 401, { ok: false, error: "invalid_credentials" });
    }
    return json(
      res,
      200,
      { ok: true, user: publicUser(found) },
      { "Set-Cookie": cookie("sid", signSession(found.id, await appPorts.auth.secret()), { maxAge: config.sessionMaxAge }) }
    );
  }

  if (path === "/api/session" && method === "DELETE") {
    if (!requireLogin(res, user)) return true;
    return json(res, 200, { ok: true }, { "Set-Cookie": cookie("sid", "", { maxAge: 0 }) });
  }

  if (path === "/api/magic-links/consume" && method === "POST") {
    const result = await consumeMagicLink({ token: form.token, ports: appPorts });
    if (!result.ok) return json(res, 400, { ok: false, error: "invalid_magic_link" });
    return json(
      res,
      200,
      { ok: true, user: publicUser(result.user), link: result.link },
      { "Set-Cookie": cookie("sid", signSession(result.user.id, await appPorts.auth.secret()), { maxAge: config.sessionMaxAge }) }
    );
  }

  if (!requireLogin(res, user)) return true;

  if (path === "/api/reviews" && method === "GET") {
    const reviews = user.role === "admin" ? await appPorts.reviews.list() : await appPorts.reviews.listForViewer(user.id);
    return json(res, 200, {
      ok: true,
      reviews: await Promise.all(reviews.map((review) => reviewSummary(review, appPorts, { includeAssignments: user.role === "admin" }))),
    });
  }

  if (path === "/api/reviews" && method === "POST") {
    if (!requireAdmin(res, user)) return true;
    const result = await createReviewFromForm({ form: reviewFormFromBody(form), createdBy: user.id, ports: appPorts });
    if (!result.ok) return json(res, 400, { ok: false, error: "validation_error", errors: result.errors });
    return json(res, 201, {
      ok: true,
      review: await reviewDetails(result.review, appPorts, { includeAssignments: true }),
      assignedViewerIds: result.assignedViewerIds,
    });
  }

  if ((m = path.match(/^\/api\/reviews\/([\w-]+)$/)) && method === "GET") {
    const review = await appPorts.reviews.find(m[1]);
    if (!review) return json(res, 404, { ok: false, error: "review_not_found" });
    if (!(await reviewAccess(user, review, appPorts))) return json(res, 403, { ok: false, error: "review_forbidden" });
    return json(res, 200, {
      ok: true,
      review: await reviewDetails(review, appPorts, { includeAssignments: user.role === "admin" }),
    });
  }

  if ((m = path.match(/^\/api\/reviews\/([\w-]+)$/)) && method === "PUT") {
    if (!requireAdmin(res, user)) return true;
    const result = await updateReviewFromForm({ reviewId: m[1], form: reviewFormFromBody(form), ports: appPorts });
    if (result.reason === "not_found") return json(res, 404, { ok: false, error: "review_not_found" });
    if (!result.ok) {
      return json(res, 400, { ok: false, error: "validation_error", errors: result.errors });
    }
    return json(res, 200, {
      ok: true,
      review: await reviewDetails(result.review, appPorts, { includeAssignments: true }),
      assignedViewerIds: result.assignedViewerIds,
    });
  }

  if ((m = path.match(/^\/api\/reviews\/([\w-]+)$/)) && method === "DELETE") {
    if (!requireAdmin(res, user)) return true;
    if (!(await appPorts.reviews.find(m[1]))) return json(res, 404, { ok: false, error: "review_not_found" });
    await appPorts.reviews.delete(m[1]);
    return json(res, 200, { ok: true });
  }

  if ((m = path.match(/^\/api\/reviews\/([\w-]+)\/assignments$/)) && method === "GET") {
    if (!requireAdmin(res, user)) return true;
    if (!(await appPorts.reviews.find(m[1]))) return json(res, 404, { ok: false, error: "review_not_found" });
    return json(res, 200, { ok: true, reviewId: m[1], viewerIds: await appPorts.assignments.listForReview(m[1]) });
  }

  if ((m = path.match(/^\/api\/reviews\/([\w-]+)\/assignments$/)) && method === "PUT") {
    if (!requireAdmin(res, user)) return true;
    if (!(await appPorts.reviews.find(m[1]))) return json(res, 404, { ok: false, error: "review_not_found" });
    const viewerIds = viewerIdsFromBody(form);
    await appPorts.assignments.set(m[1], viewerIds);
    return json(res, 200, { ok: true, reviewId: m[1], viewerIds: await appPorts.assignments.listForReview(m[1]) });
  }

  if ((m = path.match(/^\/api\/reviews\/([\w-]+)\/pr-comment$/)) && method === "GET") {
    const review = await appPorts.reviews.find(m[1]);
    if (!review) return json(res, 404, { ok: false, error: "review_not_found" });
    if (!(await reviewAccess(user, review, appPorts))) return json(res, 403, { ok: false, error: "review_forbidden" });
    return json(res, 200, { ok: true, comment: buildPrComment(review, absoluteUrl(req, `/reviews/${review.id}`), { locale: appPorts.i18n.locale() }) });
  }

  if ((m = path.match(/^\/api\/reviews\/([\w-]+)\/comments$/)) && method === "GET") {
    const result = await listFindingComments({ actor: user, reviewId: m[1], ports: appPorts });
    if (!result.ok) return json(res, result.statusCode, { ok: false, error: result.error });
    return json(res, 200, { ok: true, comments: result.comments });
  }

  if ((m = path.match(/^\/api\/reviews\/([\w-]+)\/findings\/([\w-]+)\/status$/)) && method === "PUT") {
    const result = await updateFindingStatus({
      actor: user,
      reviewId: m[1],
      findingId: m[2],
      status: form.status,
      ports: appPorts,
    });
    if (!result.ok) return json(res, result.statusCode, { ok: false, error: result.error });
    return json(res, 200, {
      ok: true,
      findingId: result.findingId,
      status: result.status,
      previous: result.previous,
      changed: result.changed,
      event: result.event,
    });
  }

  if ((m = path.match(/^\/api\/reviews\/([\w-]+)\/findings\/([\w-]+)\/comments$/)) && method === "POST") {
    const result = await addFindingComment({
      actor: user,
      reviewId: m[1],
      findingId: m[2],
      body: form.body,
      ports: appPorts,
    });
    if (!result.ok) return json(res, result.statusCode, { ok: false, error: result.error });
    return json(res, 201, { ok: true, findingId: m[2], comment: result.comment });
  }

  if (path === "/api/viewers" && method === "GET") {
    if (!requireAdmin(res, user)) return true;
    return json(res, 200, { ok: true, viewers: (await appPorts.viewers.list()).map(publicUser) });
  }

  if (path === "/api/viewers" && method === "POST") {
    if (!requireAdmin(res, user)) return true;
    if (!form.email || !form.password) return json(res, 400, { ok: false, error: "email_and_password_required" });
    if (await appPorts.viewers.findByEmail(form.email)) return json(res, 409, { ok: false, error: "viewer_already_exists" });
    const viewer = await appPorts.viewers.create({ email: form.email, password: form.password, role: "viewer" });
    return json(res, 201, { ok: true, viewer: publicUser(viewer) });
  }

  if ((m = path.match(/^\/api\/viewers\/([\w-]+)$/)) && method === "DELETE") {
    if (!requireAdmin(res, user)) return true;
    const viewer = await appPorts.viewers.find(m[1]);
    if (!viewer || viewer.role !== "viewer") return json(res, 404, { ok: false, error: "viewer_not_found" });
    await appPorts.viewers.delete(viewer.id);
    return json(res, 200, { ok: true });
  }

  if ((m = path.match(/^\/api\/viewers\/([\w-]+)\/magic-links$/)) && method === "GET") {
    if (!requireAdmin(res, user)) return true;
    const viewer = await appPorts.viewers.find(m[1]);
    if (!viewer || viewer.role !== "viewer") return json(res, 404, { ok: false, error: "viewer_not_found" });
    return json(res, 200, { ok: true, viewer: publicUser(viewer), links: await appPorts.magicLinks.activeForUser(viewer.id) });
  }

  if ((m = path.match(/^\/api\/viewers\/([\w-]+)\/magic-links$/)) && method === "POST") {
    if (!requireAdmin(res, user)) return true;
    const result = await createMagicLinkForViewer({ viewerId: m[1], actor: user, ports: appPorts });
    if (result.reason === "viewer_not_found") return json(res, 404, { ok: false, error: "viewer_not_found" });
    if (!result.ok) return json(res, 400, { ok: false, error: "magic_link_create_failed" });
    return json(res, 201, {
      ok: true,
      viewer: publicUser(result.viewer),
      token: result.token,
      link: result.link,
      magicUrl: absoluteUrl(req, `/magic/${result.token}`),
    });
  }

  if ((m = path.match(/^\/api\/viewers\/([\w-]+)\/invitations$/)) && method === "POST") {
    if (!requireAdmin(res, user)) return true;
    const result = await sendMagicLinkInvitation({
      viewerId: m[1],
      actor: user,
      ports: appPorts,
      magicUrlForToken: (token) => absoluteUrl(req, `/magic/${token}`),
    });
    if (result.reason === "viewer_not_found") return json(res, 404, { ok: false, error: "viewer_not_found" });
    if (result.reason === "email_not_configured") return json(res, 503, { ok: false, error: "email_not_configured" });
    if (!result.ok) {
      return json(res, 502, {
        ok: false,
        error: "email_send_failed",
        message: result.error,
        viewer: publicUser(result.viewer),
        token: result.token,
        link: result.link,
        magicUrl: result.magicUrl,
      });
    }
    return json(res, 201, {
      ok: true,
      sent: true,
      viewer: publicUser(result.viewer),
      token: result.token,
      link: result.link,
      magicUrl: result.magicUrl,
    });
  }

  if ((m = path.match(/^\/api\/magic-links\/([\w-]+)$/)) && method === "DELETE") {
    if (!requireAdmin(res, user)) return true;
    const result = await revokeMagicLink({ linkId: m[1], actor: user, ports: appPorts });
    return json(res, 200, { ok: true, link: result.link });
  }

  if (path === "/api/settings" && method === "GET") {
    if (!requireAdmin(res, user)) return true;
    return json(res, 200, {
      ok: true,
      settings: await getAiSettings({ ports: appPorts }),
      ai: { enabled: appPorts.ai.enabled(), model: appPorts.ai.model() },
    });
  }

  if (path === "/api/settings" && method === "PUT") {
    if (!requireAdmin(res, user)) return true;
    return json(res, 200, { ok: true, settings: await updateAiSettingsFromForm({ form: settingsFormFromBody(form), ports: appPorts }) });
  }

  if (path === "/api/ai/validate" && method === "POST") {
    if (!requireAdmin(res, user)) return true;
    return json(res, 200, validateReviewSourceForEditor(form.source));
  }

  if (path === "/api/ai/format" && method === "POST") {
    if (!requireAdmin(res, user)) return true;
    const result = await startFormatReviewJob({ form: aiFormFromBody(form), ports: appPorts, jobs: aiFormatJobs });
    if (!result.ok) return json(res, 503, { ok: false, error: result.error });
    return json(res, 202, { ok: true, jobId: result.jobId });
  }

  if ((m = path.match(/^\/api\/ai\/format\/([\w-]+)$/)) && method === "GET") {
    if (!requireAdmin(res, user)) return true;
    const result = getFormatReviewJob({ jobId: m[1], jobs: aiFormatJobs });
    return json(res, result.statusCode || 200, { ok: result.ok, ...result.body });
  }

  return json(res, 404, { ok: false, error: "api_route_not_found" });
}
