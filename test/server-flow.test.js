import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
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

  async request(path, { method = "GET", form, headers = {}, redirect = "manual" } = {}) {
    const h = { ...headers };
    const cookie = this.header();
    if (cookie) h.cookie = cookie;
    let body;
    if (form) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(form)) {
        if (Array.isArray(value)) value.forEach((v) => params.append(key, v));
        else params.append(key, value);
      }
      body = params;
      h["content-type"] = "application/x-www-form-urlencoded";
    }
    const res = await fetch(new URL(path, this.baseUrl), { method, headers: h, body, redirect });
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
      const res = await fetch(`${baseUrl}/login`, { redirect: "manual" });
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

async function login(baseUrl, email, password) {
  const client = new CookieJar(baseUrl);
  const loginPage = await client.request("/login");
  assert.equal(loginPage.status, 200);
  const csrf = client.get("csrf");
  assert.ok(csrf);
  const res = await client.request("/login", {
    method: "POST",
    form: { email, password, _csrf: csrf },
  });
  assert.equal(res.status, 302);
  assert.ok(client.get("sid"));
  return client;
}

async function postOk(client, path, form) {
  const res = await client.request(path, {
    method: "POST",
    form: { ...form, _csrf: client.get("csrf") },
  });
  assert.equal(res.status, 302);
  return res;
}

async function generateMagicLink(client, viewerId) {
  const res = await client.request(`/admin/users/${viewerId}/magic-links`, {
    method: "POST",
    form: { _csrf: client.get("csrf") },
  });
  assert.equal(res.status, 200);
  const html = await res.text();
  const token = /\/magic\/([A-Za-z0-9_-]+)/.exec(html)?.[1];
  const revokeId = /\/admin\/magic-links\/([\w-]+)\/revoke/.exec(html)?.[1];
  assert.ok(token);
  assert.ok(revokeId);
  return { html, token, path: `/magic/${token}`, revokeId };
}

test("server exposes public healthcheck", async () => {
  const dir = await mkdtemp(join(tmpdir(), "apontiq-test-"));
  const dataFile = join(dir, "db.json");
  const { child, baseUrl } = await startServer({ dataFile });

  try {
    const res = await fetch(`${baseUrl}/healthz`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), {
      ok: true,
      service: "apontiq",
      storage: "json-file",
    });
  } finally {
    await stopServer(child);
    await rm(dir, { recursive: true, force: true });
  }
});

test("server enforces access and persists finding status changes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "apontiq-test-"));
  const dataFile = join(dir, "db.json");
  const source = readFileSync(new URL("../examples/sample-review.md", import.meta.url), "utf8");
  const { child, baseUrl, output } = await startServer({ dataFile });

  try {
    const admin = await login(baseUrl, "admin@example.com", "password");

    await postOk(admin, "/admin/users", { email: "assigned@example.com", password: "viewerpass" });
    await postOk(admin, "/admin/users", { email: "blocked@example.com", password: "viewerpass" });

    const dbAfterUsers = JSON.parse(await readFile(dataFile, "utf8"));
    const adminUser = dbAfterUsers.users.find((u) => u.email === "admin@example.com");
    const assignedViewer = dbAfterUsers.users.find((u) => u.email === "assigned@example.com");
    const blockedViewer = dbAfterUsers.users.find((u) => u.email === "blocked@example.com");
    assert.ok(adminUser);
    assert.ok(assignedViewer);
    assert.ok(blockedViewer);

    const create = await admin.request("/admin/reviews", {
      method: "POST",
      form: {
        format: "structured",
        source,
        "viewers[]": assignedViewer.id,
        _csrf: admin.get("csrf"),
      },
    });
    assert.equal(create.status, 302);
    const reviewId = create.headers.get("location").match(/\/admin\/reviews\/([^/]+)\/success/)?.[1];
    assert.ok(reviewId);

    const adminReview = await admin.request(`/reviews/${reviewId}`);
    assert.equal(adminReview.status, 200);
    const adminRawReadOnly = await admin.request(`/reviews/${reviewId}/raw`);
    assert.equal(adminRawReadOnly.status, 200);
    const adminRawReadOnlyHtml = await adminRawReadOnly.text();
    assert.doesNotMatch(adminRawReadOnlyHtml, /data-finding-status=/);
    assert.match(adminRawReadOnlyHtml, /data-status-label/);
    const adminRaw = await admin.request(`/reviews/${reviewId}/raw?embedded=1`);
    assert.equal(adminRaw.status, 200);
    const adminRawHtml = await adminRaw.text();
    assert.match(adminRawHtml, /data-finding-status=/);
    assert.match(adminRawHtml, /data-category-filter="correctness"/);
    assert.match(adminRawHtml, /data-category-filter="security"/);
    assert.match(adminRawHtml, /data-file-filter/);
    assert.match(adminRawHtml, /app\/controllers\/subscriptions_controller\.rb \(1\)/);
    assert.match(adminRawHtml, /data-file="app\/services\/create_subscription\.rb"/);

    const assigned = await login(baseUrl, "assigned@example.com", "viewerpass");
    assert.equal((await assigned.request(`/reviews/${reviewId}`)).status, 200);
    const assignedRaw = await assigned.request(`/reviews/${reviewId}/raw`);
    assert.equal(assignedRaw.status, 200);
    const assignedRawHtml = await assignedRaw.text();
    assert.doesNotMatch(assignedRawHtml, /data-finding-status=/);
    assert.match(assignedRawHtml, /data-status-label/);

    const blocked = await login(baseUrl, "blocked@example.com", "viewerpass");
    assert.equal((await blocked.request(`/reviews/${reviewId}`)).status, 403);
    assert.equal((await blocked.request(`/reviews/${reviewId}/raw`)).status, 403);

    const assignedMagic = await generateMagicLink(admin, assignedViewer.id);
    const dbAfterMagic = JSON.parse(await readFile(dataFile, "utf8"));
    const assignedMagicRecord = dbAfterMagic.magicLinks.find((link) => link.id === assignedMagic.revokeId);
    assert.ok(assignedMagicRecord);
    assert.equal(assignedMagicRecord.userId, assignedViewer.id);
    assert.equal(assignedMagicRecord.createdBy, adminUser.id);
    assert.ok(assignedMagicRecord.tokenHash);
    assert.ok(!("token" in assignedMagicRecord));
    assert.notEqual(assignedMagicRecord.tokenHash, assignedMagic.token);
    assert.ok(assignedMagicRecord.expiresAt > assignedMagicRecord.createdAt);

    const magicClient = new CookieJar(baseUrl);
    const magicConsume = await magicClient.request(assignedMagic.path);
    assert.equal(magicConsume.status, 302);
    assert.ok(magicClient.get("sid"));
    const magicHome = await magicClient.request("/");
    assert.equal(magicHome.status, 200);
    assert.match(await magicHome.text(), /PR #482/);

    const reusedMagic = await new CookieJar(baseUrl).request(assignedMagic.path);
    assert.equal(reusedMagic.status, 400);

    const blockedMagic = await generateMagicLink(admin, blockedViewer.id);
    const blockedMagicClient = new CookieJar(baseUrl);
    assert.equal((await blockedMagicClient.request(blockedMagic.path)).status, 302);
    assert.equal((await blockedMagicClient.request(`/reviews/${reviewId}`)).status, 403);

    const revocableMagic = await generateMagicLink(admin, assignedViewer.id);
    const revokeRes = await admin.request(`/admin/magic-links/${revocableMagic.revokeId}/revoke`, {
      method: "POST",
      form: { _csrf: admin.get("csrf") },
    });
    assert.equal(revokeRes.status, 302);
    assert.equal((await new CookieJar(baseUrl).request(revocableMagic.path)).status, 400);

    const dbAfterReview = JSON.parse(await readFile(dataFile, "utf8"));
    const review = dbAfterReview.reviews.find((r) => r.id === reviewId);
    assert.ok(review);
    assert.deepEqual(review.findingStates, {});
    assert.deepEqual(review.findingStatusHistory, []);

    const findingId = "finding-1-n-1-ao-listar-assinaturas-com-o-plano";
    const commentRes = await assigned.request(`/reviews/${reviewId}/findings/${findingId}/comments`, {
      method: "POST",
      form: { body: "Vou ajustar esse ponto no próximo push.", _csrf: assigned.get("csrf") },
    });
    assert.equal(commentRes.status, 200);
    const commentJson = await commentRes.json();
    assert.equal(commentJson.ok, true);
    assert.equal(commentJson.findingId, findingId);
    assert.equal(commentJson.comment.findingId, findingId);
    assert.equal(commentJson.comment.body, "Vou ajustar esse ponto no próximo push.");
    assert.equal(commentJson.comment.userId, assignedViewer.id);
    assert.equal(commentJson.comment.userRole, "viewer");
    assert.equal(commentJson.comment.userEmail, "assigned@example.com");
    assert.ok(commentJson.comment.createdAt);

    const deniedComment = await blocked.request(`/reviews/${reviewId}/findings/${findingId}/comments`, {
      method: "POST",
      form: { body: "sem acesso", _csrf: blocked.get("csrf") },
    });
    assert.equal(deniedComment.status, 403);

    const dbAfterComment = JSON.parse(await readFile(dataFile, "utf8"));
    const commentedReview = dbAfterComment.reviews.find((r) => r.id === reviewId);
    assert.equal(commentedReview.findingComments.length, 1);
    assert.equal(commentedReview.findingComments[0].body, "Vou ajustar esse ponto no próximo push.");

    const assignedRawAfterComment = await assigned.request(`/reviews/${reviewId}/raw`);
    assert.equal(assignedRawAfterComment.status, 200);
    const assignedRawAfterCommentHtml = await assignedRawAfterComment.text();
    assert.match(assignedRawAfterCommentHtml, /Discussão/);
    assert.match(assignedRawAfterCommentHtml, /Vou ajustar esse ponto no próximo push\./);
    assert.match(assignedRawAfterCommentHtml, /assigned@example\.com/);
    assert.doesNotMatch(assignedRawAfterCommentHtml, /<form class="comment-form" data-comment-form=/);

    const assignedEmbeddedAfterComment = await assigned.request(`/reviews/${reviewId}/raw?embedded=1`);
    assert.equal(assignedEmbeddedAfterComment.status, 200);
    const assignedEmbeddedAfterCommentHtml = await assignedEmbeddedAfterComment.text();
    assert.match(assignedEmbeddedAfterCommentHtml, /<form class="comment-form" data-comment-form=/);

    const statusRes = await admin.request(`/reviews/${reviewId}/findings/${findingId}/status`, {
      method: "POST",
      form: { status: "resolved", _csrf: admin.get("csrf") },
    });
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.ok, true);
    assert.equal(statusJson.findingId, findingId);
    assert.equal(statusJson.status, "resolved");
    assert.equal(statusJson.previous, "open");
    assert.equal(statusJson.changed, true);
    assert.equal(statusJson.event.findingId, findingId);
    assert.equal(statusJson.event.from, "open");
    assert.equal(statusJson.event.to, "resolved");
    assert.equal(statusJson.event.userId, adminUser.id);
    assert.equal(statusJson.event.userRole, "admin");
    assert.ok(statusJson.event.createdAt);

    const duplicateStatusRes = await admin.request(`/reviews/${reviewId}/findings/${findingId}/status`, {
      method: "POST",
      form: { status: "resolved", _csrf: admin.get("csrf") },
    });
    assert.equal(duplicateStatusRes.status, 200);
    const duplicateStatusJson = await duplicateStatusRes.json();
    assert.equal(duplicateStatusJson.changed, false);
    assert.equal(duplicateStatusJson.event, null);

    const deniedStatus = await assigned.request(`/reviews/${reviewId}/findings/${findingId}/status`, {
      method: "POST",
      form: { status: "ignored", _csrf: assigned.get("csrf") },
    });
    assert.equal(deniedStatus.status, 403);

    const dbAfterStatus = JSON.parse(await readFile(dataFile, "utf8"));
    const updated = dbAfterStatus.reviews.find((r) => r.id === reviewId);
    assert.equal(updated.findingStates[findingId], "resolved");
    assert.equal(updated.findingStatusHistory.length, 1);
    assert.equal(updated.findingStatusHistory[0].from, "open");
    assert.equal(updated.findingStatusHistory[0].to, "resolved");
    assert.equal(updated.findingStatusHistory[0].userId, adminUser.id);
    assert.equal(updated.findingComments.length, 1);

    const assignedRawAfterStatus = await assigned.request(`/reviews/${reviewId}/raw`);
    assert.equal(assignedRawAfterStatus.status, 200);
    const assignedRawAfterStatusHtml = await assignedRawAfterStatus.text();
    assert.match(assignedRawAfterStatusHtml, /Atividade recente/);
    assert.match(assignedRawAfterStatusHtml, /Aberto/);
    assert.match(assignedRawAfterStatusHtml, /Resolvido/);
    assert.doesNotMatch(assignedRawAfterStatusHtml, /data-finding-status=/);
  } catch (error) {
    error.message += `\n\nServer output:\n${output()}`;
    throw error;
  } finally {
    await stopServer(child);
    await rm(dir, { recursive: true, force: true });
  }
});

test("server rejects expired magic links", async () => {
  const dir = await mkdtemp(join(tmpdir(), "apontiq-test-"));
  const dataFile = join(dir, "db.json");
  const { child, baseUrl, output } = await startServer({
    dataFile,
    extraEnv: { MAGIC_LINK_TTL_MS: "25" },
  });

  try {
    const admin = await login(baseUrl, "admin@example.com", "password");
    await postOk(admin, "/admin/users", { email: "expires@example.com", password: "viewerpass" });
    const dbAfterUsers = JSON.parse(await readFile(dataFile, "utf8"));
    const viewer = dbAfterUsers.users.find((u) => u.email === "expires@example.com");
    assert.ok(viewer);

    const magic = await generateMagicLink(admin, viewer.id);
    await delay(50);
    const expired = await new CookieJar(baseUrl).request(magic.path);
    assert.equal(expired.status, 400);

    const dbAfterExpired = JSON.parse(await readFile(dataFile, "utf8"));
    const link = dbAfterExpired.magicLinks.find((l) => l.id === magic.revokeId);
    assert.ok(link);
    assert.equal(link.usedAt, null);
    assert.ok(link.expiresAt <= Date.now());
  } catch (error) {
    error.message += `\n\nServer output:\n${output()}`;
    throw error;
  } finally {
    await stopServer(child);
    await rm(dir, { recursive: true, force: true });
  }
});
