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

/** Kjør mange setninger i batcher på maks `size`. Hver batch er atomisk for seg, ikke hele lista. Returnerer resultatet for hver setning. */
export async function batchChunked(db, stmts, size = 400) {
  const out = [];
  for (let i = 0; i < stmts.length; i += size) out.push(...await db.batch(stmts.slice(i, i + size)));
  return out;
}
