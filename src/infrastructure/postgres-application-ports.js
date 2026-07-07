import pg from "pg";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { config } from "../config.js";
import { hashPassword } from "../auth.js";
import { emailProviderEnabled, sendEmailViaProvider } from "../email.js";
import { normalizeFindingStatus } from "../finding-status.js";
import { formatReviewWithAI } from "../llm.js";
import { POSTGRES_SCHEMA_SQL } from "./postgres-schema.js";

const { Pool } = pg;
const SCHEMA_LOCK_ID = 740021337;

function poolConfig() {
  const cfg = {
    connectionString: config.databaseUrl,
    max: config.databasePoolMax,
  };
  if (config.databaseSsl === "require") cfg.ssl = { rejectUnauthorized: false };
  if (config.databaseSsl === "disable") cfg.ssl = false;
  return cfg;
}

export function createPostgresPool() {
  return new Pool(poolConfig());
}

export async function ensurePostgresSchema(clientOrPool) {
  if (typeof clientOrPool.connect === "function" && typeof clientOrPool.release !== "function") {
    const client = await clientOrPool.connect();
    try {
      await ensurePostgresSchema(client);
    } finally {
      client.release();
    }
    return;
  }

  await clientOrPool.query("SELECT pg_advisory_lock($1)", [SCHEMA_LOCK_ID]);
  try {
    await clientOrPool.query(POSTGRES_SCHEMA_SQL);
  } finally {
    await clientOrPool.query("SELECT pg_advisory_unlock($1)", [SCHEMA_LOCK_ID]).catch(() => {});
  }
}

function numberOrNull(value) {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function nullableText(value) {
  const s = String(value || "");
  return s ? s : null;
}

function rowToUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    passwordHash: row.password_hash,
    createdAt: Number(row.created_at),
  };
}

function rowToReview(row) {
  if (!row) return null;
  return {
    id: row.id,
    createdBy: row.created_by || "",
    title: row.title,
    subtitle: row.subtitle || "",
    format: row.format,
    bodyHtml: row.body_html || "",
    data: row.data_json || null,
    source: row.source || "",
    sourceKind: row.source_kind || null,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    findingStates: {},
    findingStatusHistory: [],
    findingComments: [],
  };
}

function rowToStatusEvent(row) {
  if (!row) return null;
  return {
    id: row.id,
    findingId: row.finding_id,
    from: row.previous_status,
    to: row.next_status,
    userId: row.user_id || "",
    userRole: row.user_role || "",
    createdAt: Number(row.created_at),
  };
}

function rowToFindingComment(row) {
  if (!row) return null;
  return {
    id: row.id,
    findingId: row.finding_id,
    body: row.body,
    userId: row.user_id || "",
    userRole: row.user_role || "",
    userEmail: row.user_email || "",
    createdAt: Number(row.created_at),
  };
}

function publicMagicLink(link) {
  if (!link) return null;
  return {
    id: link.id,
    userId: link.user_id,
    createdBy: link.created_by || "",
    createdAt: Number(link.created_at),
    expiresAt: Number(link.expires_at),
    usedAt: numberOrNull(link.used_at),
    revokedAt: numberOrNull(link.revoked_at),
    revokedBy: link.revoked_by || "",
  };
}

function magicTokenHash(token) {
  return createHash("sha256").update(String(token || "")).digest("base64url");
}

function applyReviewFields({ title, subtitle, format = "html", bodyHtml, data, source, sourceKind }) {
  return {
    title: String(title).trim(),
    subtitle: String(subtitle || "").trim(),
    format,
    bodyHtml: format === "html" ? String(bodyHtml || "") : "",
    data: format === "structured" ? data : null,
    source: format === "structured" ? String(source || "") : "",
    sourceKind: format === "structured" ? sourceKind || null : null,
  };
}

async function withTransaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

async function getMeta(pool, key) {
  const result = await pool.query("SELECT value_json FROM app_meta WHERE key = $1", [key]);
  return result.rows[0]?.value_json;
}

async function setMeta(pool, key, value) {
  await pool.query(
    `INSERT INTO app_meta (key, value_json, updated_at)
     VALUES ($1, $2::jsonb, $3)
     ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_at = EXCLUDED.updated_at`,
    [key, JSON.stringify(value), Date.now()]
  );
}

async function ensureSecret(pool) {
  const existing = await getMeta(pool, "secret");
  if (existing) return existing;
  const secret = config.sessionSecretEnv || randomBytes(32).toString("hex");
  await setMeta(pool, "secret", secret);
  return secret;
}

async function seedAdmin(pool) {
  const exists = await pool.query("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
  if (exists.rows.length) return null;
  const generated = !config.adminPassword;
  const password = config.adminPassword || randomBytes(9).toString("base64url");
  const now = Date.now();
  await pool.query(
    `INSERT INTO users (id, email, role, password_hash, created_at)
     VALUES ($1, $2, 'admin', $3, $4)`,
    [randomUUID(), config.adminEmail, hashPassword(password), now]
  );
  return { email: config.adminEmail, password, generated };
}

export async function importJsonDatabaseToPostgres({ pool, data }) {
  const source = {
    meta: data?.meta || {},
    users: Array.isArray(data?.users) ? data.users : [],
    reviews: Array.isArray(data?.reviews) ? data.reviews : [],
    assignments: Array.isArray(data?.assignments) ? data.assignments : [],
    magicLinks: Array.isArray(data?.magicLinks) ? data.magicLinks : [],
  };

  await ensurePostgresSchema(pool);
  return withTransaction(pool, async (client) => {
    const imported = { users: 0, reviews: 0, assignments: 0, magicLinks: 0 };
    if (source.meta.secret) await setMeta(client, "secret", source.meta.secret);
    if (source.meta.settings) await setMeta(client, "settings", source.meta.settings);

    const userIds = new Set();
    for (const user of source.users) {
      if (!user?.id || !user?.email || !user?.role || !user?.passwordHash) continue;
      userIds.add(user.id);
      await client.query(
        `INSERT INTO users (id, email, role, password_hash, created_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO UPDATE SET
           email = EXCLUDED.email,
           role = EXCLUDED.role,
           password_hash = EXCLUDED.password_hash,
           created_at = EXCLUDED.created_at`,
        [user.id, user.email, user.role, user.passwordHash, Number(user.createdAt || Date.now())]
      );
      imported.users += 1;
    }

    const reviewIds = new Set();
    for (const review of source.reviews) {
      if (!review?.id || !review?.title || !review?.format) continue;
      reviewIds.add(review.id);
      await client.query(
        `INSERT INTO reviews (
           id, created_by, title, subtitle, format, body_html, data_json, source,
           source_kind, created_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11)
         ON CONFLICT (id) DO UPDATE SET
           created_by = EXCLUDED.created_by,
           title = EXCLUDED.title,
           subtitle = EXCLUDED.subtitle,
           format = EXCLUDED.format,
           body_html = EXCLUDED.body_html,
           data_json = EXCLUDED.data_json,
           source = EXCLUDED.source,
           source_kind = EXCLUDED.source_kind,
           created_at = EXCLUDED.created_at,
           updated_at = EXCLUDED.updated_at`,
        [
          review.id,
          userIds.has(review.createdBy) ? review.createdBy : null,
          String(review.title || "").trim(),
          String(review.subtitle || ""),
          review.format,
          review.format === "html" ? String(review.bodyHtml || "") : "",
          review.format === "structured" && review.data ? JSON.stringify(review.data) : null,
          review.format === "structured" ? String(review.source || "") : "",
          review.format === "structured" ? review.sourceKind || null : null,
          Number(review.createdAt || Date.now()),
          Number(review.updatedAt || review.createdAt || Date.now()),
        ]
      );
      imported.reviews += 1;

      for (const [findingId, status] of Object.entries(review.findingStates || {})) {
        const normalized = normalizeFindingStatus(status);
        if (!normalized) continue;
        await client.query(
          `INSERT INTO finding_states (review_id, finding_id, status, updated_at, updated_by)
           VALUES ($1, $2, $3, $4, NULL)
           ON CONFLICT (review_id, finding_id) DO UPDATE SET
             status = EXCLUDED.status,
             updated_at = EXCLUDED.updated_at,
             updated_by = EXCLUDED.updated_by`,
          [review.id, findingId, normalized, Number(review.updatedAt || Date.now())]
        );
      }

      for (const event of review.findingStatusHistory || []) {
        if (!event?.id || !event?.findingId) continue;
        const previous = normalizeFindingStatus(event.from) || "open";
        const next = normalizeFindingStatus(event.to);
        if (!next) continue;
        await client.query(
          `INSERT INTO finding_status_events (
             id, review_id, finding_id, previous_status, next_status, user_id, user_role, created_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (id) DO UPDATE SET
             review_id = EXCLUDED.review_id,
             finding_id = EXCLUDED.finding_id,
             previous_status = EXCLUDED.previous_status,
             next_status = EXCLUDED.next_status,
             user_id = EXCLUDED.user_id,
             user_role = EXCLUDED.user_role,
             created_at = EXCLUDED.created_at`,
          [
            event.id,
            review.id,
            event.findingId,
            previous,
            next,
            userIds.has(event.userId) ? event.userId : null,
            event.userRole || "",
            Number(event.createdAt || Date.now()),
          ]
        );
      }

      for (const comment of review.findingComments || []) {
        if (!comment?.id || !comment?.findingId || !comment?.body) continue;
        await client.query(
          `INSERT INTO finding_comments (
             id, review_id, finding_id, body, user_id, user_role, user_email, created_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (id) DO UPDATE SET
             review_id = EXCLUDED.review_id,
             finding_id = EXCLUDED.finding_id,
             body = EXCLUDED.body,
             user_id = EXCLUDED.user_id,
             user_role = EXCLUDED.user_role,
             user_email = EXCLUDED.user_email,
             created_at = EXCLUDED.created_at`,
          [
            comment.id,
            review.id,
            comment.findingId,
            comment.body,
            userIds.has(comment.userId) ? comment.userId : null,
            comment.userRole || "",
            comment.userEmail || "",
            Number(comment.createdAt || Date.now()),
          ]
        );
      }
    }

    for (const assignment of source.assignments) {
      if (!assignment?.reviewId || !assignment?.userId) continue;
      if (!reviewIds.has(assignment.reviewId) || !userIds.has(assignment.userId)) continue;
      await client.query(
        `INSERT INTO assignments (id, review_id, user_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (review_id, user_id) DO NOTHING`,
        [assignment.id || randomUUID(), assignment.reviewId, assignment.userId]
      );
      imported.assignments += 1;
    }

    for (const link of source.magicLinks) {
      if (!link?.id || !link?.userId || !link?.tokenHash || !userIds.has(link.userId)) continue;
      await client.query(
        `INSERT INTO magic_links (
           id, user_id, token_hash, created_by, created_at, expires_at, used_at, revoked_at, revoked_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO UPDATE SET
           user_id = EXCLUDED.user_id,
           token_hash = EXCLUDED.token_hash,
           created_by = EXCLUDED.created_by,
           created_at = EXCLUDED.created_at,
           expires_at = EXCLUDED.expires_at,
           used_at = EXCLUDED.used_at,
           revoked_at = EXCLUDED.revoked_at,
           revoked_by = EXCLUDED.revoked_by`,
        [
          link.id,
          link.userId,
          link.tokenHash,
          userIds.has(link.createdBy) ? link.createdBy : null,
          Number(link.createdAt || Date.now()),
          Number(link.expiresAt || Date.now()),
          numberOrNull(link.usedAt),
          numberOrNull(link.revokedAt),
          userIds.has(link.revokedBy) ? link.revokedBy : null,
        ]
      );
      imported.magicLinks += 1;
    }

    return imported;
  });
}

export async function createPostgresApplicationRuntime({ pool = createPostgresPool() } = {}) {
  await ensurePostgresSchema(pool);
  await ensureSecret(pool);
  const seeded = await seedAdmin(pool);

  const ports = {
    storage: {
      driver: "postgres",
      health: async () => {
        await pool.query("SELECT 1");
        return { ok: true, storage: "postgres" };
      },
    },
    auth: {
      secret: () => getMeta(pool, "secret"),
      findUser: async (id) => {
        const result = await pool.query("SELECT * FROM users WHERE id = $1", [id]);
        return rowToUser(result.rows[0]);
      },
    },
    reviews: {
      list: async () => {
        const result = await pool.query("SELECT * FROM reviews ORDER BY updated_at DESC");
        return result.rows.map(rowToReview);
      },
      listForViewer: async (userId) => {
        const result = await pool.query(
          `SELECT r.*
           FROM reviews r
           INNER JOIN assignments a ON a.review_id = r.id
           WHERE a.user_id = $1
           ORDER BY r.updated_at DESC`,
          [userId]
        );
        return result.rows.map(rowToReview);
      },
      find: async (id) => {
        const result = await pool.query("SELECT * FROM reviews WHERE id = $1", [id]);
        return rowToReview(result.rows[0]);
      },
      create: async ({ createdBy, ...fields }) => {
        const now = Date.now();
        const review = applyReviewFields(fields);
        const result = await pool.query(
          `INSERT INTO reviews (
             id, created_by, title, subtitle, format, body_html, data_json, source,
             source_kind, created_at, updated_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11)
           RETURNING *`,
          [
            randomUUID(),
            nullableText(createdBy),
            review.title,
            review.subtitle,
            review.format,
            review.bodyHtml,
            review.data ? JSON.stringify(review.data) : null,
            review.source,
            review.sourceKind,
            now,
            now,
          ]
        );
        return rowToReview(result.rows[0]);
      },
      update: async (id, fields) => {
        const review = applyReviewFields(fields);
        const result = await pool.query(
          `UPDATE reviews SET
             title = $2,
             subtitle = $3,
             format = $4,
             body_html = $5,
             data_json = $6::jsonb,
             source = $7,
             source_kind = $8,
             updated_at = $9
           WHERE id = $1
           RETURNING *`,
          [
            id,
            review.title,
            review.subtitle,
            review.format,
            review.bodyHtml,
            review.data ? JSON.stringify(review.data) : null,
            review.source,
            review.sourceKind,
            Date.now(),
          ]
        );
        return rowToReview(result.rows[0]);
      },
      delete: async (id) => {
        await pool.query("DELETE FROM reviews WHERE id = $1", [id]);
      },
    },
    viewers: {
      find: async (id) => {
        const result = await pool.query("SELECT * FROM users WHERE id = $1", [id]);
        return rowToUser(result.rows[0]);
      },
      findByEmail: async (email) => {
        const result = await pool.query("SELECT * FROM users WHERE lower(email) = lower($1)", [String(email || "")]);
        return rowToUser(result.rows[0]);
      },
      list: async () => {
        const result = await pool.query("SELECT * FROM users WHERE role = 'viewer' ORDER BY email ASC");
        return result.rows.map(rowToUser);
      },
      create: async ({ email, password, role }) => {
        const result = await pool.query(
          `INSERT INTO users (id, email, role, password_hash, created_at)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING *`,
          [randomUUID(), String(email).trim(), role, hashPassword(password), Date.now()]
        );
        return rowToUser(result.rows[0]);
      },
      delete: async (id) => {
        await pool.query("DELETE FROM users WHERE id = $1", [id]);
      },
    },
    assignments: {
      listForReview: async (reviewId) => {
        const result = await pool.query("SELECT user_id FROM assignments WHERE review_id = $1 ORDER BY user_id ASC", [reviewId]);
        return result.rows.map((row) => row.user_id);
      },
      set: async (reviewId, userIds) => withTransaction(pool, async (client) => {
        const normalized = [...new Set((userIds || []).map(String).filter(Boolean))];
        await client.query("DELETE FROM assignments WHERE review_id = $1", [reviewId]);
        if (!normalized.length) return;
        const existing = await client.query("SELECT id FROM users WHERE id = ANY($1::text[])", [normalized]);
        for (const row of existing.rows) {
          await client.query(
            `INSERT INTO assignments (id, review_id, user_id)
             VALUES ($1, $2, $3)
             ON CONFLICT (review_id, user_id) DO NOTHING`,
            [randomUUID(), reviewId, row.id]
          );
        }
      }),
    },
    findingStatus: {
      statesForReview: async (reviewId) => {
        const result = await pool.query("SELECT finding_id, status FROM finding_states WHERE review_id = $1", [reviewId]);
        return Object.fromEntries(result.rows.map((row) => [row.finding_id, row.status]));
      },
      historyForReview: async (reviewId) => {
        const result = await pool.query(
          "SELECT * FROM finding_status_events WHERE review_id = $1 ORDER BY created_at ASC",
          [reviewId]
        );
        return result.rows.map(rowToStatusEvent);
      },
      set: async (reviewId, findingId, status, actor = {}) => withTransaction(pool, async (client) => {
        const normalized = normalizeFindingStatus(status);
        if (!normalized) return null;
        const state = await client.query(
          "SELECT status FROM finding_states WHERE review_id = $1 AND finding_id = $2 FOR UPDATE",
          [reviewId, String(findingId)]
        );
        const previous = normalizeFindingStatus(state.rows[0]?.status) || "open";
        const changed = previous !== normalized;
        let event = null;
        const now = Date.now();
        await client.query(
          `INSERT INTO finding_states (review_id, finding_id, status, updated_at, updated_by)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (review_id, finding_id) DO UPDATE SET
             status = EXCLUDED.status,
             updated_at = EXCLUDED.updated_at,
             updated_by = EXCLUDED.updated_by`,
          [reviewId, String(findingId), normalized, now, nullableText(actor.id)]
        );
        if (changed) {
          const inserted = await client.query(
            `INSERT INTO finding_status_events (
               id, review_id, finding_id, previous_status, next_status, user_id, user_role, created_at
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             RETURNING *`,
            [randomUUID(), reviewId, String(findingId), previous, normalized, nullableText(actor.id), actor.role || "", now]
          );
          event = rowToStatusEvent(inserted.rows[0]);
        }
        await client.query("UPDATE reviews SET updated_at = $2 WHERE id = $1", [reviewId, now]);
        return { status: normalized, previous, changed, event };
      }),
    },
    findingComments: {
      listForReview: async (reviewId) => {
        const result = await pool.query(
          "SELECT * FROM finding_comments WHERE review_id = $1 ORDER BY created_at ASC",
          [reviewId]
        );
        return result.rows.map(rowToFindingComment);
      },
      add: async (reviewId, findingId, body, actor = {}) => {
        const now = Date.now();
        const result = await pool.query(
          `INSERT INTO finding_comments (
             id, review_id, finding_id, body, user_id, user_role, user_email, created_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING *`,
          [
            randomUUID(),
            reviewId,
            String(findingId),
            String(body || "").trim(),
            nullableText(actor.id),
            actor.role || "",
            actor.email || "",
            now,
          ]
        );
        await pool.query("UPDATE reviews SET updated_at = $2 WHERE id = $1", [reviewId, now]);
        return rowToFindingComment(result.rows[0]);
      },
    },
    magicLinks: {
      activeForUser: async (userId) => {
        const result = await pool.query(
          `SELECT * FROM magic_links
           WHERE user_id = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > $2
           ORDER BY created_at DESC`,
          [userId, Date.now()]
        );
        return result.rows.map(publicMagicLink);
      },
      listForUser: async (userId) => {
        const result = await pool.query("SELECT * FROM magic_links WHERE user_id = $1 ORDER BY created_at DESC", [userId]);
        return result.rows.map(publicMagicLink);
      },
      create: async (userId, createdBy, { ttlMs = config.magicLinkTtlMs } = {}) => {
        const userResult = await pool.query("SELECT * FROM users WHERE id = $1", [userId]);
        const user = rowToUser(userResult.rows[0]);
        if (!user || user.role !== "viewer") return null;
        const token = randomBytes(32).toString("base64url");
        const now = Date.now();
        const result = await pool.query(
          `INSERT INTO magic_links (
             id, user_id, token_hash, created_by, created_at, expires_at, used_at, revoked_at, revoked_by
           )
           VALUES ($1, $2, $3, $4, $5, $6, NULL, NULL, NULL)
           RETURNING *`,
          [randomUUID(), user.id, magicTokenHash(token), nullableText(createdBy), now, now + ttlMs]
        );
        return { token, link: publicMagicLink(result.rows[0]) };
      },
      revoke: async (id, revokedBy) => {
        const result = await pool.query(
          `UPDATE magic_links
           SET revoked_at = $2, revoked_by = $3
           WHERE id = $1 AND used_at IS NULL AND revoked_at IS NULL
           RETURNING *`,
          [id, Date.now(), nullableText(revokedBy)]
        );
        return publicMagicLink(result.rows[0]);
      },
      consume: async (token) => withTransaction(pool, async (client) => {
        const hash = magicTokenHash(token);
        const linkResult = await client.query("SELECT * FROM magic_links WHERE token_hash = $1 FOR UPDATE", [hash]);
        const link = linkResult.rows[0];
        const now = Date.now();
        if (!link || link.used_at || link.revoked_at || Number(link.expires_at || 0) <= now) {
          return { ok: false, reason: "invalid" };
        }
        const userResult = await client.query("SELECT * FROM users WHERE id = $1", [link.user_id]);
        const user = rowToUser(userResult.rows[0]);
        if (!user || user.role !== "viewer") return { ok: false, reason: "invalid" };
        const used = await client.query(
          "UPDATE magic_links SET used_at = $2 WHERE id = $1 RETURNING *",
          [link.id, now]
        );
        return { ok: true, user, link: publicMagicLink(used.rows[0]) };
      }),
    },
    settings: {
      get: async () => {
        const s = await getMeta(pool, "settings") || {};
        return {
          temperature: typeof s.temperature === "number" ? s.temperature : config.llmTemperature,
          maxTokens: typeof s.maxTokens === "number" ? s.maxTokens : config.llmMaxTokens,
        };
      },
      set: async ({ temperature, maxTokens }) => {
        const settings = await ports.settings.get();
        if (temperature !== undefined && temperature !== "") {
          const t = Number(temperature);
          if (!Number.isNaN(t)) settings.temperature = Math.min(1, Math.max(0, t));
        }
        if (maxTokens !== undefined && maxTokens !== "") {
          const n = Number(maxTokens);
          if (!Number.isNaN(n)) settings.maxTokens = Math.min(32000, Math.max(256, Math.round(n)));
        }
        await setMeta(pool, "settings", settings);
        return settings;
      },
    },
    ai: {
      enabled: () => !!config.llmApiKey,
      model: () => config.llmModel,
      formatReview: formatReviewWithAI,
    },
    email: {
      enabled: emailProviderEnabled,
      subject: () => config.emailSubject,
      send: sendEmailViaProvider,
    },
    i18n: {
      locale: () => config.appLocale,
    },
  };

  return {
    ports,
    seeded,
    close: async () => pool.end(),
  };
}
