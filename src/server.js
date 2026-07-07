import http from "node:http";
import { config } from "./config.js";
import { verifySession, verifyPassword, signSession, csrfOk, newCsrf } from "./auth.js";
import { parseCookies, readBody, parseRequestBody, send, sendJson, sendText, redirect, cookie } from "./http.js";
import * as views from "./views.js";
import { handleApiRoute } from "./api-json.js";
import {
  createAiFormatJobManager,
  formatReviewForForm,
  getFormatReviewJob,
  startFormatReviewJob,
  validateReviewSourceForEditor,
} from "./application/ai-format-use-cases.js";
import { addFindingComment } from "./application/finding-comment-use-cases.js";
import { updateFindingStatus } from "./application/finding-status-use-cases.js";
import { sendMagicLinkInvitation } from "./application/invitation-use-cases.js";
import { consumeMagicLink, createMagicLinkForViewer, revokeMagicLink } from "./application/magic-link-use-cases.js";
import { createReviewFromForm, formList, updateReviewFromForm } from "./application/review-use-cases.js";
import { getAiSettings, updateAiSettingsFromForm } from "./application/settings-use-cases.js";
import { createApplicationRuntime } from "./infrastructure/application-runtime.js";
import { renderReviewDoc } from "./render-review.js";
import { buildPrComment } from "./pr-comment.js";

const runtime = await createApplicationRuntime();
const seeded = runtime.seeded;
const appPorts = runtime.ports;
const aiFormatJobs = createAiFormatJobManager({ formatReview: appPorts.ai.formatReview });

async function reviewFormView(args) {
  return views.reviewForm({
    ...args,
    aiEnabled: appPorts.ai.enabled(),
    aiSettings: await getAiSettings({ ports: appPorts }),
  });
}

async function currentUser(req) {
  const cookies = parseCookies(req);
  const uid = verifySession(cookies.sid, await appPorts.auth.secret());
  return uid ? appPorts.auth.findUser(uid) : null;
}

function absoluteUrl(req, path) {
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const forwardedHost = String(req.headers["x-forwarded-host"] || "").split(",")[0].trim();
  const proto = forwardedProto || (req.socket.encrypted ? "https" : "http");
  const host = forwardedHost || req.headers.host || `localhost:${config.port}`;
  return `${proto}://${host}${path}`;
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    console.error(err);
    if (!res.headersSent) send(res, 500, views.errorPage("Erro interno."));
  });
});

async function handle(req, res) {
  const url = new URL(req.url, "http://localhost");
  const path = url.pathname;
  const method = req.method;
  const user = await currentUser(req);

  const cookies = parseCookies(req);
  const csrf = cookies.csrf || newCsrf();
  const csrfCookie = cookie("csrf", csrf, { httpOnly: false, maxAge: config.sessionMaxAge });
  let m;

  if (path === "/healthz" && method === "GET") {
    try {
      const health = await appPorts.storage.health();
      return sendJson(res, 200, { ok: true, service: "apontiq", ...health });
    } catch (e) {
      return sendJson(res, 503, { ok: false, service: "apontiq", storage: config.storeDriver, error: e.message });
    }
  }

  // Corpo + verificação CSRF (double-submit) para toda mutação.
  let form = {};
  const isMutation = !["GET", "HEAD", "OPTIONS"].includes(method);
  if (isMutation) {
    let raw;
    try {
      raw = await readBody(req, config.maxBodyBytes);
    } catch {
      if (path.startsWith("/api/")) return sendJson(res, 413, { ok: false, error: "body_too_large" });
      return send(res, 413, views.errorPage("Conteúdo muito grande."));
    }
    try {
      form = parseRequestBody(raw, req.headers["content-type"] || "");
    } catch {
      if (path.startsWith("/api/")) return sendJson(res, 400, { ok: false, error: "invalid_request_body" });
      return send(res, 400, views.errorPage("Corpo inválido. Recarregue e tente de novo."));
    }
    const csrfToken = req.headers["x-csrf-token"] || form._csrf;
    if (!csrfOk(cookies.csrf, csrfToken)) {
      if (path.startsWith("/api/")) return sendJson(res, 403, { ok: false, error: "csrf_failed" });
      return send(res, 403, views.errorPage("Falha de verificação (CSRF). Recarregue e tente de novo."));
    }
  }

  if (path.startsWith("/api/")) {
    return handleApiRoute({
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
    });
  }

  // --- Rotas públicas --------------------------------------------------------
  if (path === "/login" && method === "GET") {
    if (user) return redirect(res, "/");
    return send(res, 200, views.loginPage({ csrf, error: url.searchParams.get("e") }), {
      "Set-Cookie": csrfCookie,
    });
  }
  if (path === "/login" && method === "POST") {
    const u = await appPorts.viewers.findByEmail(form.email || "");
    if (!u || !verifyPassword(form.password || "", u.passwordHash)) {
      return redirect(res, "/login?e=1", [csrfCookie]);
    }
    return redirect(res, "/", [cookie("sid", signSession(u.id, await appPorts.auth.secret()), { maxAge: config.sessionMaxAge })]);
  }
  if (path === "/logout" && method === "POST") {
    return redirect(res, "/login", [cookie("sid", "", { maxAge: 0 })]);
  }
  if ((m = path.match(/^\/magic\/([A-Za-z0-9_-]+)$/)) && method === "GET") {
    const result = await consumeMagicLink({ token: m[1], ports: appPorts });
    if (!result.ok) return send(res, 400, views.errorPage("Magic link inválido, expirado, usado ou revogado."));
    return redirect(res, "/", [cookie("sid", signSession(result.user.id, await appPorts.auth.secret()), { maxAge: config.sessionMaxAge })]);
  }

  // --- A partir daqui exige login -------------------------------------------
  if (!user) return redirect(res, "/login");

  if (path === "/" && method === "GET") {
    if (user.role === "admin") return redirect(res, "/admin");
    return send(res, 200, views.viewerHome({ user, reviews: await appPorts.reviews.listForViewer(user.id), csrf }), {
      "Set-Cookie": csrfCookie,
    });
  }

  // Ver um review (admin ou atribuído)
  if ((m = path.match(/^\/reviews\/([\w-]+)$/)) && method === "GET") {
    const r = await appPorts.reviews.find(m[1]);
    if (!r) return send(res, 404, views.errorPage("Review não encontrado.", user));
    if (user.role !== "admin" && !(await appPorts.assignments.listForReview(r.id)).includes(user.id)) {
      return send(res, 403, views.errorPage("Você não tem acesso a este review.", user));
    }
    return send(res, 200, views.reviewView({ user, review: r, csrf }), { "Set-Cookie": csrfCookie });
  }

  // Comentário curto em Markdown para colar no PR.
  if ((m = path.match(/^\/reviews\/([\w-]+)\/pr-comment$/)) && method === "GET") {
    const r = await appPorts.reviews.find(m[1]);
    if (!r) return sendText(res, 404, "not found");
    if (user.role !== "admin" && !(await appPorts.assignments.listForReview(r.id)).includes(user.id)) return sendText(res, 403, "forbidden");
    return sendText(res, 200, buildPrComment(r, absoluteUrl(req, `/reviews/${r.id}`), { locale: appPorts.i18n.locale() }));
  }

  // HTML bruto do review (carregado no iframe), mesmo controle de acesso
  if ((m = path.match(/^\/reviews\/([\w-]+)\/raw$/)) && method === "GET") {
    const r = await appPorts.reviews.find(m[1]);
    if (!r) return send(res, 404, "not found");
    if (user.role !== "admin" && !(await appPorts.assignments.listForReview(r.id)).includes(user.id)) return send(res, 403, "forbidden");
    if (r.format === "structured" && r.data) {
      return send(res, 200, renderReviewDoc(r.data, {
        findingStates: await appPorts.findingStatus.statesForReview(r.id),
        findingStatusHistory: await appPorts.findingStatus.historyForReview(r.id),
        findingComments: await appPorts.findingComments.listForReview(r.id),
        canEditStatus: user.role === "admin" && url.searchParams.get("embedded") === "1",
        canComment: url.searchParams.get("embedded") === "1",
      }));
    }
    const isFullDoc = /^\s*(<!doctype|<html)/i.test(r.bodyHtml);
    const html = isFullDoc
      ? r.bodyHtml
      : `<!doctype html><html lang="pt-br"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>${r.bodyHtml}</body></html>`;
    return send(res, 200, html);
  }

  if ((m = path.match(/^\/reviews\/([\w-]+)\/findings\/([\w-]+)\/status$/)) && method === "POST") {
    const result = await updateFindingStatus({
      actor: user,
      reviewId: m[1],
      findingId: m[2],
      status: form.status,
      ports: appPorts,
    });
    if (!result.ok) return sendJson(res, result.statusCode, { ok: false, error: result.error });
    return sendJson(res, 200, {
      ok: true,
      findingId: result.findingId,
      status: result.status,
      previous: result.previous,
      changed: result.changed,
      event: result.event,
    });
  }

  if ((m = path.match(/^\/reviews\/([\w-]+)\/findings\/([\w-]+)\/comments$/)) && method === "POST") {
    const result = await addFindingComment({
      actor: user,
      reviewId: m[1],
      findingId: m[2],
      body: form.body,
      ports: appPorts,
    });
    if (!result.ok) return sendJson(res, result.statusCode, { ok: false, error: result.error });
    return sendJson(res, 200, { ok: true, findingId: m[2], comment: result.comment });
  }

  // --- Área admin ------------------------------------------------------------
  if (user.role !== "admin") return send(res, 403, views.errorPage("Acesso restrito ao admin.", user));

  // --- APIs do editor (AJAX/JSON) --------------------------------------------
  // Validação rápida do review (sem IA) — o modal chama antes de salvar.
  if (path === "/admin/ai/validate" && method === "POST") {
    return sendJson(res, 200, validateReviewSourceForEditor(form.source));
  }

  // Inicia a formatação por IA (assíncrona) → devolve { jobId }.
  if (path === "/admin/ai/format" && method === "POST") {
    const result = await startFormatReviewJob({ form, ports: appPorts, jobs: aiFormatJobs });
    if (!result.ok) return sendJson(res, 200, { error: result.error });
    return sendJson(res, 200, { jobId: result.jobId });
  }

  // Status do job de formatação (polling).
  if ((m = path.match(/^\/admin\/ai\/format\/([\w-]+)$/)) && method === "GET") {
    const result = getFormatReviewJob({ jobId: m[1], jobs: aiFormatJobs });
    return sendJson(res, result.statusCode || 200, result.body);
  }

  if (path === "/admin" && method === "GET") {
    const reviews = await appPorts.reviews.list();
    const viewers = await appPorts.viewers.list();
    const assigneesByReview = new Map(await Promise.all(
      reviews.map(async (review) => [review.id, await appPorts.assignments.listForReview(review.id)])
    ));
    const activeLinksByViewer = new Map(await Promise.all(
      viewers.map(async (viewer) => [viewer.id, await appPorts.magicLinks.activeForUser(viewer.id)])
    ));
    return send(
      res,
      200,
      views.adminHome({
        user,
        reviews,
        viewers,
        csrf,
        assigneesFor: (reviewId) => assigneesByReview.get(reviewId) || [],
        magicLinksFor: (viewerId) => activeLinksByViewer.get(viewerId) || [],
        settings: await getAiSettings({ ports: appPorts }),
        aiEnabled: appPorts.ai.enabled(),
        llmModel: appPorts.ai.model(),
        emailInvitesEnabled: appPorts.email.enabled(),
      }),
      { "Set-Cookie": csrfCookie }
    );
  }

  if (path === "/admin/docs" && method === "GET") {
    return send(res, 200, views.docsPage({ user, csrf }), { "Set-Cookie": csrfCookie });
  }

  // Formata o review colado usando a IA (só normaliza; não salva).
  if (path === "/admin/reviews/format" && method === "POST") {
    const result = await formatReviewForForm({ form, ports: appPorts });
    return send(
      res,
      200,
      await reviewFormView({
        user,
        review: null,
        viewers: await appPorts.viewers.list(),
        assigned: formList(form["viewers[]"]),
        csrf,
        errors: result.errors,
        notice: result.notice,
        draft: { ...form, format: "structured", source: result.formatted },
      }),
      { "Set-Cookie": csrfCookie }
    );
  }

  if (path === "/admin/reviews/new" && method === "GET") {
    return send(res, 200, await reviewFormView({ user, review: null, viewers: await appPorts.viewers.list(), assigned: [], csrf }), {
      "Set-Cookie": csrfCookie,
    });
  }

  if (path === "/admin/reviews" && method === "POST") {
    const result = await createReviewFromForm({ form, createdBy: user.id, ports: appPorts });
    if (!result.ok) {
      return send(
        res,
        400,
        await reviewFormView({
          user,
          review: null,
          viewers: await appPorts.viewers.list(),
          assigned: result.assignedViewerIds,
          csrf,
          errors: result.errors,
          draft: form,
        }),
        { "Set-Cookie": csrfCookie }
      );
    }
    return redirect(res, `/admin/reviews/${result.review.id}/success`);
  }

  if ((m = path.match(/^\/admin\/reviews\/([\w-]+)\/success$/)) && method === "GET") {
    const r = await appPorts.reviews.find(m[1]);
    if (!r) return send(res, 404, views.errorPage("Review não encontrado.", user));
    const assignedIds = new Set(await appPorts.assignments.listForReview(r.id));
    const assignedViewers = (await appPorts.viewers.list()).filter((v) => assignedIds.has(v.id));
    return send(
      res,
      200,
      views.reviewSuccess({
        user,
        review: r,
        viewers: assignedViewers,
        csrf,
        reviewUrl: absoluteUrl(req, `/reviews/${r.id}`),
      }),
      { "Set-Cookie": csrfCookie }
    );
  }

  if ((m = path.match(/^\/admin\/reviews\/([\w-]+)\/edit$/)) && method === "GET") {
    const r = await appPorts.reviews.find(m[1]);
    if (!r) return send(res, 404, views.errorPage("Review não encontrado.", user));
    return send(
      res,
      200,
      await reviewFormView({
        user,
        review: r,
        viewers: await appPorts.viewers.list(),
        assigned: await appPorts.assignments.listForReview(r.id),
        csrf,
      }),
      { "Set-Cookie": csrfCookie }
    );
  }

  if ((m = path.match(/^\/admin\/reviews\/([\w-]+)\/delete$/)) && method === "POST") {
    await appPorts.reviews.delete(m[1]);
    return redirect(res, "/admin");
  }

  if ((m = path.match(/^\/admin\/reviews\/([\w-]+)$/)) && method === "POST") {
    const result = await updateReviewFromForm({ reviewId: m[1], form, ports: appPorts });
    if (result.reason === "not_found") return send(res, 404, views.errorPage("Review não encontrado.", user));
    if (!result.ok) {
      return send(
        res,
        400,
        await reviewFormView({
          user,
          review: result.existingReview,
          viewers: await appPorts.viewers.list(),
          assigned: result.assignedViewerIds,
          csrf,
          errors: result.errors,
          draft: form,
        }),
        { "Set-Cookie": csrfCookie }
      );
    }
    return redirect(res, "/admin");
  }

  if (path === "/admin/settings" && method === "POST") {
    await updateAiSettingsFromForm({ form, ports: appPorts });
    return redirect(res, "/admin");
  }

  if (path === "/admin/users" && method === "POST") {
    if (form.email && form.password && !(await appPorts.viewers.findByEmail(form.email))) {
      await appPorts.viewers.create({ email: form.email, password: form.password, role: "viewer" });
    }
    return redirect(res, "/admin");
  }

  if ((m = path.match(/^\/admin\/users\/([\w-]+)\/delete$/)) && method === "POST") {
    await appPorts.viewers.delete(m[1]);
    return redirect(res, "/admin");
  }

  if ((m = path.match(/^\/admin\/users\/([\w-]+)\/magic-links$/)) && method === "POST") {
    const result = await createMagicLinkForViewer({ viewerId: m[1], actor: user, ports: appPorts });
    if (result.reason === "viewer_not_found") return send(res, 404, views.errorPage("Viewer não encontrado.", user));
    if (!result.ok) return send(res, 400, views.errorPage("Não foi possível gerar magic link.", user));
    return send(
      res,
      200,
      views.magicLinkCreated({
        user,
        viewer: result.viewer,
        csrf,
        magicUrl: absoluteUrl(req, `/magic/${result.token}`),
        link: result.link,
      }),
      { "Set-Cookie": csrfCookie }
    );
  }

  if ((m = path.match(/^\/admin\/users\/([\w-]+)\/invitations$/)) && method === "POST") {
    const result = await sendMagicLinkInvitation({
      viewerId: m[1],
      actor: user,
      ports: appPorts,
      magicUrlForToken: (token) => absoluteUrl(req, `/magic/${token}`),
    });
    if (result.reason === "viewer_not_found") return send(res, 404, views.errorPage("Viewer não encontrado.", user));
    if (result.reason === "email_not_configured") {
      return send(res, 400, views.errorPage("Envio de email não configurado. Use magic link manual ou defina EMAIL_PROVIDER_URL.", user));
    }
    return send(
      res,
      200,
      views.magicLinkCreated({
        user,
        viewer: result.viewer,
        csrf,
        magicUrl: result.magicUrl,
        link: result.link,
        delivery: result.ok
          ? { sent: true }
          : { sent: false, error: result.error || "Não foi possível enviar o email." },
      }),
      { "Set-Cookie": csrfCookie }
    );
  }

  if ((m = path.match(/^\/admin\/magic-links\/([\w-]+)\/revoke$/)) && method === "POST") {
    await revokeMagicLink({ linkId: m[1], actor: user, ports: appPorts });
    return redirect(res, "/admin");
  }

  return send(res, 404, views.errorPage("Página não encontrada.", user));
}

server.listen(config.port, () => {
  console.log(`\n  ▸ Apontiq em  http://localhost:${config.port}`);
  if (seeded) {
    console.log(`  ▸ Admin:  ${seeded.email}`);
    console.log(
      seeded.generated
        ? `  ▸ Senha (gerada — anote agora):  ${seeded.password}`
        : `  ▸ Senha:  (a definida em ADMIN_PASSWORD)`
    );
  }
  console.log(`  ▸ Healthcheck:  http://localhost:${config.port}/healthz`);
  console.log("  ▸ Expor externo:  veja README.md > Expor para outras pessoas\n");
});
