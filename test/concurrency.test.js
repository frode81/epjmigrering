// Innloggingsbegrensning, sjekkpunkter og samtidig bruk (mange medarbeidere samtidig). Se også api.test.js og hardening.test.js.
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
const ids = async () => (await db.all('SELECT id, epj_id FROM brukere ORDER BY rad')).map((r) => r.id);

before(async () => {
  db = openDb(':memory:');
  t = await startApp(db);
  ck.admin = (await raw('POST', '/api/setup', null, { username: 'adm', name: 'Adm', password: 'passord123' })).cookie;
  for (let i = 1; i <= 8; i++) {
    await raw('POST', '/api/users', ck.admin, { username: 'm' + i, name: 'Med ' + i, role: 'medarbeider', password: 'passord123' });
    ck['m' + i] = (await raw('POST', '/api/login', null, { username: 'm' + i, password: 'passord123' })).cookie;
  }
  await raw('POST', '/api/import', ck.admin, { rows: Array.from({ length: 20 }, (_, i) => ({ id: 'K-' + (i + 1), avd: 'Avd ' + (i % 3) })) });
});
after(() => t.close());

test('innlogging: mellomrom eller store bokstaver i brukernavnet gir ikke nye forsøk', async () => {
  await raw('POST', '/api/users', ck.admin, { username: 'offer', name: 'Offer', role: 'medarbeider', password: 'passord123' });
  const statuses = [];
  for (let i = 0; i < 12; i++) {
    const u = ' '.repeat(i % 4) + (i % 2 ? 'OFFER' : 'offer') + '\t'.repeat(i % 3);
    statuses.push((await raw('POST', '/api/login', null, { username: u, password: 'feil' + i })).status);
  }
  assert.deepEqual(statuses.slice(0, 10), Array(10).fill(401));
  assert.deepEqual(statuses.slice(10), [429, 429]);
  // riktig passord hjelper heller ikke før perioden er ute
  assert.equal((await raw('POST', '/api/login', null, { username: 'offer', password: 'passord123' })).status, 429);
});

test('sjekkpunkter som ikke finnes i sjekklisten ignoreres og logges ikke', async () => {
  const [id] = await ids();
  assert.equal((await raw('POST', `/api/brukere/${id}/claim`, ck.m1)).status, 200);
  const sjekk = { k1: true };
  for (let i = 0; i < 500; i++) sjekk['x' + i] = true;
  const n0 = (await db.get('SELECT COUNT(*) n FROM logg')).n;
  const r = await raw('PATCH', `/api/brukere/${id}`, ck.m1, { sjekk });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.bruker.sjekk, { k1: true });
  assert.equal((await db.get('SELECT COUNT(*) n FROM logg')).n - n0, 1);
  await raw('POST', `/api/brukere/${id}/release`, ck.m1);
});

test('mange medarbeidere henter samtidig: ingen får samme bruker, og ingen har mer enn én reservasjon', async () => {
  const users = Object.keys(ck).filter((k) => k.startsWith('m'));
  const res = await Promise.all(users.flatMap((u) => [raw('POST', '/api/next', ck[u]), raw('POST', '/api/next', ck[u])]));
  for (const r of res) assert.equal(r.status, 200);
  const now = Date.now();
  const claims = await db.all("SELECT claim_by, COUNT(*) n FROM brukere WHERE status = 'ny' AND claim_until > ? GROUP BY claim_by", [now]);
  assert.equal(claims.length, users.length);
  for (const c of claims) assert.equal(c.n, 1);
  for (const u of users) await raw('POST', '/api/next', ck[u]).then((r) => raw('POST', `/api/brukere/${r.data.bruker.id}/release`, ck[u]));
});

test('raske lagringer av samme bruker: siste notat og alle avkrysninger blir stående, og versjonen øker', async () => {
  const id = (await raw('POST', '/api/next', ck.m2)).data.bruker.id;
  const items = ['k1', 'k2', 'k3', 'k5', 'k6'];
  const v0 = (await db.get('SELECT updated_at v FROM brukere WHERE id = ?', [id])).v;
  // Kallene sendes samtidig, slik nettleseren kan gjøre over flere tilkoblinger
  const res = await Promise.all(items.map((k) => raw('PATCH', `/api/brukere/${id}`, ck.m2, { sjekk: { [k]: true } })));
  for (const r of res) assert.equal(r.status, 200);
  const r = await raw('PATCH', `/api/brukere/${id}`, ck.m2, { notat: 'siste versjon' });
  assert.deepEqual(Object.keys(r.data.bruker.sjekk).sort(), items);
  assert.equal(r.data.bruker.notat, 'siste versjon');
  const vs = res.map((x) => x.data.bruker.v);
  assert.equal(new Set(vs).size, vs.length); // hver lagring fikk sin egen versjon
  assert.ok(r.data.bruker.v > Math.max(...vs) && Math.min(...vs) > v0);
  await raw('POST', `/api/brukere/${id}/release`, ck.m2);
});

test('to endringer i samme millisekund: den andre oppdager den første (ingen tapt avkrysning)', async (ctx) => {
  const id = (await raw('POST', '/api/next', ck.m3)).data.bruker.id;
  const fixed = Date.now();
  await db.run("UPDATE brukere SET sjekk = '{}', sjekk_av = '{}', updated_at = ? WHERE id = ?", [fixed, id]);
  ctx.mock.method(Date, 'now', () => fixed); // alt skjer «i samme millisekund» som forrige endring av raden
  const [a, b] = await Promise.all([
    raw('PATCH', `/api/brukere/${id}`, ck.m3, { sjekk: { k1: true } }),
    raw('PATCH', `/api/brukere/${id}`, ck.m3, { sjekk: { k2: true } }),
  ]);
  ctx.mock.restoreAll();
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.notEqual(a.data.bruker.v, b.data.bruker.v);
  const row = await db.get('SELECT sjekk FROM brukere WHERE id = ?', [id]);
  assert.deepEqual(JSON.parse(row.sjekk), { k1: true, k2: true });
  await raw('POST', `/api/brukere/${id}/release`, ck.m3);
});

test('samtidige importer: unike radnumre og riktige antall', async () => {
  const list = (p) => Array.from({ length: 30 }, (_, i) => ({ id: `${p}-${i}`, avd: 'Ny avd' }));
  const [a, b, c] = await Promise.all([
    raw('POST', '/api/import', ck.admin, { rows: list('IA') }),
    raw('POST', '/api/import', ck.admin, { rows: list('IB') }),
    raw('POST', '/api/import', ck.admin, { rows: list('IA') }), // samme ID-er som den første
  ]);
  assert.equal(a.data.inserted + c.data.inserted, 30);
  assert.equal(a.data.skipped + c.data.skipped, 30);
  assert.equal(b.data.inserted, 30);
  const dup = await db.get('SELECT COUNT(*) n FROM (SELECT rad FROM brukere GROUP BY rad HAVING COUNT(*) > 1)');
  assert.equal(dup.n, 0);
});
