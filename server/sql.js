// Felles hjelpefunksjoner for databaseadaptrene (db.js og d1.js) og kallerne deres.
// Ingen node:-importer, så Workeren (Cloudflare) kan bruke fila uendret.

/** Gjør om en parameter til noe både SQLite og D1 godtar: undefined og NaN/Infinity blir NULL, true/false blir 1/0. */
export function param(v) {
  if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) return null;
  if (typeof v === 'boolean') return +v;
  return v;
}

/** Om setningen gir rader tilbake (SELECT/WITH/PRAGMA eller ... RETURNING). */
export function returnsRows(sql) {
  return /^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql) || /\bRETURNING\b/i.test(sql);
}

/** Brudd på en UNIQUE-regel (SQLite/D1: «UNIQUE constraint failed», PostgreSQL: kode 23505). */
export const isUniqueError = (e) => e?.code === '23505' || /UNIQUE/i.test(String(e?.message));

/** Kjør mange setninger i batcher på maks `size`. Hver batch er atomisk for seg, ikke hele lista. Returnerer resultatet for hver setning. */
export async function batchChunked(db, stmts, size = 400) {
  const out = [];
  for (let i = 0; i < stmts.length; i += size) out.push(...await db.batch(stmts.slice(i, i + size)));
  return out;
}

const sqlValue = (v) => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  const s = String(v).replace(/'/g, "''");
  return "'" + s + "'"; // linjeskift er lov inne i en SQL-streng; lange kjeder av char(10) ville truffet SQLite sin uttrykksdybde ved gjenoppretting
};
/** Tabeller som tas med i SQL-sikkerhetskopien (ikke økter, innloggingslenker, skjermlenker eller teller for innloggingsforsøk). */
export const DUMP_TABLES = ['users', 'settings', 'avdelinger', 'brukere', 'logg', 'bilder', 'kunngjoringer'];

/**
 * Lager en SQL-fil med INSERT-setninger for alle data (D1 og PostgreSQL). Radene leses 500 om gangen.
 * insert(tabell, 'kol1, kol2', 'verdi1, verdi2') → én setning. header/footer er ekstra linjer først og sist.
 */
export async function dumpSql(db, { header = [], insert, footer = () => [] }) {
  const out = [...header];
  for (const t of DUMP_TABLES) {
    for (let last = -1; ;) {
      const rows = t === 'settings'
        ? await db.all('SELECT * FROM settings ORDER BY key')
        : t === 'bilder'
          ? await db.all('SELECT * FROM bilder ORDER BY id')
          : await db.all(`SELECT * FROM ${t} WHERE id > ? ORDER BY id LIMIT 500`, [last]);
      for (const r of rows) {
        const cols = Object.keys(r);
        out.push(insert(t, cols.join(', '), cols.map((c) => sqlValue(r[c])).join(', ')));
      }
      if (t === 'settings' || t === 'bilder' || rows.length < 500) break;
      last = rows[rows.length - 1].id;
    }
  }
  out.push(...footer(DUMP_TABLES));
  return out.join('\n') + '\n';
}
