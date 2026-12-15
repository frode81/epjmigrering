// SQLite-adapter for Docker/Node (node:sqlite). Tilbyr samme asynkrone grensesnitt som D1-adapteret (d1.js):
//   get(sql, params) → rad | undefined      all(sql, params) → rader      run(sql, params) → { changes, lastId }
//   batch([[sql, params], …]) → resultater, atomisk (alt eller ingenting)
//   backup() → { body, type, ext }
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { param, returnsRows } from './sql.js';

const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations/', import.meta.url));

/** Eldre databaser (før skjemaet ble delt ut i migrations/) oppgraderes her, før skjemaet kjøres. */
function upgradeLegacy(db) {
  const hasTable = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  const hasCol = (t, c) => !!db.prepare(`SELECT 1 FROM pragma_table_info('${t}') WHERE name = ?`).get(c);
  // Revisjonslogg: EPJ-ID lagres også i loggen, slik at historikken overlever at brukerlista slettes. Eldre rader fylles ut fra brukere.
  if (hasTable('logg') && !hasCol('logg', 'epj_id')) {
    db.exec('ALTER TABLE logg ADD COLUMN epj_id TEXT');
    if (hasTable('brukere')) db.exec('UPDATE logg SET epj_id = (SELECT epj_id FROM brukere WHERE brukere.id = logg.bruker_id) WHERE bruker_id IS NOT NULL');
  }
  // Skjermer opprettet før IP-begrensning fantes mangler kolonnen.
  if (hasTable('screens') && !hasCol('screens', 'allow')) db.exec("ALTER TABLE screens ADD COLUMN allow TEXT NOT NULL DEFAULT ''");
}

/**
 * Kjører migrations/*.sql i navnerekkefølge, og hver fil bare én gang. Versjonene føres i schema_migrations
 * (filnavnet uten .sql). Hver fil og registreringen kjøres i én transaksjon.
 * Eldre databaser har ingen schema_migrations ennå: 0001 er idempotent, så den kjøres trygt og føres som kjørt.
 */
export function runMigrations(raw, dir = MIGRATIONS_DIR) {
  raw.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY)');
  const files = readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
  for (const f of files) {
    const version = f.slice(0, -'.sql'.length);
    // BEGIN IMMEDIATE låser databasen før sjekken, så to samtidige oppstarter ikke kjører samme fil begge.
    raw.exec('BEGIN IMMEDIATE');
    try {
      if (!raw.prepare('SELECT 1 FROM schema_migrations WHERE version = ?').get(version)) {
        raw.exec(readFileSync(join(dir, f), 'utf8'));
        raw.prepare('INSERT INTO schema_migrations(version) VALUES (?)').run(version);
      }
      raw.exec('COMMIT');
    } catch (e) { raw.exec('ROLLBACK'); throw e; }
  }
}

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
  upgradeLegacy(raw); // må kjøres før migrasjonene, slik at 0001 ikke møter eldre tabeller uten nye kolonner
  runMigrations(raw);
  // Eldre versjon hadde én felles skjermlenke i settings – flytt den til en egen skjerm.
  const old = raw.prepare("SELECT value FROM settings WHERE key = 'skjerm_token'").get();
  if (old) {
    try { const tok = JSON.parse(old.value); if (tok) raw.prepare('INSERT OR IGNORE INTO screens(name, token, created_at) VALUES (?, ?, ?)').run('Skjerm 1', tok, Date.now()); } catch { /* ignorer */ }
    raw.prepare("DELETE FROM settings WHERE key = 'skjerm_token'").run();
  }

  const cache = new Map();
  const stmt = (sql) => { let s = cache.get(sql); if (!s) { s = raw.prepare(sql); if (cache.size > 300) cache.clear(); cache.set(sql, s); } return s; };
  const exec1 = (sql, p = []) => {
    const s = stmt(sql), a = p.map(param);
    if (returnsRows(sql)) { const rows = s.all(...a); return { changes: rows.length, lastId: 0, rows }; }
    const r = s.run(...a);
    return { changes: Number(r.changes), lastId: Number(r.lastInsertRowid), rows: [] };
  };

  return {
    kind: 'sqlite',
    raw,
    async get(sql, p = []) { return stmt(sql).get(...p.map(param)); },
    async all(sql, p = []) { return stmt(sql).all(...p.map(param)); },
    async run(sql, p = []) { const r = exec1(sql, p); return { changes: r.changes, lastId: r.lastId }; },
    async batch(stmts) {
      // Ingen await inne i løkka, så ingen andre forespørsler slipper til midt i transaksjonen.
      raw.exec('BEGIN IMMEDIATE');
      try {
        const out = stmts.map(([sql, p]) => exec1(sql, p));
        raw.exec('COMMIT');
        return out;
      } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
    /** Fjern gammel klartekst som ellers blir liggende i ubrukte sider og loggfila (WAL), etter at kryptering er slått på. */
    async scrub() { try { raw.exec('PRAGMA wal_checkpoint(TRUNCATE); VACUUM;'); } catch { /* best effort */ } },
    /**
     * Skriver en hel, konsistent kopi til `file` (som ikke kan finnes fra før) mens appen kjører.
     * Økter, ubrukte innloggingslenker, skjermlenker og innloggingsbegrensninger fjernes fra kopien (de gir tilgang).
     */
    backupTo(file) {
      raw.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
      const copy = new DatabaseSync(file);
      try { copy.exec('DELETE FROM sessions; DELETE FROM login_tokens; DELETE FROM screens; DELETE FROM rate_limits;'); copy.exec('VACUUM'); } finally { copy.close(); }
    },
    /** Hel SQLite-fil til nedlasting (se backupTo). */
    async backup() {
      const dir = mkdtempSync(join(tmpdir(), 'epj-backup-'));
      const f = join(dir, 'backup.sqlite');
      try {
        this.backupTo(f);
        return { body: readFileSync(f), type: 'application/vnd.sqlite3', ext: 'sqlite' };
      } finally { rmSync(dir, { recursive: true, force: true }); }
    },
    close() { cache.clear(); raw.close(); },
  };
}
