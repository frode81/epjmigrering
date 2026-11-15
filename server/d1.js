// Cloudflare D1-adapter med samme asynkrone grensesnitt som SQLite-adapteret (db.js).
// D1 har ingen interaktive transaksjoner: atomiske endringer gjøres med batch() eller som én enkelt SQL-setning.
const param = (v) => (v === undefined || (typeof v === 'number' && !Number.isFinite(v)) ? null : typeof v === 'boolean' ? +v : v);
const returnsRows = (sql) => /^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql) || /\bRETURNING\b/i.test(sql);

const sqlValue = (v) => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  const s = String(v).replace(/'/g, "''");
  return "'" + s + "'"; // linjeskift er lov inne i en SQL-streng; lange kjeder av char(10) ville truffet SQLite sin uttrykksdybde ved gjenoppretting
};
// Tabeller som tas med i sikkerhetskopien (ikke økter, innloggingslenker, skjermlenker eller teller for innloggingsforsøk).
const DUMP_TABLES = ['users', 'settings', 'avdelinger', 'brukere', 'logg'];

export function d1Db(d1) {
  const bind = (sql, p = []) => d1.prepare(sql).bind(...p.map(param));
  const db = {
    kind: 'd1',
    async get(sql, p) { return (await bind(sql, p).first()) ?? undefined; },
    async all(sql, p) { return (await bind(sql, p).all()).results; },
    async run(sql, p) {
      if (returnsRows(sql)) { const r = await bind(sql, p).all(); return { changes: r.results.length, lastId: 0 }; }
      const r = await bind(sql, p).run();
      return { changes: r.meta.changes ?? 0, lastId: r.meta.last_row_id ?? 0 };
    },
    async batch(stmts) {
      if (!stmts.length) return [];
      const res = await d1.batch(stmts.map(([sql, p]) => bind(sql, p)));
      return res.map((r, i) => ({ changes: returnsRows(stmts[i][0]) ? r.results.length : (r.meta.changes ?? 0), lastId: r.meta.last_row_id ?? 0, rows: r.results ?? [] }));
    },
    /** SQL-fil med INSERT-setninger for alle data. Gjenopprett med `wrangler d1 execute DB --remote --file=…` mot en database der migreringene er kjørt. */
    async backup() {
      const out = ['-- EPJ-migrering: sikkerhetskopi (data). Kjør migreringene først, deretter: npx wrangler d1 execute DB --remote --file=<denne fila>'];
      for (const t of DUMP_TABLES) {
        for (let last = -1; ;) {
          const key = t === 'settings' ? 'key' : 'id';
          const rows = t === 'settings'
            ? (await db.all('SELECT * FROM settings ORDER BY key')).slice(0)
            : await db.all(`SELECT * FROM ${t} WHERE id > ? ORDER BY id LIMIT 500`, [last]);
          for (const r of rows) {
            const cols = Object.keys(r);
            out.push(`INSERT OR REPLACE INTO ${t}(${cols.join(', ')}) VALUES (${cols.map((c) => sqlValue(r[c])).join(', ')});`);
          }
          if (t === 'settings' || rows.length < 500) break;
          last = rows[rows.length - 1][key];
        }
      }
      return { body: out.join('\n') + '\n', type: 'application/sql; charset=utf-8', ext: 'sql' };
    },
  };
  return db;
}
