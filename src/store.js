import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { config } from "./config.js";
import { hashPassword } from "./auth.js";
import { normalizeFindingStatus } from "./finding-status.js";

// Store em arquivo JSON com escrita atômica (tmp + rename). Suficiente para a
// escala do produto (dezenas de reviews, poucos usuários, baixa concorrência).
let db = { meta: {}, users: [], reviews: [], assignments: [], magicLinks: [] };

export function load() {
  if (existsSync(config.dataFile)) {
    db = JSON.parse(readFileSync(config.dataFile, "utf8"));
    db.meta ||= {};
    db.users ||= [];
    db.reviews ||= [];
    db.assignments ||= [];
    db.magicLinks ||= [];
  }
  if (!db.meta.secret) {
    db.meta.secret = config.sessionSecretEnv || randomBytes(32).toString("hex");
    save();
  }
  return db;
}

function save() {
  mkdirSync(dirname(config.dataFile), { recursive: true });
  const tmp = `${config.dataFile}.tmp`;
  writeFileSync(tmp, JSON.stringify(db, null, 2));
  renameSync(tmp, config.dataFile);
}

export function secret() {
  return db.meta.secret;
}

// --- Configurações (ajustáveis pelo admin, persistidas no store) --------------
export function getSettings() {
  const s = db.meta.settings || {};
  return {
    temperature: typeof s.temperature === "number" ? s.temperature : config.llmTemperature,
    maxTokens: typeof s.maxTokens === "number" ? s.maxTokens : config.llmMaxTokens,
  };
}

export function setSettings({ temperature, maxTokens }) {
  db.meta.settings = db.meta.settings || {};
  if (temperature !== undefined && temperature !== "") {
    const t = Number(temperature);
    if (!Number.isNaN(t)) db.meta.settings.temperature = Math.min(1, Math.max(0, t));
  }
  if (maxTokens !== undefined && maxTokens !== "") {
    const n = Number(maxTokens);
    if (!Number.isNaN(n)) db.meta.settings.maxTokens = Math.min(32000, Math.max(256, Math.round(n)));
  }
  save();
  return getSettings();
}

// --- Users -------------------------------------------------------------------
export function findUserByEmail(email) {
  const e = String(email || "").toLowerCase();
  return db.users.find((u) => u.email.toLowerCase() === e);
}

export function findUser(id) {
  return db.users.find((u) => u.id === id);
}

export function listUsers() {
  return db.users.slice().sort((a, b) => a.email.localeCompare(b.email));
}

export function listViewers() {
  return listUsers().filter((u) => u.role === "viewer");
}

export function createUser({ email, password, role }) {
  const user = {
    id: randomUUID(),
    email: String(email).trim(),
    role,
    passwordHash: hashPassword(password),
    createdAt: Date.now(),
  };
  db.users.push(user);
  save();
  return user;
}

export function deleteUser(id) {
  db.users = db.users.filter((u) => u.id !== id);
  db.assignments = db.assignments.filter((a) => a.userId !== id);
  db.magicLinks = (db.magicLinks || []).filter((l) => l.userId !== id);
  save();
}

export function seedAdmin() {
  if (db.users.some((u) => u.role === "admin")) return null;
  const generated = !config.adminPassword;
  const password = config.adminPassword || randomBytes(9).toString("base64url");
  createUser({ email: config.adminEmail, password, role: "admin" });
  return { email: config.adminEmail, password, generated };
}

// --- Reviews -----------------------------------------------------------------
export function listReviews() {
  return db.reviews.slice().sort((a, b) => b.updatedAt - a.updatedAt);
}

export function findReview(id) {
  return db.reviews.find((r) => r.id === id);
}

// Um review é "html" (legado: bodyHtml servido cru no iframe) ou "structured"
// (data validada + source original, renderizada pelo app no tema).
function applyReviewFields(review, { title, subtitle, format = "html", bodyHtml, data, source, sourceKind }) {
  review.title = String(title).trim();
  review.subtitle = String(subtitle || "").trim();
  review.format = format;
  review.bodyHtml = format === "html" ? String(bodyHtml || "") : "";
  review.data = format === "structured" ? data : null;
  review.source = format === "structured" ? String(source || "") : "";
  review.sourceKind = format === "structured" ? sourceKind || null : null;
  review.findingStates ||= {};
  review.findingStatusHistory ||= [];
  review.findingComments ||= [];
  return review;
}

export function createReview({ createdBy, ...fields }) {
  const now = Date.now();
  const review = applyReviewFields(
    { id: randomUUID(), createdBy, createdAt: now, updatedAt: now },
    fields
  );
  db.reviews.push(review);
  save();
  return review;
}

export function updateReview(id, fields) {
  const review = findReview(id);
  if (!review) return null;
  applyReviewFields(review, fields);
  review.updatedAt = Date.now();
  save();
  return review;
}

export function deleteReview(id) {
  db.reviews = db.reviews.filter((r) => r.id !== id);
  db.assignments = db.assignments.filter((a) => a.reviewId !== id);
  save();
}

export function findingStatesFor(reviewId) {
  const review = findReview(reviewId);
  return { ...(review?.findingStates || {}) };
}

export function findingStatusHistoryFor(reviewId) {
  const review = findReview(reviewId);
  return [...(review?.findingStatusHistory || [])];
}

export function findingCommentsFor(reviewId) {
  const review = findReview(reviewId);
  return [...(review?.findingComments || [])].sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
}

export function addFindingComment(reviewId, findingId, body, actor = {}) {
  const review = findReview(reviewId);
  if (!review) return null;
  review.findingComments ||= [];
  const comment = {
    id: randomUUID(),
    findingId: String(findingId),
    body: String(body || "").trim(),
    userId: actor.id || "",
    userRole: actor.role || "",
    userEmail: actor.email || "",
    createdAt: Date.now(),
  };
  review.findingComments.push(comment);
  review.updatedAt = Date.now();
  save();
  return comment;
}

export function setFindingStatus(reviewId, findingId, status, actor = {}) {
  const review = findReview(reviewId);
  const normalized = normalizeFindingStatus(status);
  if (!review || !normalized) return null;
  const id = String(findingId);
  review.findingStates ||= {};
  review.findingStatusHistory ||= [];
  const previous = normalizeFindingStatus(review.findingStates[id]) || "open";
  const changed = previous !== normalized;
  let event = null;
  if (changed) {
    event = {
      id: randomUUID(),
      findingId: id,
      from: previous,
      to: normalized,
      userId: actor.id || "",
      userRole: actor.role || "",
      createdAt: Date.now(),
    };
    review.findingStatusHistory.push(event);
  }
  review.findingStates[id] = normalized;
  review.updatedAt = Date.now();
  save();
  return { status: normalized, previous, changed, event };
}

// --- Assignments (quais viewers veem quais reviews) --------------------------
export function assigneesFor(reviewId) {
  return db.assignments.filter((a) => a.reviewId === reviewId).map((a) => a.userId);
}

export function reviewsForViewer(userId) {
  const ids = new Set(db.assignments.filter((a) => a.userId === userId).map((a) => a.reviewId));
  return listReviews().filter((r) => ids.has(r.id));
}

export function isAssigned(reviewId, userId) {
  return db.assignments.some((a) => a.reviewId === reviewId && a.userId === userId);
}

export function setAssignments(reviewId, userIds) {
  db.assignments = db.assignments.filter((a) => a.reviewId !== reviewId);
  for (const uid of userIds) {
    if (findUser(uid)) db.assignments.push({ id: randomUUID(), reviewId, userId: uid });
  }
  save();
}

// --- Magic links -------------------------------------------------------------
function magicTokenHash(token) {
  return createHash("sha256").update(String(token || "")).digest("base64url");
}

function publicMagicLink(link) {
  if (!link) return null;
  const { tokenHash, ...safe } = link;
  return { ...safe };
}

function magicLinkActive(link, now = Date.now()) {
  return !!link && !link.usedAt && !link.revokedAt && Number(link.expiresAt || 0) > now;
}

export function createMagicLink(userId, createdBy, { ttlMs = config.magicLinkTtlMs } = {}) {
  const user = findUser(userId);
  if (!user || user.role !== "viewer") return null;
  db.magicLinks ||= [];
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const link = {
    id: randomUUID(),
    userId: user.id,
    tokenHash: magicTokenHash(token),
    createdBy: createdBy || "",
    createdAt: now,
    expiresAt: now + ttlMs,
    usedAt: null,
    revokedAt: null,
    revokedBy: "",
  };
  db.magicLinks.push(link);
  save();
  return { token, link: publicMagicLink(link) };
}

export function listMagicLinksForUser(userId) {
  db.magicLinks ||= [];
  return db.magicLinks
    .filter((link) => link.userId === userId)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(publicMagicLink);
}

export function activeMagicLinksForUser(userId) {
  const now = Date.now();
  return listMagicLinksForUser(userId).filter((link) => magicLinkActive(link, now));
}

export function revokeMagicLink(id, revokedBy) {
  db.magicLinks ||= [];
  const link = db.magicLinks.find((l) => l.id === id);
  if (!link || link.usedAt || link.revokedAt) return null;
  link.revokedAt = Date.now();
  link.revokedBy = revokedBy || "";
  save();
  return publicMagicLink(link);
}

export function consumeMagicLink(token) {
  db.magicLinks ||= [];
  const hash = magicTokenHash(token);
  const link = db.magicLinks.find((l) => l.tokenHash === hash);
  const now = Date.now();
  if (!magicLinkActive(link, now)) return { ok: false, reason: "invalid" };
  const user = findUser(link.userId);
  if (!user || user.role !== "viewer") return { ok: false, reason: "invalid" };
  link.usedAt = now;
  save();
  return { ok: true, user, link: publicMagicLink(link) };
}
