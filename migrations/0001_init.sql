-- Databaseskjema for EPJ-migrering. Brukes av begge driftsformene:
--   * Cloudflare D1:  npx wrangler d1 migrations apply DB --remote   (se README)
--   * Docker/Node:    leses og kjøres automatisk ved oppstart (alle setninger er idempotente)
-- Ikke legg PRAGMA-setninger her; D1 tillater dem ikke.
CREATE TABLE IF NOT EXISTS users (
  id          INTEGER PRIMARY KEY,
  username    TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name        TEXT NOT NULL,
  pw          TEXT NOT NULL,
  role        TEXT NOT NULL CHECK (role IN ('admin','medarbeider','leser')),
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL,
  last_login  INTEGER
);
CREATE TABLE IF NOT EXISTS sessions (
  token       TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS login_tokens (
  token       TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS login_tokens_user ON login_tokens(user_id);
CREATE TABLE IF NOT EXISTS screens (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  token      TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  last_seen  INTEGER,
  allow      TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS avdelinger (
  id    INTEGER PRIMARY KEY,
  navn  TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS brukere (
  id           INTEGER PRIMARY KEY,
  epj_id       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  avd_id       INTEGER NOT NULL REFERENCES avdelinger(id),
  status       TEXT NOT NULL DEFAULT 'ny' CHECK (status IN ('ny','ferdig','avvik')),
  sjekk        TEXT NOT NULL DEFAULT '{}',
  notat        TEXT NOT NULL DEFAULT '',
  claim_by     INTEGER REFERENCES users(id),
  claim_until  INTEGER NOT NULL DEFAULT 0,
  done_by      INTEGER REFERENCES users(id),
  done_at      INTEGER NOT NULL DEFAULT 0,
  rad          INTEGER NOT NULL,
  import_at    INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS brukere_queue ON brukere(status, avd_id, rad);
CREATE INDEX IF NOT EXISTS brukere_claim ON brukere(claim_by);
CREATE TABLE IF NOT EXISTS logg (
  id         INTEGER PRIMARY KEY,
  at         INTEGER NOT NULL,
  user_id    INTEGER,
  bruker_id  INTEGER,
  handling   TEXT NOT NULL,
  detaljer   TEXT,
  epj_id     TEXT
);
CREATE INDEX IF NOT EXISTS logg_bruker ON logg(bruker_id);
CREATE INDEX IF NOT EXISTS logg_epj ON logg(epj_id);
CREATE INDEX IF NOT EXISTS logg_at ON logg(at);
CREATE TABLE IF NOT EXISTS rate_limits (
  key    TEXT PRIMARY KEY,
  n      INTEGER NOT NULL,
  until  INTEGER NOT NULL
);
