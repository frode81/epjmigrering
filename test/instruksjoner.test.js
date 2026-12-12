// Instruksjoner per sjekkpunkt: tekst og bilder (opplasting, kontroll av filtype og størrelse, visning og opprydding).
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

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cf000000030101005a4b0b9e0000000049454e44ae426082', 'hex');
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);

before(async () => {
  db = openDb(':memory:');
  t = await startApp(db);
  ck.admin = (await raw('POST', '/api/setup', null, { username: 'adm', name: 'Ada Koordinator', password: 'passord123' })).cookie;
  await raw('POST', '/api/users', ck.admin, { username: 'kari', name: 'Kari Test', role: 'medarbeider', password: 'passord123' });
  ck.kari = await login('kari', 'passord123');
});
after(() => t.close());

const cfg = async () => (await raw('GET', '/api/state', ck.kari)).data.config;

test('bilder: bare PNG/JPEG/WebP under grensen, bare koordinator laster opp, alle innloggede kan se', async () => {
  const up = await raw('POST', '/api/bilder', ck.admin, { data: PNG.toString('base64') });
  assert.equal(up.status, 200, JSON.stringify(up.data));
  assert.match(up.data.id, /^[A-Za-z0-9]{16,32}$/);
  const r = await fetch(`${t.base}/api/bilder/${up.data.id}`, { headers: { cookie: ck.kari } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/png');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), PNG);
  assert.equal((await fetch(`${t.base}/api/bilder/${up.data.id}`)).status, 401);
  assert.equal((await raw('GET', '/api/bilder/finnesikke1234567890', ck.kari)).status, 404);
  assert.equal((await raw('GET', '/api/bilder/..%2F..%2Fetc', ck.kari)).status, 404);
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  for (const data of [svg.toString('base64'), Buffer.from('GIF89a......').toString('base64'), 'ikke base64!', '', 123]) {
    assert.equal((await raw('POST', '/api/bilder', ck.admin, { data })).status, 400, String(data).slice(0, 20));
  }
  const stor = Buffer.concat([JPG, Buffer.alloc(601 * 1024)]);
  assert.equal((await raw('POST', '/api/bilder', ck.admin, { data: stor.toString('base64') })).status, 400);
  assert.equal((await raw('POST', '/api/bilder', ck.kari, { data: PNG.toString('base64') })).status, 403);
  // typen bestemmes av innholdet, ikke av hva klienten sier
  const j = await raw('POST', '/api/bilder', ck.admin, { data: JPG.toString('base64'), type: 'image/png' });
  const rj = await fetch(`${t.base}/api/bilder/${j.data.id}`, { headers: { cookie: ck.kari } });
  assert.equal(rj.headers.get('content-type'), 'image/jpeg');
});

test('oppsett: instruksjon og bilder per punkt lagres; ukjente bilder fjernes, ubrukte slettes etter en time', async (ctx) => {
  const a = (await raw('POST', '/api/bilder', ck.admin, { data: PNG.toString('base64') })).data.id;
  const b = (await raw('POST', '/api/bilder', ck.admin, { data: PNG.toString('base64') })).data.id;
  const before = (await db.get('SELECT COUNT(*) n FROM bilder')).n;
  const put = await raw('PUT', '/api/config', ck.admin, { tittel: 'Test', sjekkliste: [
    { id: 'k1', tekst: 'Finn bruker', info: '  Søk på fødselsdato.\r\nSjekk adresse.  ', bilder: [a, a, 'ukjentbilde1234567890', '../x'] },
    { id: 'k2', tekst: 'Vedtak', info: 'x'.repeat(3000) },
    { id: 'k3', tekst: 'Uten info', info: 42 },
  ] });
  assert.equal(put.status, 200, JSON.stringify(put.data));
  const l = (await cfg()).sjekkliste;
  assert.deepEqual(l[0], { id: 'k1', tekst: 'Finn bruker', info: 'Søk på fødselsdato.\nSjekk adresse.', bilder: [a] });
  assert.equal(l[1].info.length, 2000);
  assert.deepEqual(l[2], { id: 'k3', tekst: 'Uten info' });
  assert.equal((await db.get('SELECT COUNT(*) n FROM bilder')).n, before, 'nye, ubrukte bilder får leve en time');
  const now = Date.now();
  ctx.mock.method(Date, 'now', () => now + 2 * 3600e3);
  await raw('PUT', '/api/config', ck.admin, { tittel: 'Test', sjekkliste: l });
  ctx.mock.restoreAll();
  const igjen = (await db.all('SELECT id FROM bilder')).map((x) => x.id);
  assert.deepEqual(igjen, [a]);
  assert.ok(!igjen.includes(b));
});
