// Cloudflare D1-adapter med samme asynkrone grensesnitt som SQLite-adapteret (db.js).
// D1 har ingen interaktive transaksjoner: atomiske endringer gjøres med batch() eller som én enkelt SQL-setning.
import { dumpSql, param, returnsRows } from './sql.js';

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
      const body = await dumpSql(db, {
        header: ['-- EPJ-migrering: sikkerhetskopi (data). Kjør migreringene først, deretter: npx wrangler d1 execute DB --remote --file=<denne fila>'],
        insert: (t, cols, vals) => `INSERT OR REPLACE INTO ${t}(${cols}) VALUES (${vals});`,
      });
      return { body, type: 'application/sql; charset=utf-8', ext: 'sql' };
    },
  };
  return db;
}
