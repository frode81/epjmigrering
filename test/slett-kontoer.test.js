// Sletting av kontoer som aldri har registrert arbeid. Kontoer med aktivitet kan bare deaktiveres.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { startApp } from './helpers.js';

let t, db;
const ck = {}, id = {};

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
  for (const [u, role] of [['kari', 'medarbeider'], ['ola', 'medarbeider'], ['tom', 'medarbeider'], ['inn', 'medarbeider'], ['les', 'leser'], ['ko2', 'admin']]) {
    const r = await raw('POST', '/api/users', ck.admin, { username: u, name: u + ' Test', role, password: 'passord123' });
    id[u] = r.data.user.id;
  }
  id.adm = (await db.get("SELECT id FROM users WHERE username = 'adm'")).id;
  ck.kari = await login('kari', 'passord123');
  ck.ola = await login('ola', 'passord123');
  ck.inn = await login('inn', 'passord123'); // logget inn, men har ikke gjort noe
  await raw('POST', '/api/import', ck.admin, { rows: [{ id: 'S-1', avd: 'A' }, { id: 'S-2', avd: 'A' }] });
  const b = (await raw('POST', '/api/next', ck.kari)).data.bruker; // Kari har en reservasjon
  const b2 = (await raw('POST', '/api/next', ck.ola)).data.bruker;
  await raw('POST', `/api/brukere/${b2.id}/release`, ck.ola); // Ola har reservert og lagt tilbake: aktivitet i loggen
  assert.ok(b && b2);
});
after(() => t.close());

test('kontolista viser hvilke kontoer som er ubrukte', async () => {
  const u = Object.fromEntries((await raw('GET', '/api/users', ck.admin)).data.users.map((x) => [x.username, x.ubrukt]));
  assert.deepEqual(u, { adm: true, kari: false, ola: false, tom: true, inn: true, les: true, ko2: true });
});

test('sletting: ubrukte slettes, kontoer med arbeid og egen konto hoppes over', async () => {
  const r = await raw('POST', '/api/users/slett', ck.admin, { ids: [id.tom, id.inn, id.les, id.kari, id.ola, id.adm] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.slettet.sort(), [id.tom, id.inn, id.les].sort());
  assert.deepEqual(r.data.hoppet.map((h) => h.id).sort(), [id.kari, id.ola, id.adm].sort());
  const left = (await db.all('SELECT username FROM users ORDER BY username')).map((x) => x.username);
  assert.deepEqual(left, ['adm', 'kari', 'ko2', 'ola']);
  assert.equal((await raw('GET', '/api/me', ck.inn)).data.user, null);
  assert.equal((await db.get('SELECT COUNT(*) n FROM sessions WHERE user_id = ?', [id.inn])).n, 0); // øktene forsvinner med kontoen
  const log = await db.get("SELECT detaljer FROM logg WHERE handling = 'kontoer slettet'");
  assert.equal(JSON.parse(log.detaljer).antall, 3);
});

test('sletting: siste aktive koordinator kan ikke slettes, og bare koordinator kan slette', async () => {
  await raw('PATCH', `/api/users/${id.adm}`, ck.admin, { role: 'admin' });
  ck.ko2 = await login('ko2', 'passord123');
  await raw('PATCH', `/api/users/${id.adm}`, ck.ko2, { active: false }); // nå er ko2 eneste aktive koordinator
  const r = await raw('POST', '/api/users/slett', ck.ko2, { ids: [id.ko2] });
  assert.deepEqual(r.data.slettet, []);
  assert.equal((await raw('POST', '/api/users/slett', ck.kari, { ids: [id.ko2] })).status, 403);
  assert.equal((await raw('POST', '/api/users/slett', ck.ko2, { ids: [] })).status, 400);
});
