// PostgreSQL-adapter for Docker/Node, med samme asynkrone grensesnitt som SQLite-adapteret (db.js) og D1-adapteret (d1.js):
//   get(sql, params) → rad | undefined      all(sql, params) → rader      run(sql, params) → { changes, lastId }
//   batch([[sql, params], …]) → resultater, atomisk (alt eller ingenting)
//   backup() → { body, type, ext }
// Brukes når DATABASE_URL er satt (f.eks. Azure Database for PostgreSQL). Appen skriver SQL i SQLite-dialekt; toPg()
// oversetter det lille som skiller: ?-parametre blir $1, $2 … og «IS ?» blir «IS NOT DISTINCT FROM $n». Resten
// (MAX(a, b) og COLLATE NOCASE) finnes som egen funksjon og sortering i skjemaet (migrations/postgres/).
import pg from 'pg';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dumpSql, param, returnsRows } from './sql.js';

export const PG_MIGRATIONS_DIR = fileURLToPath(new URL('../migrations/postgres/', import.meta.url));

// Låsenøkler (pg_advisory_xact_lock). Batcher kjøres etter hverandre, som i SQLite (BEGIN IMMEDIATE), så logikken er den samme.
const LOCK_MIGRATE = 7_301_001;
const LOCK_BATCH = 7_301_002;

// BIGINT (20) og NUMERIC (1700, f.eks. SUM over BIGINT) kommer som tekst fra pg. Appen bruker tall (ms-tidsstempler, id-er, antall).
const types = {
  getTypeParser(oid, format) {
    if (oid === 20 || oid === 1700) return (v) => (v === null ? null : Number(v));
    return pg.types.getTypeParser(oid, format);
  },
};

const cache = new Map();
/** Oversetter SQLite-SQL fra appen til PostgreSQL. Tekst i '…', "…" og kommentarer røres ikke. */
export function toPg(sql) {
  let out = cache.get(sql);
  if (out !== undefined) return out;
  out = '';
  let n = 0;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" || ch === '"') {
      let j = i + 1;
      while (j < sql.length) { if (sql[j] === ch) { if (sql[j + 1] === ch) { j += 2; continue; } break; } j++; }
      out += sql.slice(i, j + 1); i = j;
    } else if (ch === '-' && sql[i + 1] === '-') {
      const j = sql.indexOf('\n', i); const end = j < 0 ? sql.length : j;
      out += sql.slice(i, end); i = end - 1;
    } else if (ch === '?') {
      out += '$' + ++n;
    } else out += ch;
  }
  out = out.replace(/\bIS\s+NOT\s+(\$\d+)/gi, 'IS DISTINCT FROM $1').replace(/\bIS\s+(\$\d+)/gi, 'IS NOT DISTINCT FROM $1');
  if (cache.size > 500) cache.clear();
  cache.set(sql, out);
  return out;
}

const result = (sql, r) => ({ changes: returnsRows(sql) ? r.rows.length : (r.rowCount ?? 0), lastId: 0, rows: r.rows ?? [] });

/** Kjører migrations/postgres/*.sql i navnerekkefølge, hver fil én gang, alt i én transaksjon og under lås (flere oppstarter samtidig er trygt). */
export async function runPgMigrations(pool, dir = PG_MIGRATIONS_DIR) {
  const files = readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock($1)', [LOCK_MIGRATE]);
    await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY)');
    for (const f of files) {
      const version = f.slice(0, -'.sql'.length);
      if ((await c.query('SELECT 1 FROM schema_migrations WHERE version = $1', [version])).rowCount) continue;
      await c.query(readFileSync(join(dir, f), 'utf8'));
      await c.query('INSERT INTO schema_migrations(version) VALUES ($1)', [version]);
    }
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { c.release(); }
}

/** Vertsnavn og database fra tilkoblingsadressen, uten brukernavn og passord (til loggen). */
export function describeUrl(url) {
  try { const u = new URL(url); return `PostgreSQL ${u.hostname}${u.port ? ':' + u.port : ''}${u.pathname}`; } catch { return 'PostgreSQL'; }
}

/**
 * Kobler til PostgreSQL og kjører migreringene. `schema` (valgfritt) brukes av testene, som får hvert sitt skjema.
 * PG_POOL_MAX (standard 10) styrer antall samtidige tilkoblinger.
 */
export async function openPg(url, { schema, poolMax = process.env.PG_POOL_MAX } = {}) {
  const max = poolMax === undefined || poolMax === '' ? 10 : Number(poolMax);
  if (!Number.isInteger(max) || max < 1 || max > 500) throw new Error('PG_POOL_MAX må være et heltall fra 1 til 500');
  const pool = new pg.Pool({
    connectionString: url,
    max,
    types,
    allowExitOnIdle: true,
    connectionTimeoutMillis: 10_000,
    ...(schema ? { options: `-c search_path=${schema}` } : {}),
  });
  pool.on('error', (e) => console.error('PostgreSQL: ' + e.message)); // tapt tilkobling i bakgrunnen skal ikke stoppe appen
  try {
    if (schema) await pool.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
    await runPgMigrations(pool);
  } catch (e) { await pool.end().catch(() => {}); throw e; }

  const q = (client, sql, p = []) => client.query(toPg(sql), p.map(param));
  const db = {
    kind: 'postgres',
    pool,
    async get(sql, p) { return (await q(pool, sql, p)).rows[0]; },
    async all(sql, p) { return (await q(pool, sql, p)).rows; },
    async run(sql, p) { const r = result(sql, await q(pool, sql, p)); return { changes: r.changes, lastId: 0 }; },
    async batch(stmts) {
      if (!stmts.length) return [];
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        await c.query('SELECT pg_advisory_xact_lock($1)', [LOCK_BATCH]);
        const out = [];
        for (const [sql, p] of stmts) out.push(result(sql, await q(c, sql, p)));
        await c.query('COMMIT');
        return out;
      } catch (e) {
        await c.query('ROLLBACK').catch(() => {});
        throw e;
      } finally { c.release(); }
    },
    /** SQL-fil med alle data (ikke økter, innloggingslenker, skjermlenker eller innloggingsbegrensninger). Se README for gjenoppretting. */
    async backup() {
      const body = await dumpSql(db, {
        header: [
          '-- EPJ-migrering: sikkerhetskopi (data) for PostgreSQL.',
          '-- Gjenopprett i en tom database der appen har startet én gang (da er tabellene laget):',
          '--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f <denne fila>',
          'BEGIN;',
        ],
        insert: (t, cols, vals) => `INSERT INTO ${t}(${cols}) VALUES (${vals});`,
        footer: (tables) => [
          ...tables.filter((t) => t !== 'settings' && t !== 'bilder')
            .map((t) => `SELECT setval(pg_get_serial_sequence('${t}', 'id'), COALESCE((SELECT MAX(id) FROM ${t}), 0) + 1, false);`),
          'COMMIT;',
        ],
      });
      return { body, type: 'application/sql; charset=utf-8', ext: 'sql' };
    },
    async close() { await pool.end(); },
  };
  return db;
}
