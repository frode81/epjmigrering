// Kunngjøringer: koordinator legger inn, endrer og sletter. Alle innloggede ser de aktive på migreringssiden, live via SSE.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { startApp } from './helpers.js';

let t, db;
const ck = {};

async function raw(method, path, cookie, body, headers = {}) {
  const h = { ...headers };
  if (cookie) h.cookie = cookie;
  if (method !== 'GET' && !h['content-type']) h['content-type'] = 'application/json';
  const r = await fetch(t.base + path, { method, headers: h, body: method !== 'GET' ? (typeof body === 'string' ? body : JSON.stringify(body ?? {})) : undefined });
  const sc = r.headers.get('set-cookie');
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, cookie: sc ? sc.split(';')[0] : null };
}
const login = async (username, password) => (await raw('POST', '/api/login', null, { username, password })).cookie;
const aktive = async (who = 'kari') => (await raw('GET', '/api/state', ck[who])).data.kunngjoringer;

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

test('kunngjøringer: koordinator oppretter, endrer, slår av og sletter; alle innloggede ser de aktive', async () => {
  assert.deepEqual(await aktive(), []);
  const a = await raw('POST', '/api/kunngjoringer', ck.admin, { tekst: '  Ny EPJ er nede 12–13.\r\nVent med å kvittere.  ', niva: 'viktig' });
  assert.equal(a.status, 200, JSON.stringify(a.data));
  const k = a.data.kunngjoring;
  assert.equal(k.tekst, 'Ny EPJ er nede 12–13.\nVent med å kvittere.');
  assert.equal(k.niva, 'viktig');
  assert.equal(k.aktiv, true);
  assert.equal(k.til, null);
  assert.deepEqual((await aktive()).map((x) => x.id), [k.id]);
  assert.deepEqual((await aktive('les')).map((x) => x.id), [k.id], 'lesere ser dem også');

  const b = (await raw('POST', '/api/kunngjoringer', ck.admin, { tekst: 'Husk lunsj' })).data.kunngjoring;
  assert.equal(b.niva, 'info', 'standard nivå');
  assert.deepEqual((await aktive()).map((x) => x.id), [b.id, k.id], 'nyeste først');

  // endring gir ny versjon, så en lukket kunngjøring vises igjen
  const e = await raw('PATCH', `/api/kunngjoringer/${k.id}`, ck.admin, { tekst: 'Ny EPJ er nede 12–14.' });
  assert.equal(e.status, 200);
  assert.equal(e.data.kunngjoring.tekst, 'Ny EPJ er nede 12–14.');
  assert.equal(e.data.kunngjoring.niva, 'viktig', 'felter som ikke sendes beholdes');
  assert.ok(e.data.kunngjoring.v > k.v);

  // av/på
  await raw('PATCH', `/api/kunngjoringer/${k.id}`, ck.admin, { aktiv: false });
  assert.deepEqual((await aktive()).map((x) => x.id), [b.id]);
  const alle = (await raw('GET', '/api/kunngjoringer', ck.admin)).data.kunngjoringer;
  assert.deepEqual(alle.map((x) => [x.id, x.aktiv]), [[b.id, true], [k.id, false]], 'koordinator ser også de avslåtte');
  await raw('PATCH', `/api/kunngjoringer/${k.id}`, ck.admin, { aktiv: true });
  assert.equal((await aktive()).length, 2);

  assert.equal((await raw('DELETE', `/api/kunngjoringer/${b.id}`, ck.admin)).status, 200);
  assert.deepEqual((await aktive()).map((x) => x.id), [k.id]);
  assert.equal((await raw('DELETE', `/api/kunngjoringer/${b.id}`, ck.admin)).status, 404);
  assert.equal((await raw('PATCH', '/api/kunngjoringer/abc', ck.admin, { aktiv: false })).status, 404);

  const logg = (await db.all("SELECT handling FROM logg WHERE handling LIKE 'kunngjøring%' ORDER BY id")).map((r) => r.handling);
  assert.deepEqual(logg, ['kunngjøring lagt til', 'kunngjøring lagt til', 'kunngjøring endret', 'kunngjøring endret', 'kunngjøring endret', 'kunngjøring slettet']);
  await raw('DELETE', `/api/kunngjoringer/${k.id}`, ck.admin);
});

test('kunngjøringer: bare koordinator kan endre, og bare innloggede kan lese', async () => {
  for (const who of ['kari', 'les']) {
    assert.equal((await raw('POST', '/api/kunngjoringer', ck[who], { tekst: 'Hei' })).status, 403);
    assert.equal((await raw('GET', '/api/kunngjoringer', ck[who])).status, 403);
  }
  const k = (await raw('POST', '/api/kunngjoringer', ck.admin, { tekst: 'Hei' })).data.kunngjoring;
  assert.equal((await raw('PATCH', `/api/kunngjoringer/${k.id}`, ck.kari, { aktiv: false })).status, 403);
  assert.equal((await raw('DELETE', `/api/kunngjoringer/${k.id}`, ck.kari)).status, 403);
  assert.equal((await raw('GET', '/api/kunngjoringer', null)).status, 401);
  // CSRF: skjema fra et annet nettsted og ikke-JSON avvises
  assert.equal((await raw('POST', '/api/kunngjoringer', ck.admin, 'tekst=x', { 'content-type': 'application/x-www-form-urlencoded' })).status, 415);
  assert.equal((await raw('POST', '/api/kunngjoringer', ck.admin, { tekst: 'x' }, { origin: 'https://evil.example' })).status, 403);
  await raw('DELETE', `/api/kunngjoringer/${k.id}`, ck.admin);
});

test('kunngjøringer: ugyldig input avvises, og teksten lagres som ren tekst', async () => {
  const feil = [
    {}, { tekst: '' }, { tekst: '   ' }, { tekst: 42 }, { tekst: 'x'.repeat(501) },
    { tekst: 'x', niva: 'kritisk' }, { tekst: 'x', aktiv: 'ja' },
    { tekst: 'x', til: Date.now() - 1000 }, { tekst: 'x', til: 'i morgen' }, { tekst: 'x', til: Date.now() + 400 * 86400e3 }, { tekst: 'x', til: 1.5 },
  ];
  for (const body of feil) assert.equal((await raw('POST', '/api/kunngjoringer', ck.admin, body)).status, 400, JSON.stringify(body).slice(0, 60));
  const html = '<img src=x onerror=alert(1)>';
  const k = (await raw('POST', '/api/kunngjoringer', ck.admin, { tekst: html })).data.kunngjoring;
  assert.equal(k.tekst, html, 'serveren endrer ikke teksten; klienten escaper den ved visning');
  assert.equal((await raw('PATCH', `/api/kunngjoringer/${k.id}`, ck.admin, { tekst: '' })).status, 400);
  await raw('DELETE', `/api/kunngjoringer/${k.id}`, ck.admin);
});

test('kunngjøringer: utløpte vises ikke, og det er en grense på antallet', async (ctx) => {
  const now = Date.now();
  const k = (await raw('POST', '/api/kunngjoringer', ck.admin, { tekst: 'Gjelder en time', til: now + 3600e3 })).data.kunngjoring;
  assert.equal(k.til, now + 3600e3);
  assert.deepEqual((await aktive()).map((x) => x.id), [k.id]);
  ctx.mock.method(Date, 'now', () => now + 2 * 3600e3);
  assert.deepEqual(await aktive(), []);
  assert.equal((await raw('GET', '/api/kunngjoringer', ck.admin)).data.kunngjoringer.length, 1, 'koordinator ser fortsatt den utløpte');
  ctx.mock.restoreAll();
  // fjerne utløpet
  await raw('PATCH', `/api/kunngjoringer/${k.id}`, ck.admin, { til: null });
  assert.equal((await aktive())[0].til, null);
  await raw('DELETE', `/api/kunngjoringer/${k.id}`, ck.admin);

  for (let i = 0; i < 50; i++) assert.equal((await raw('POST', '/api/kunngjoringer', ck.admin, { tekst: `nr ${i}`, aktiv: false })).status, 200);
  assert.equal((await raw('POST', '/api/kunngjoringer', ck.admin, { tekst: 'en for mye' })).status, 400);
  await db.run('DELETE FROM kunngjoringer');
});

test('kunngjøringer: endringer sendes live til innloggede', async () => {
  const ac = new AbortController();
  const es = await fetch(t.base + '/api/events', { headers: { cookie: ck.kari }, signal: ac.signal });
  assert.equal(es.status, 200);
  const reader = es.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  /** Les til det kommer en kunngjoringer-melding. */
  async function neste() {
    for (;;) {
      const i = buf.indexOf('\n\n');
      if (i >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        const line = chunk.split('\n').find((l) => l.startsWith('data: '));
        if (!line) continue;
        const m = JSON.parse(line.slice(6));
        if (m.t === 'kunngjoringer') return m.list;
        continue;
      }
      const { value, done } = await reader.read();
      if (done) throw new Error('strømmen stengte');
      buf += dec.decode(value, { stream: true });
    }
  }
  try {
    const k = (await raw('POST', '/api/kunngjoringer', ck.admin, { tekst: 'Live!' })).data.kunngjoring;
    assert.deepEqual((await neste()).map((x) => x.tekst), ['Live!']);
    await raw('PATCH', `/api/kunngjoringer/${k.id}`, ck.admin, { aktiv: false });
    assert.deepEqual(await neste(), []);
    await raw('DELETE', `/api/kunngjoringer/${k.id}`, ck.admin);
    assert.deepEqual(await neste(), []);
  } finally { ac.abort(); }
});
