import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer as createHttpServer } from "node:http";
import { createServer } from "node:net";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";

class CookieJar {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }

  get(name) {
    return this.cookies.get(name) || "";
  }

  header() {
    return [...this.cookies].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; ");
  }

  store(headers) {
    const getSetCookie = typeof headers.getSetCookie === "function" ? headers.getSetCookie.bind(headers) : null;
    const values = getSetCookie ? getSetCookie() : splitSetCookie(headers.get("set-cookie"));
    for (const value of values) {
      const first = value.split(";")[0];
      const i = first.indexOf("=");
      if (i > 0) this.cookies.set(first.slice(0, i), decodeURIComponent(first.slice(i + 1)));
    }
  }

  async request(path, { method = "GET", json, headers = {}, csrf = true } = {}) {
    const h = { ...headers };
    const cookieHeader = this.header();
    if (cookieHeader) h.cookie = cookieHeader;
    if (csrf && !["GET", "HEAD", "OPTIONS"].includes(method)) h["x-csrf-token"] = this.get("csrf");
    let body;
    if (json !== undefined) {
      h["content-type"] = "application/json";
      body = JSON.stringify(json);
    }
    const res = await fetch(new URL(path, this.baseUrl), { method, headers: h, body, redirect: "manual" });
    this.store(res.headers);
    return res;
  }
}

function splitSetCookie(value) {
  if (!value) return [];
  return value.split(/,\s*(?=[^;,]+=)/);
}

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function startServer({ dataFile, extraEnv = {} }) {
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  let output = "";
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("..", import.meta.url),
    env: {
      ...process.env,
      PORT: String(port),
      DATA_FILE: dataFile,
      ADMIN_EMAIL: "admin@example.com",
      ADMIN_PASSWORD: "password",
      SESSION_SECRET: "test-secret",
      LLM_API_KEY: "",
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.stderr.on("data", (chunk) => { output += chunk; });

  for (let i = 0; i < 80; i++) {
    if (child.exitCode != null) throw new Error(`server exited early (${child.exitCode})\n${output}`);
    try {
      const res = await fetch(`${baseUrl}/api/session`, { redirect: "manual" });
      if (res.status === 200) return { child, baseUrl, output: () => output };
    } catch {
      // server is not listening yet
    }
    await delay(100);
  }
  child.kill("SIGKILL");
  throw new Error(`server did not start\n${output}`);
}

async function stopServer(child) {
  if (child.exitCode != null) return;
  child.kill("SIGTERM");
  const exited = new Promise((resolve) => child.once("exit", resolve));
  const timedOut = delay(2000).then(() => "timeout");
  if ((await Promise.race([exited, timedOut])) === "timeout") {
    child.kill("SIGKILL");
    await new Promise((resolve) => child.once("exit", resolve));
  }
}

async function startEmailProvider({ status = 202 } = {}) {
  const requests = [];
  const server = createHttpServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      requests.push({
        method: req.method,
        url: req.url,
        authorization: req.headers.authorization || "",
        body: raw ? JSON.parse(raw) : null,
      });
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: status < 400 }));
    });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  return {
    requests,
    url: `http://127.0.0.1:${port}/send`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function readJson(res, status) {
  assert.equal(res.status, status);
  return res.json();
}

async function loginApi(baseUrl, email, password) {
  const client = new CookieJar(baseUrl);
  const session = await readJson(await client.request("/api/session"), 200);
  assert.equal(session.user, null);
  assert.ok(client.get("csrf"));
  const res = await readJson(await client.request("/api/session", {
    method: "POST",
    json: { email, password },
  }), 200);
  assert.equal(res.user.email, email);
  assert.ok(client.get("sid"));
  return client;
}

test("JSON API covers session, reviews, assignments, settings, AI, status and magic links", async () => {
  const dir = await mkdtemp(join(tmpdir(), "apontiq-api-test-"));
  const dataFile = join(dir, "db.json");
  const source = readFileSync(new URL("../examples/sample-review.md", import.meta.url), "utf8");
  const { child, baseUrl } = await startServer({ dataFile });

  try {
    const csrfProbe = new CookieJar(baseUrl);
    await readJson(await csrfProbe.request("/api/session"), 200);
    await readJson(await csrfProbe.request("/api/session", {
      method: "POST",
      json: { email: "admin@example.com", password: "password" },
      csrf: false,
    }), 403);

    const admin = await loginApi(baseUrl, "admin@example.com", "password");

    const assigned = (await readJson(await admin.request("/api/viewers", {
      method: "POST",
      json: { email: "assigned@example.com", password: "viewerpass" },
    }), 201)).viewer;
    const blocked = (await readJson(await admin.request("/api/viewers", {
      method: "POST",
      json: { email: "blocked@example.com", password: "viewerpass" },
    }), 201)).viewer;
    assert.ok(!assigned.passwordHash);

    const viewers = await readJson(await admin.request("/api/viewers"), 200);
    assert.deepEqual(viewers.viewers.map((v) => v.email).sort(), ["assigned@example.com", "blocked@example.com"]);

    const settings = await readJson(await admin.request("/api/settings", {
      method: "PUT",
      json: { temperature: 0.65, maxTokens: 2048 },
    }), 200);
    assert.deepEqual(settings.settings, { temperature: 0.65, maxTokens: 2048 });
    const currentSettings = await readJson(await admin.request("/api/settings"), 200);
    assert.deepEqual(currentSettings.settings, { temperature: 0.65, maxTokens: 2048 });
    assert.equal(currentSettings.ai.enabled, false);

    const created = await readJson(await admin.request("/api/reviews", {
      method: "POST",
      json: { format: "structured", source, viewerIds: [assigned.id] },
    }), 201);
    const reviewId = created.review.id;
    assert.equal(created.review.assignedViewerIds[0], assigned.id);
    assert.equal(created.review.findingCount, 3);

    const updated = await readJson(await admin.request(`/api/reviews/${reviewId}`, {
      method: "PUT",
      json: { format: "structured", title: "Titulo via API", source, viewerIds: [assigned.id] },
    }), 200);
    assert.equal(updated.review.title, "Titulo via API");
    assert.deepEqual(updated.assignedViewerIds, [assigned.id]);

    const reviewList = await readJson(await admin.request("/api/reviews"), 200);
    assert.equal(reviewList.reviews.length, 1);
    assert.deepEqual(reviewList.reviews[0].assignedViewerIds, [assigned.id]);

    const assignments = await readJson(await admin.request(`/api/reviews/${reviewId}/assignments`), 200);
    assert.deepEqual(assignments.viewerIds, [assigned.id]);
    const reassigned = await readJson(await admin.request(`/api/reviews/${reviewId}/assignments`, {
      method: "PUT",
      json: { viewerIds: [assigned.id] },
    }), 200);
    assert.deepEqual(reassigned.viewerIds, [assigned.id]);

    const comment = await readJson(await admin.request(`/api/reviews/${reviewId}/pr-comment`), 200);
    assert.match(comment.comment, new RegExp(`/reviews/${reviewId}`));

    const findingId = "finding-1-n-1-ao-listar-assinaturas-com-o-plano";
    const status = await readJson(await admin.request(`/api/reviews/${reviewId}/findings/${findingId}/status`, {
      method: "PUT",
      json: { status: "resolved" },
    }), 200);
    assert.equal(status.status, "resolved");
    assert.equal(status.previous, "open");
    assert.equal(status.changed, true);

    const apiComment = await readJson(await admin.request(`/api/reviews/${reviewId}/findings/${findingId}/comments`, {
      method: "POST",
      json: { body: "Comentário interno pelo endpoint JSON." },
    }), 201);
    assert.equal(apiComment.ok, true);
    assert.equal(apiComment.findingId, findingId);
    assert.equal(apiComment.comment.findingId, findingId);
    assert.equal(apiComment.comment.body, "Comentário interno pelo endpoint JSON.");
    assert.ok(apiComment.comment.userId);
    assert.equal(apiComment.comment.userRole, "admin");
    assert.equal(apiComment.comment.userEmail, "admin@example.com");

    const comments = await readJson(await admin.request(`/api/reviews/${reviewId}/comments`), 200);
    assert.equal(comments.comments.length, 1);
    assert.equal(comments.comments[0].body, "Comentário interno pelo endpoint JSON.");
    const reviewWithComments = await readJson(await admin.request(`/api/reviews/${reviewId}`), 200);
    assert.equal(reviewWithComments.review.findingComments.length, 1);

    const invalidReview = await readJson(await admin.request("/api/ai/validate", {
      method: "POST",
      json: { source: "" },
    }), 200);
    assert.equal(invalidReview.ok, false);
    assert.match(invalidReview.errors[0], /Conteúdo vazio/);

    const disabledAi = await readJson(await admin.request("/api/ai/format", {
      method: "POST",
      json: { source, temperature: 0.2, maxTokens: 512 },
    }), 503);
    assert.equal(disabledAi.ok, false);
    const missingAiJob = await readJson(await admin.request("/api/ai/format/missing"), 404);
    assert.deepEqual(missingAiJob, { ok: false, status: "notfound" });
    const disabledInvite = await readJson(await admin.request(`/api/viewers/${assigned.id}/invitations`, { method: "POST" }), 503);
    assert.deepEqual(disabledInvite, { ok: false, error: "email_not_configured" });

    const magic = await readJson(await admin.request(`/api/viewers/${assigned.id}/magic-links`, { method: "POST" }), 201);
    assert.ok(magic.token);
    assert.match(magic.magicUrl, /\/magic\//);
    const activeMagic = await readJson(await admin.request(`/api/viewers/${assigned.id}/magic-links`), 200);
    assert.equal(activeMagic.links.length, 1);

    const magicClient = new CookieJar(baseUrl);
    await readJson(await magicClient.request("/api/session"), 200);
    const consumed = await readJson(await magicClient.request("/api/magic-links/consume", {
      method: "POST",
      json: { token: magic.token },
    }), 200);
    assert.equal(consumed.user.email, "assigned@example.com");
    assert.ok(magicClient.get("sid"));
    assert.equal((await readJson(await magicClient.request(`/api/reviews/${reviewId}`), 200)).review.id, reviewId);
    assert.equal((await readJson(await magicClient.request("/api/reviews"), 200)).reviews.length, 1);

    const reusedMagic = new CookieJar(baseUrl);
    await readJson(await reusedMagic.request("/api/session"), 200);
    await readJson(await reusedMagic.request("/api/magic-links/consume", {
      method: "POST",
      json: { token: magic.token },
    }), 400);

    const blockedClient = await loginApi(baseUrl, "blocked@example.com", "viewerpass");
    await readJson(await blockedClient.request(`/api/reviews/${reviewId}`), 403);
    await readJson(await blockedClient.request(`/api/reviews/${reviewId}/comments`), 403);
    await readJson(await blockedClient.request(`/api/reviews/${reviewId}/findings/${findingId}/comments`, {
      method: "POST",
      json: { body: "sem acesso" },
    }), 403);
    await readJson(await admin.request(`/api/viewers/${blocked.id}`, { method: "DELETE" }), 200);
    const viewersAfterDelete = await readJson(await admin.request("/api/viewers"), 200);
    assert.equal(viewersAfterDelete.viewers.some((v) => v.id === blocked.id), false);

    const revocable = await readJson(await admin.request(`/api/viewers/${assigned.id}/magic-links`, { method: "POST" }), 201);
    await readJson(await admin.request(`/api/magic-links/${revocable.link.id}`, { method: "DELETE" }), 200);
    const revokedClient = new CookieJar(baseUrl);
    await readJson(await revokedClient.request("/api/session"), 200);
    await readJson(await revokedClient.request("/api/magic-links/consume", {
      method: "POST",
      json: { token: revocable.token },
    }), 400);

    await readJson(await admin.request(`/api/reviews/${reviewId}`, { method: "DELETE" }), 200);
    await readJson(await admin.request(`/api/reviews/${reviewId}`), 404);

    await readJson(await admin.request("/api/session", { method: "DELETE" }), 200);
    const loggedOut = await readJson(await admin.request("/api/session"), 200);
    assert.equal(loggedOut.user, null);

    const db = JSON.parse(await readFile(dataFile, "utf8"));
    assert.equal(db.magicLinks.some((link) => "token" in link), false);
  } finally {
    await stopServer(child);
    await rm(dir, { recursive: true, force: true });
  }
});

test("JSON API sends email invitations through configured provider", async () => {
  const emailProvider = await startEmailProvider();
  const dir = await mkdtemp(join(tmpdir(), "apontiq-api-email-test-"));
  const dataFile = join(dir, "db.json");
  const { child, baseUrl } = await startServer({
    dataFile,
    extraEnv: {
      EMAIL_PROVIDER_URL: emailProvider.url,
      EMAIL_PROVIDER_TOKEN: "email-token",
      EMAIL_FROM: "reviews@example.com",
      APP_LOCALE: "en",
    },
  });

  try {
    const admin = await loginApi(baseUrl, "admin@example.com", "password");
    const viewer = (await readJson(await admin.request("/api/viewers", {
      method: "POST",
      json: { email: "invitee@example.com", password: "viewerpass" },
    }), 201)).viewer;

    const invite = await readJson(await admin.request(`/api/viewers/${viewer.id}/invitations`, { method: "POST" }), 201);
    assert.equal(invite.ok, true);
    assert.equal(invite.sent, true);
    assert.equal(invite.viewer.email, "invitee@example.com");
    assert.match(invite.magicUrl, /\/magic\//);
    assert.ok(invite.token);

    assert.equal(emailProvider.requests.length, 1);
    const request = emailProvider.requests[0];
    assert.equal(request.method, "POST");
    assert.equal(request.url, "/send");
    assert.equal(request.authorization, "Bearer email-token");
    assert.equal(request.body.to, "invitee@example.com");
    assert.equal(request.body.from, "reviews@example.com");
    assert.equal(request.body.subject, "You received an invitation to Apontiq");
    assert.match(request.body.text, /You received access to reviews in Apontiq/);
    assert.match(request.body.text, new RegExp(invite.magicUrl));
    assert.equal(request.body.metadata.viewerId, viewer.id);
    assert.equal(request.body.metadata.magicLinkId, invite.link.id);

    const db = JSON.parse(await readFile(dataFile, "utf8"));
    const stored = db.magicLinks.find((link) => link.id === invite.link.id);
    assert.ok(stored);
    assert.ok(stored.tokenHash);
    assert.equal("token" in stored, false);
    assert.notEqual(stored.tokenHash, invite.token);
  } finally {
    await stopServer(child);
    await emailProvider.close();
    await rm(dir, { recursive: true, force: true });
  }
});
