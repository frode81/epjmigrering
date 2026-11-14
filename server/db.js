import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const DEFAULT_CHECKS = [
  'Bruker funnet / opprettet i ny EPJ',
  'Personalia og kontaktinfo kontrollert',
  'Vedtak og tjenester registrert',
  'Tiltak / tiltaksplan overført',
  'Legemiddelliste kontrollert',
  'Pårørende / kontaktpersoner registrert',
  'Viktige journalnotater og dokumenter overført',
].map((tekst, i) => ({ id: 'k' + (i + 1), tekst }));

const SCHEMA = `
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
  token       TEXT PRIMARY KEY,               -- sha256 av session-token (selve tokenet ligger kun i cookien)
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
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
  detaljer   TEXT
);
CREATE INDEX IF NOT EXISTS logg_bruker ON logg(bruker_id);
`;

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
  db.exec(SCHEMA);
  const has = db.prepare('SELECT 1 FROM settings WHERE key = ?');
  const put = db.prepare('INSERT INTO settings(key, value) VALUES (?, ?)');
  if (!has.get('tittel')) put.run('tittel', JSON.stringify(''));
  if (!has.get('sjekkliste')) put.run('sjekkliste', JSON.stringify(DEFAULT_CHECKS));
  return db;
}

/** Kjør fn i en transaksjon (DatabaseSync er synkron, så dette er atomisk i prosessen). */
export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
