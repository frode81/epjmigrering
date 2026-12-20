// Mange deler én IP-adresse (NAT i kommunenettet). Feil med én lenke (en gammel skjermlenke på en TV som prøver igjen,
// en innloggingslenke som allerede er brukt) skal ikke stenge alle andre bak samme IP ute.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, testDb } from './helpers.js';

let t, admin;
before(async () => {
  t = await startApp(await testDb());
  admin = (await call('POST', '/api/setup', null, { username: 'adm', name: 'Adm', password: 'passord123' })).cookie;
  assert.equal((await call('POST', '/api/users', admin, { username: 'kari', name: 'Kari', role: 'medarbeider', password: 'passord123' })).status, 200);
});
after(() => t.close());

async function call(method, path, cookie, body) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (method !== 'GET') headers['content-type'] = 'application/json';
  const r = await fetch(t.base + path, { method, headers, body: method !== 'GET' ? JSON.stringify(body ?? {}) : undefined });
  const sc = r.headers.get('set-cookie');
  let data; try { data = await r.json(); } catch { data = null; }
  return { status: r.status, data, cookie: sc ? sc.split(';')[0] : null };
}

test('en skjerm med gammel lenke som prøver igjen, stenger ikke ute de andre skjermene på samme IP', async () => {
  const a = (await call('POST', '/api/screens', admin, { name: 'TV 1' })).data.screen;
  const b = (await call('POST', '/api/screens', admin, { name: 'TV 2' })).data.screen;
  const gammel = a.token;
  await call('POST', `/api/screens/${a.id}/rotate`, admin);
  for (let i = 0; i < 15; i++) assert.notEqual((await call('GET', '/api/screen/' + gammel)).status, 200);
  assert.equal((await call('GET', '/api/screen/' + b.token)).status, 200, 'TV 2 virker fortsatt');
  // Den gamle lenken er fortsatt begrenset for seg selv
  assert.equal((await call('GET', '/api/screen/' + gammel)).status, 429);
});

test('brukte innloggingslenker fra samme IP stenger ikke ute andres lenker', async () => {
  const users = (await call('GET', '/api/users', admin)).data.users;
  const kari = users.find((u) => u.username === 'kari');
  const brukt = (await call('POST', `/api/users/${kari.id}/login-link`, admin)).data.token;
  assert.equal((await call('POST', '/api/login-link', null, { token: brukt })).status, 200);
  // Lenken åpnes igjen (ny fane, oppdatering, dobbelttrykk) – og andre skriver inn feil lenker
  for (let i = 0; i < 12; i++) assert.equal((await call('POST', '/api/login-link', null, { token: brukt })).status === 200, false);
  for (let i = 0; i < 12; i++) await call('POST', '/api/login-link', null, { token: 'x'.repeat(30) + i });
  const ny = (await call('POST', `/api/users/${kari.id}/login-link`, admin)).data.token;
  assert.equal((await call('POST', '/api/login-link', null, { token: ny })).status, 200, 'en gyldig lenke virker');
});

test('gjetting med mange ulike lenker stoppes av grensen per IP (LOGIN_IP_MAX)', async () => {
  const t2 = await startApp(await testDb(), { loginIpMax: 10 });
  try {
    const statuses = [];
    for (let i = 0; i < 12; i++) statuses.push((await fetch(t2.base + '/api/screen/' + 'g'.repeat(30) + i)).status);
    for (let i = 0; i < 3; i++) {
      statuses.push((await fetch(t2.base + '/api/login-link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 'h'.repeat(30) + i }) })).status);
    }
    assert.deepEqual(statuses.slice(0, 10), Array(10).fill(404));
    assert.deepEqual(statuses.slice(10), Array(5).fill(429));
  } finally { t2.close(); }
});
