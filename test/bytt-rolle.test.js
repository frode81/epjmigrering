// Bytt rolle: koordinator kan se og bruke appen som medarbeider eller kun lesing i én økt. Serveren håndhever den valgte rollen.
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
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? null };
}
const login = async (username, password) => (await raw('POST', '/api/login', null, { username, password })).cookie;
const me = async (cookie) => (await raw('GET', '/api/me', cookie)).data.user;

before(async () => {
  db = openDb(':memory:');
  t = await startApp(db);
  ck.admin = (await raw('POST', '/api/setup', null, { username: 'adm', name: 'Ada Koordinator', password: 'passord123' })).cookie;
  await raw('POST', '/api/users', ck.admin, { username: 'kari', name: 'Kari Test', role: 'medarbeider', password: 'passord123' });
  await raw('POST', '/api/import', ck.admin, { rows: [{ id: 'R-1', avd: 'Avd A' }, { id: 'R-2', avd: 'Avd A' }] });
  ck.kari = await login('kari', 'passord123');
  ck.admin2 = await login('adm', 'passord123'); // samme koordinator på en annen enhet
});
after(() => t.close());

test('bytt rolle: medarbeider mister admin-tilgang, men kan migrere; tilbake gir alt igjen', async () => {
  const r = await raw('POST', '/api/me/rolle', ck.admin, { rolle: 'medarbeider' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual([r.data.user.role, r.data.user.ekteRolle], ['medarbeider', 'admin']);
  assert.deepEqual([(await me(ck.admin)).role, (await me(ck.admin)).ekteRolle], ['medarbeider', 'admin']);
  assert.equal((await raw('GET', '/api/users', ck.admin)).status, 403, 'Admin er stengt');
  assert.equal((await raw('GET', '/api/hjelp', ck.admin)).data.hjelp.rolle, 'medarbeider', 'hjelp for medarbeider');
  assert.equal((await raw('POST', '/api/next', ck.admin, {})).status, 200, 'kan hente neste bruker');
  // bare denne økten: samme konto på en annen enhet er fortsatt koordinator
  assert.equal((await me(ck.admin2)).role, 'admin');
  assert.equal((await me(ck.admin2)).ekteRolle, undefined);
  assert.equal((await raw('GET', '/api/users', ck.admin2)).status, 200);
  // tilbake
  const b = await raw('POST', '/api/me/rolle', ck.admin, { rolle: 'admin' });
  assert.equal(b.status, 200);
  assert.equal(b.data.user.ekteRolle, undefined);
  assert.equal((await me(ck.admin)).role, 'admin');
  assert.equal((await raw('GET', '/api/users', ck.admin)).status, 200);
  const logg = (await db.all("SELECT handling FROM logg WHERE handling IN ('byttet rolle', 'tilbake til koordinator') ORDER BY id")).map((x) => x.handling);
  assert.deepEqual(logg, ['byttet rolle', 'tilbake til koordinator']);
});

test('bytt rolle: kun lesing kan ikke skrive; koordinator kan bytte direkte mellom rollene', async () => {
  assert.equal((await raw('POST', '/api/me/rolle', ck.admin, { rolle: 'leser' })).status, 200);
  assert.equal((await me(ck.admin)).role, 'leser');
  assert.equal((await raw('POST', '/api/next', ck.admin, {})).status, 403);
  assert.equal((await raw('POST', '/api/me/rolle', ck.admin, { rolle: 'medarbeider' })).status, 200, 'bytte videre som leser');
  assert.equal((await me(ck.admin)).role, 'medarbeider');
  assert.equal((await raw('POST', '/api/me/rolle', ck.admin, { rolle: 'admin' })).status, 200);
});

test('bytt rolle: bare for koordinator, ukjente roller avvises, og en koordinator som mister rollen får den ikke igjen', async () => {
  assert.equal((await raw('POST', '/api/me/rolle', ck.kari, { rolle: 'admin' })).status, 403);
  assert.equal((await raw('POST', '/api/me/rolle', ck.kari, { rolle: 'leser' })).status, 403);
  assert.equal((await raw('POST', '/api/me/rolle', ck.admin, { rolle: 'sjef' })).status, 400);
  assert.equal((await raw('POST', '/api/me/rolle', null, { rolle: 'admin' })).status, 401);
  // en ny koordinator bytter til medarbeider og blir så nedgradert av en annen koordinator: økten (om den overlever) er ikke koordinator
  await raw('POST', '/api/users', ck.admin, { username: 'ole', name: 'Ole Koord', role: 'admin', password: 'passord123' });
  const ole = await login('ole', 'passord123');
  await raw('POST', '/api/me/rolle', ole, { rolle: 'medarbeider' });
  await db.run("UPDATE users SET role = 'medarbeider' WHERE username = 'ole'"); // direkte, så økten består
  assert.equal((await me(ole)).ekteRolle, undefined);
  assert.equal((await raw('POST', '/api/me/rolle', ole, { rolle: 'admin' })).status, 403);
});
