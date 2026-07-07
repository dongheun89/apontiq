-- Apontiq Postgres schema.
-- Runtime atual pode usar JSON ou Postgres conforme STORE_DRIVER.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value_json JSONB NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'viewer')),
  password_hash TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (lower(email));
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL CHECK (format IN ('structured', 'html')),
  body_html TEXT NOT NULL DEFAULT '',
  data_json JSONB,
  source TEXT NOT NULL DEFAULT '',
  source_kind TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reviews_updated_at ON reviews(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_created_by ON reviews(created_by);

CREATE TABLE IF NOT EXISTS assignments (
  id TEXT PRIMARY KEY,
  review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE (review_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_assignments_user_id ON assignments(user_id);
CREATE INDEX IF NOT EXISTS idx_assignments_review_id ON assignments(review_id);

CREATE TABLE IF NOT EXISTS finding_states (
  review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  finding_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open', 'resolved', 'ignored', 'discussing')),
  updated_at BIGINT,
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  PRIMARY KEY (review_id, finding_id)
);

CREATE INDEX IF NOT EXISTS idx_finding_states_status ON finding_states(status);

CREATE TABLE IF NOT EXISTS finding_status_events (
  id TEXT PRIMARY KEY,
  review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  finding_id TEXT NOT NULL,
  previous_status TEXT NOT NULL CHECK (previous_status IN ('open', 'resolved', 'ignored', 'discussing')),
  next_status TEXT NOT NULL CHECK (next_status IN ('open', 'resolved', 'ignored', 'discussing')),
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  user_role TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_finding_status_events_review_finding
  ON finding_status_events(review_id, finding_id, created_at DESC);

CREATE TABLE IF NOT EXISTS finding_comments (
  id TEXT PRIMARY KEY,
  review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  finding_id TEXT NOT NULL,
  body TEXT NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  user_role TEXT NOT NULL DEFAULT '',
  user_email TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_finding_comments_review_finding
  ON finding_comments(review_id, finding_id, created_at ASC);

CREATE TABLE IF NOT EXISTS magic_links (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  used_at BIGINT,
  revoked_at BIGINT,
  revoked_by TEXT REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_magic_links_user_id ON magic_links(user_id);
CREATE INDEX IF NOT EXISTS idx_magic_links_active
  ON magic_links(user_id, expires_at)
  WHERE used_at IS NULL AND revoked_at IS NULL;

