// Innloggingsøkter: utløp, glidende fornyelse og at en utløpt økt ryddes bort.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, testDb } from './helpers.js';
import { SESSION_MS, tokenHash } from '../server/auth.js';

let t, db;
before(async () => {
  db = await testDb();
  t = await startApp(db);
  assert.equal((await login('POST', '/api/setup', { username: 'adm', name: 'Adm', password: 'passord123' })).status, 200);
});
after(async () => { t.close(); await db.close(); });

async function login(method = 'POST', path = '/api/login', body = { username: 'adm', password: 'passord123' }) {
  const r = await fetch(t.base + path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
const get = (path, cookie) => fetch(t.base + path, { headers: { cookie } });
const hashOf = (cookie) => tokenHash(cookie.split('=')[1]);

test('utløpt økt gir 401 og slettes fra databasen', async () => {
  const { cookie } = await login();
  assert.equal((await get('/api/state', cookie)).status, 200);
  await db.run('UPDATE sessions SET expires_at = ? WHERE token = ?', [Date.now() - 1000, hashOf(cookie)]);
  assert.equal((await get('/api/state', cookie)).status, 401);
  assert.equal(await db.get('SELECT 1 x FROM sessions WHERE token = ?', [hashOf(cookie)]), undefined);
  assert.equal((await (await get('/api/me', cookie)).json()).user, null);
});

test('økt som snart går ut, fornyes (ny cookie og nytt utløp); en fersk økt røres ikke', async () => {
  const { cookie } = await login();
  const fersk = await get('/api/state', cookie);
  assert.equal(fersk.headers.get('set-cookie'), null, 'ingen fornyelse når det er god tid igjen');
  const snart = Date.now() + SESSION_MS / 4;
  await db.run('UPDATE sessions SET expires_at = ? WHERE token = ?', [snart, hashOf(cookie)]);
  const r = await get('/api/state', cookie);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie') || '', new RegExp(`Max-Age=${Math.floor(SESSION_MS / 1000)}`));
  const { expires_at } = await db.get('SELECT expires_at FROM sessions WHERE token = ?', [hashOf(cookie)]);
  assert.ok(expires_at > Date.now() + SESSION_MS - 60e3, 'utløpet er flyttet fram');
});

test('ny innlogging rydder bort utløpte økter', async () => {
  const { cookie } = await login();
  await db.run('UPDATE sessions SET expires_at = ? WHERE token = ?', [Date.now() - 1000, hashOf(cookie)]);
  await login();
  assert.equal(await db.get('SELECT 1 x FROM sessions WHERE token = ?', [hashOf(cookie)]), undefined);
});
