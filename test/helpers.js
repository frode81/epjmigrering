// Starter appen på en tilfeldig port, på samme måte som server/index.js (Node + HubCore + statiske filer).
import { after } from 'node:test';
import { serve } from '@hono/node-server';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';
import { HubCore } from '../server/hub.js';
import { staticFiles } from '../server/static.js';
import { openDb } from '../server/db.js';
import { openPg } from '../server/pg.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public', import.meta.url));
const loopback = (a) => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';

/** createApp med de samme valgene som Docker-oppstarten bruker. */
export const makeApp = (db, opts = {}) => createApp(db, {
  hub: new HubCore({ onScreenClose: (sid) => db.run('UPDATE screens SET last_seen = ? WHERE id = ?', [Date.now(), sid]) }),
  assets: staticFiles(PUBLIC_DIR),
  socketIp: (c) => c.env?.incoming?.socket?.remoteAddress ?? '',
  healthz: (c) => loopback(c.env?.incoming?.socket?.remoteAddress ?? ''),
  ...opts,
});

/** Lager appen og lytter på 127.0.0.1. Returnerer { app, base, close }. */
export async function startApp(db, opts = {}) {
  const app = await makeApp(db, opts);
  const server = await new Promise((resolve) => { const s = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }, () => resolve(s)); });
  return {
    app, server,
    base: `http://127.0.0.1:${server.address().port}`,
    close() { app.close(); server.closeAllConnections?.(); server.close(); },
  };
}

/**
 * Ny, tom testdatabase. Standard er SQLite i minnet. Med TEST_DATABASE_URL (f.eks. postgres://postgres@127.0.0.1/postgres)
 * kjøres de samme testene mot PostgreSQL: hver database får sitt eget skjema, som slettes når den lukkes.
 * Med TEST_DB=d1 kjøres de mot Cloudflare D1 (lokalt, via wrangler), se d1-helper.js.
 */
let pgSeq = 0;
export async function testDb() {
  if (isD1()) return (await import('./d1-helper.js')).openTestD1(); // TEST_DB=d1: ekte D1 lokalt (Cloudflare-driften)
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return openDb(':memory:');
  const schema = `t_${Date.now().toString(36)}_${process.pid}_${++pgSeq}`;
  const db = await openPg(url, { schema, poolMax: 20 });
  if (pgSeq === 1) await ryddGamleSkjema(db); // ikke alle testfiler lukker databasen; skjema fra tidligere kjøringer slettes her
  const close = db.close;
  db.close = async () => { await db.pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(() => {}); await close(); };
  return db;
}
/** Sletter testskjema som er over en time gamle (navnet starter med tidspunktet i base36). */
async function ryddGamleSkjema(db) {
  const grense = Date.now() - 3600_000;
  for (const { nspname } of await db.all("SELECT nspname FROM pg_namespace WHERE nspname LIKE 't\\_%'")) {
    const t = parseInt(nspname.split('_')[1], 36);
    if (Number.isFinite(t) && t < grense) await db.pool.query(`DROP SCHEMA IF EXISTS ${nspname} CASCADE`).catch(() => {});
  }
}
export const isPg = () => !!process.env.TEST_DATABASE_URL;
export const isD1 = () => process.env.TEST_DB === 'd1';
// Registreres når helpers.js lastes (øverst i testfila), så det gjelder hele fila, ikke bare én test.
if (isD1()) after(async () => (await import('./d1-helper.js')).closeAllD1());
