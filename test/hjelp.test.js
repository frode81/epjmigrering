// Hjelp («?»-knappen): én tekst per rolle med standardinnhold. Koordinator endrer, forhåndsviser og tilbakestiller under Admin → Hjelp.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { DEFAULT_HJELP } from '../server/defaults.js';
import { startApp } from './helpers.js';

let t, db;
const ck = {};
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cf000000030101005a4b0b9e0000000049454e44ae426082', 'hex');

async function raw(method, path, cookie, body, headers = {}) {
  const h = { ...headers };
  if (cookie) h.cookie = cookie;
  if (method !== 'GET' && !h['content-type']) h['content-type'] = 'application/json';
  const r = await fetch(t.base + path, { method, headers: h, body: method !== 'GET' ? JSON.stringify(body ?? {}) : undefined });
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? null };
}
const login = async (username, password) => (await raw('POST', '/api/login', null, { username, password })).cookie;
const min = async (who) => (await raw('GET', '/api/hjelp', ck[who])).data.hjelp;

before(async () => {
  db = openDb(':memory:');
  t = await startApp(db);
  ck.admin = (await raw('POST', '/api/setup', null, { username: 'adm', name: 'Ada Koordinator', password: 'passord123' })).cookie;
  await raw('POST', '/api/users', ck.admin, { username: 'kari', name: 'Kari Test', role: 'medarbeider', password: 'passord123' });
  await raw('POST', '/api/users', ck.admin, { username: 'les', name: 'Lise Leser', role: 'leser', password: 'passord123' });
  ck.kari = await login('kari', 'passord123');
  ck.les = await login('les', 'passord123');
});
after(() => t.close());

test('hjelp: hver rolle får sin egen standardtekst', async () => {
  for (const [who, rolle] of [['admin', 'admin'], ['kari', 'medarbeider'], ['les', 'leser']]) {
    const h = await min(who);
    assert.equal(h.rolle, rolle);
    assert.equal(h.tekst, DEFAULT_HJELP[rolle]);
    assert.equal(h.standard, true);
    assert.deepEqual(h.bilder, []);
  }
  assert.notEqual(DEFAULT_HJELP.medarbeider, DEFAULT_HJELP.admin);
  assert.equal((await raw('GET', '/api/hjelp', null)).status, 401);
});

test('hjelp: koordinator endrer teksten for én rolle; bare den rollen ser den', async () => {
  const put = await raw('PUT', '/api/hjelp/medarbeider', ck.admin, { tekst: '  ## Start\r\n- Hent neste  ' });
  assert.equal(put.status, 200, JSON.stringify(put.data));
  assert.equal(put.data.hjelp.tekst, '## Start\n- Hent neste');
  assert.equal(put.data.hjelp.standard, false);
  assert.equal(put.data.hjelp.endretAv, 'Ada Koordinator');
  assert.equal((await min('kari')).tekst, '## Start\n- Hent neste');
  assert.equal((await min('les')).tekst, DEFAULT_HJELP.leser, 'leser er uendret');
  const alle = (await raw('GET', '/api/hjelp/alle', ck.admin)).data.hjelp;
  assert.deepEqual(alle.map((h) => [h.rolle, h.standard]), [['admin', true], ['medarbeider', false], ['leser', true]]);
  const logg = await db.get("SELECT * FROM logg WHERE handling = 'hjelpetekst endret' ORDER BY id DESC");
  assert.ok(logg);
});

test('hjelp: koordinator kan forhåndsvise andre roller, andre kan ikke', async () => {
  assert.equal((await raw('GET', '/api/hjelp?rolle=leser', ck.admin)).data.hjelp.rolle, 'leser');
  assert.equal((await raw('GET', '/api/hjelp?rolle=admin', ck.kari)).status, 403);
  assert.equal((await raw('GET', '/api/hjelp?rolle=admin', ck.les)).status, 403);
  assert.equal((await raw('GET', '/api/hjelp?rolle=medarbeider', ck.les)).data.hjelp.rolle, 'medarbeider', 'alle kan se hjelp for migrering');
  assert.equal((await raw('GET', '/api/hjelp?rolle=medarbeider', ck.kari)).status, 200, 'egen rolle er lov');
  assert.equal((await raw('GET', '/api/hjelp?rolle=sjef', ck.admin)).status, 400);
});

test('hjelp: bare koordinator endrer, og feil input avvises', async () => {
  for (const who of ['kari', 'les']) {
    assert.equal((await raw('PUT', '/api/hjelp/medarbeider', ck[who], { tekst: 'Hei' })).status, 403);
    assert.equal((await raw('DELETE', '/api/hjelp/medarbeider', ck[who])).status, 403);
    assert.equal((await raw('GET', '/api/hjelp/alle', ck[who])).status, 403);
  }
  assert.equal((await raw('PUT', '/api/hjelp/sjef', ck.admin, { tekst: 'Hei' })).status, 404);
  for (const body of [{}, { tekst: 42 }, { tekst: '   ' }, { tekst: 'x'.repeat(4001) }, { tekst: 'ok', bilder: 'abc' }]) {
    assert.equal((await raw('PUT', '/api/hjelp/leser', ck.admin, body)).status, 400, JSON.stringify(body).slice(0, 40));
  }
  assert.equal((await raw('PUT', '/api/hjelp/leser', ck.admin, { tekst: 'x' }, { origin: 'https://evil.example' })).status, 403);
  // HTML lagres som tekst (klienten escaper)
  const html = '<img src=x onerror=alert(1)>';
  assert.equal((await raw('PUT', '/api/hjelp/leser', ck.admin, { tekst: html })).data.hjelp.tekst, html);
});

test('hjelp: bilder lagres, ukjente fjernes, og de ryddes ikke bort når oppsettet lagres', async (ctx) => {
  const a = (await raw('POST', '/api/bilder', ck.admin, { data: PNG.toString('base64') })).data.id;
  const put = await raw('PUT', '/api/hjelp/admin', ck.admin, { tekst: 'Med bilde', bilder: [a, a, 'ukjentbilde1234567890', '../x'] });
  assert.deepEqual(put.data.hjelp.bilder, [a]);
  const kun = await raw('PUT', '/api/hjelp/leser', ck.admin, { tekst: '', bilder: [a] });
  assert.equal(kun.status, 200, 'bare bilde er lov');
  const now = Date.now();
  ctx.mock.method(Date, 'now', () => now + 2 * 3600e3);
  const cfg = (await raw('GET', '/api/state', ck.admin)).data.config;
  assert.equal((await raw('PUT', '/api/config', ck.admin, { tittel: 'T', sjekkliste: cfg.sjekkliste })).status, 200);
  ctx.mock.restoreAll();
  assert.ok(await db.get('SELECT id FROM bilder WHERE id = ?', [a]), 'bildet i hjelpen er beholdt');
  // tilbakestill: standardteksten kommer tilbake, og bildet ryddes ved neste lagring av oppsettet
  for (const r of ['admin', 'leser', 'medarbeider']) {
    const d = await raw('DELETE', `/api/hjelp/${r}`, ck.admin);
    assert.equal(d.status, 200);
    assert.equal(d.data.hjelp.standard, true);
    assert.equal(d.data.hjelp.tekst, DEFAULT_HJELP[r]);
  }
  ctx.mock.method(Date, 'now', () => now + 2 * 3600e3);
  await raw('PUT', '/api/config', ck.admin, { tittel: 'T', sjekkliste: cfg.sjekkliste });
  ctx.mock.restoreAll();
  assert.equal(await db.get('SELECT id FROM bilder WHERE id = ?', [a]), undefined);
});
