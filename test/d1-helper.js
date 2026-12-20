// Ekte Cloudflare D1 lokalt (workerd via wrangler sin getPlatformProxy), så testene kan kjøres mot samme database som
// Cloudflare-driften bruker: TEST_DB=d1 npm test. Hver testdatabase er en ny, tom D1 i en midlertidig mappe.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { d1Db } from '../server/d1.js';

const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations/', import.meta.url));

/** Deler en migreringsfil i enkeltsetninger (som wrangler gjør). Tekst i '…'/"…" og --kommentarer håndteres. */
export function splitSql(sql) {
  const out = [];
  let cur = '';
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" || ch === '"') {
      let j = i + 1;
      while (j < sql.length) { if (sql[j] === ch) { if (sql[j + 1] === ch) { j += 2; continue; } break; } j++; }
      cur += sql.slice(i, j + 1); i = j;
    } else if (ch === '-' && sql[i + 1] === '-') {
      const j = sql.indexOf('\n', i); i = j < 0 ? sql.length : j; cur += '\n';
    } else if (ch === ';') {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// Ikke alle testfiler lukker databasen sin. En åpen workerd-prosess holder testfila i live, så helpers.js lukker alle til slutt.
const open = new Set();
export async function closeAllD1() { for (const db of [...open]) await db.close(); }

/** Ny, tom D1-database med alle migreringene kjørt. close() stopper workerd og sletter mappa. */
export async function openTestD1() {
  process.env.WRANGLER_SEND_METRICS ??= 'false';
  const { getPlatformProxy } = await import('wrangler');
  const dir = mkdtempSync(join(tmpdir(), 'epj-d1-'));
  const config = join(dir, 'wrangler.json');
  writeFileSync(config, JSON.stringify({
    name: 'epj-test', compatibility_date: '2026-07-01', compatibility_flags: ['nodejs_compat'],
    d1_databases: [{ binding: 'DB', database_name: 'epj-test', database_id: 'epj-test' }],
  }));
  const { env, dispose } = await getPlatformProxy({ configPath: config, persist: { path: join(dir, 'state') } });
  try {
    for (const f of readdirSync(MIGRATIONS_DIR).filter((x) => /^\d{4}_.*\.sql$/.test(x)).sort()) {
      await env.DB.batch(splitSql(readFileSync(join(MIGRATIONS_DIR, f), 'utf8')).map((s) => env.DB.prepare(s)));
    }
  } catch (e) { await dispose(); rmSync(dir, { recursive: true, force: true }); throw e; }
  const db = d1Db(env.DB);
  db.d1 = env.DB;
  db.close = async () => { if (!open.delete(db)) return; await dispose(); rmSync(dir, { recursive: true, force: true }); };
  open.add(db);
  return db;
}
