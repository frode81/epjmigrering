// Oppstart for Docker/Node. Cloudflare Workers bruker worker.js i stedet; selve appen (app.js) er den samme.
import { serve } from '@hono/node-server';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createApp } from './app.js';
import { HubCore } from './hub.js';
import { staticFiles } from './static.js';
import { backupConfig, startAutoBackup } from './autobackup.js';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DB_FILE = process.env.DB_FILE || './data/epj-migrering.sqlite';
const PUBLIC_DIR = fileURLToPath(new URL('../public', import.meta.url));
const loopback = (a) => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';

/** Innloggingsinnstillingene (se entra.js). Klienthemmeligheten kan ligge i en fil (ENTRA_CLIENT_SECRET_FILE), som DATA_KEY. */
const loginEnv = () => ({
  ...process.env,
  ENTRA_CLIENT_SECRET: process.env.ENTRA_CLIENT_SECRET_FILE ? readFileSync(process.env.ENTRA_CLIENT_SECRET_FILE, 'utf8').trim() : process.env.ENTRA_CLIENT_SECRET,
});

let db, app, server, stopBackup = () => {};
try {
  const dataKey = process.env.DATA_KEY_FILE ? readFileSync(process.env.DATA_KEY_FILE, 'utf8') : process.env.DATA_KEY;
  db = openDb(DB_FILE);
  const hub = new HubCore({ onScreenClose: (sid) => db.run('UPDATE screens SET last_seen = ? WHERE id = ?', [Date.now(), sid]) });
  app = await createApp(db, {
    hub,
    dataKey,
    assets: staticFiles(PUBLIC_DIR),
    socketIp: (c) => c.env?.incoming?.socket?.remoteAddress ?? '',
    healthz: (c) => loopback(c.env?.incoming?.socket?.remoteAddress ?? ''),
    secureCookie: process.env.COOKIE_SECURE === '1',
    trustProxy: process.env.TRUST_PROXY,
    allowIps: process.env.ALLOW_IPS,
    loginIpMax: process.env.LOGIN_IP_MAX,
    login: loginEnv(),
    tz: process.env.TZ || 'Europe/Oslo',
  });
  const backup = backupConfig();
  if (backup) stopBackup = startAutoBackup(db, backup);
} catch (e) { console.error('Kan ikke starte: ' + e.message); process.exit(1); }

server = serve({ fetch: app.fetch, port: PORT, hostname: HOST }, () => {
  console.log(`EPJ-migrering kjører på http://localhost:${PORT}  (database: ${DB_FILE})`);
  if (process.env.ALLOW_IPS) console.log(`IP-begrensning aktiv: ${process.env.ALLOW_IPS}`);
});

function shutdown() {
  stopBackup();
  app.close();
  server.close(() => { db.close(); process.exit(0); });
  server.closeAllConnections?.();
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
