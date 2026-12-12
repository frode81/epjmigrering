// Utløpt reservasjon: «Fortsett» (extend) virker når ingen andre har tatt brukeren, og «Hent neste» gir ikke tilbake den samme.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { startApp } from './helpers.js';

let t, db;
const ck = {};

async function raw(method, path, cookie, body) {
  const h = {};
  if (cookie) h.cookie = cookie;
  if (method !== 'GET') h['content-type'] = 'application/json';
  const r = await fetch(t.base + path, { method, headers: h, body: method !== 'GET' ? JSON.stringify(body ?? {}) : undefined });
  const sc = r.headers.get('set-cookie');
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, cookie: sc ? sc.split(';')[0] : null };
}
const login = async (username, password) => (await raw('POST', '/api/login', null, { username, password })).cookie;

before(async () => {
  db = openDb(':memory:');
  t = await startApp(db);
  ck.admin = (await raw('POST', '/api/setup', null, { username: 'adm', name: 'Ada Koordinator', password: 'passord123' })).cookie;
  for (const u of ['kari', 'ola']) {
    await raw('POST', '/api/users', ck.admin, { username: u, name: u + ' Test', role: 'medarbeider', password: 'passord123' });
    ck[u] = await login(u, 'passord123');
  }
  await raw('POST', '/api/import', ck.admin, { rows: [{ id: 'U-1', avd: 'A' }, { id: 'U-2', avd: 'A' }, { id: 'U-3', avd: 'A' }] });
});
after(() => t.close());

test('utløpt reservasjon: fortsett, hent neste uten å få samme tilbake, og 409 når en annen har tatt den', async (ctx) => {
  let clock = Date.now();
  ctx.mock.method(Date, 'now', () => clock);
  const b = (await raw('POST', '/api/next', ck.kari)).data.bruker;
  assert.equal(b.epjId, 'U-1');
  clock += 61 * 60e3; // reservasjonen går ut
  const ext = await raw('POST', `/api/brukere/${b.id}/extend`, ck.kari);
  assert.equal(ext.status, 200);
  assert.ok(ext.data.bruker.claimUntil > clock);
  clock += 61 * 60e3;
  const n = await raw('POST', '/api/next', ck.kari, { exclude: b.id });
  assert.equal(n.data.bruker.epjId, 'U-2', 'den utløpte hoppes over når den er ekskludert');
  const o = await raw('POST', '/api/next', ck.ola); // U-1 er ledig igjen og går til Ola
  assert.equal(o.data.bruker.epjId, 'U-1');
  assert.equal((await raw('POST', `/api/brukere/${b.id}/extend`, ck.kari)).status, 409);
  ctx.mock.restoreAll();
});
