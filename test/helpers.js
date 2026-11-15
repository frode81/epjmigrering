// Starter appen på en tilfeldig port, på samme måte som server/index.js (Node + HubCore + statiske filer).
import { serve } from '@hono/node-server';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';
import { HubCore } from '../server/hub.js';
import { staticFiles } from '../server/static.js';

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
