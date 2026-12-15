// Avvik i Admin: koordinatoren ser på avvik og kvitterer dem ut (med navn, tidspunkt og valgfri kommentar).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { startApp } from './helpers.js';

let t, db;
const ck = {};
const KEY = Buffer.alloc(32, 7).toString('base64');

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
const rad = async (id) => (await raw('GET', '/api/state', ck.admin)).data.brukere.find((b) => b.id === id);

before(async () => {
  db = openDb(':memory:');
  t = await startApp(db, { dataKey: KEY });
  ck.admin = (await raw('POST', '/api/setup', null, { username: 'adm', name: 'Ada Koordinator', password: 'passord123' })).cookie;
  for (const [u, role] of [['kari', 'medarbeider'], ['les', 'leser']]) {
    await raw('POST', '/api/users', ck.admin, { username: u, name: u + ' Test', role, password: 'passord123' });
    ck[u] = await login(u, 'passord123');
  }
  await raw('POST', '/api/import', ck.admin, { rows: [{ id: 'A-1', avd: 'Sykehjem' }, { id: 'A-2', avd: 'Sykehjem' }, { id: 'A-3', avd: 'Sykehjem' }, { id: 'A-4', avd: 'Sykehjem' }, { id: 'A-5', avd: 'Sykehjem' }] });
});
after(() => t.close());

/** Kari henter neste bruker og melder den med avvik. */
async function meldAvvik(notat) {
  const b = (await raw('POST', '/api/next', ck.kari)).data.bruker;
  const f = await raw('POST', `/api/brukere/${b.id}/finish`, ck.kari, { status: 'avvik', notat });
  assert.equal(f.status, 200, JSON.stringify(f.data));
  assert.equal(f.data.bruker.kvittert, null);
  return f.data.bruker;
}

test('avvik: koordinator kvitterer ut med navn, tid og kommentar; kommentaren krypteres og alt logges', async () => {
  const b = await meldAvvik('Mangler vedtak');
  const k = await raw('POST', `/api/brukere/${b.id}/kvitter`, ck.admin, { notat: '  Vedtak lagt inn\r\netter avklaring ' });
  assert.equal(k.status, 200, JSON.stringify(k.data));
  const kv = k.data.bruker.kvittert;
  assert.equal(kv.by, 1);
  assert.ok(kv.at > 0);
  assert.equal(kv.notat, 'Vedtak lagt inn\netter avklaring');
  assert.equal(k.data.bruker.status, 'avvik'); // står fortsatt som avvik i statistikken
  assert.deepEqual((await rad(b.id)).kvittert, kv);
  // Kommentaren ligger kryptert i databasen, som notatene.
  const dbRow = await db.get('SELECT kvittert_notat FROM brukere WHERE id = ?', [b.id]);
  assert.ok(dbRow.kvittert_notat && !dbRow.kvittert_notat.includes('Vedtak'));
  // Kan ikke kvitteres to ganger.
  assert.equal((await raw('POST', `/api/brukere/${b.id}/kvitter`, ck.admin, {})).status, 409);
  const logg = (await raw('GET', `/api/brukere/${b.id}/logg`, ck.admin)).data.logg;
  assert.deepEqual(logg[0].detaljer, { notat: 'Vedtak lagt inn\netter avklaring' });
  assert.equal(logg[0].handling, 'avvik kvittert');
});

test('avvik: bare koordinator kan kvittere ut og angre', async () => {
  const b = await meldAvvik('Feil avdeling');
  for (const who of ['kari', 'les']) {
    assert.equal((await raw('POST', `/api/brukere/${b.id}/kvitter`, ck[who], {})).status, 403);
    assert.equal((await raw('DELETE', `/api/brukere/${b.id}/kvitter`, ck[who], {})).status, 403);
  }
  assert.equal((await raw('POST', `/api/brukere/${b.id}/kvitter`, null, {})).status, 401);
  assert.equal((await rad(b.id)).kvittert, null);
});

test('avvik: kvittering kan angres, og uten kommentar er notatet tomt', async () => {
  const b = await meldAvvik('Dobbeltregistrert');
  const k = await raw('POST', `/api/brukere/${b.id}/kvitter`, ck.admin, {});
  assert.equal(k.data.bruker.kvittert.notat, '');
  const a = await raw('DELETE', `/api/brukere/${b.id}/kvitter`, ck.admin, {});
  assert.equal(a.status, 200, JSON.stringify(a.data));
  assert.equal(a.data.bruker.kvittert, null);
  assert.equal((await raw('DELETE', `/api/brukere/${b.id}/kvitter`, ck.admin, {})).status, 409);
  const logg = (await raw('GET', `/api/brukere/${b.id}/logg`, ck.admin)).data.logg;
  assert.equal(logg[0].handling, 'avvik åpnet igjen');
  assert.equal(logg[0].detaljer.kvittertAv, 1);
});

test('avvik: bare avvik kan kvitteres, og nytt avvik etter gjenåpning må kvitteres på nytt', async () => {
  const [first] = (await raw('GET', '/api/state', ck.admin)).data.brukere.filter((x) => x.status === 'avvik' && !x.kvittert);
  assert.ok(first);
  const k = await raw('POST', `/api/brukere/${first.id}/kvitter`, ck.admin, { notat: 'ok' });
  assert.ok(k.data.bruker.kvittert);
  // Gjenåpnes: kvitteringen fjernes
  const r = await raw('POST', `/api/brukere/${first.id}/reopen`, ck.admin, {});
  assert.equal(r.data.bruker.status, 'ny');
  assert.equal(r.data.bruker.kvittert, null);
  assert.equal((await raw('POST', `/api/brukere/${first.id}/kvitter`, ck.admin, {})).status, 409);
  const dbRow = await db.get('SELECT kvittert_by, kvittert_at, kvittert_notat FROM brukere WHERE id = ?', [first.id]);
  assert.deepEqual({ ...dbRow }, { kvittert_by: null, kvittert_at: 0, kvittert_notat: null });
  // Meldes med avvik på nytt: åpent igjen
  const c = await raw('POST', `/api/brukere/${first.id}/claim`, ck.kari, {});
  assert.equal(c.status, 200, JSON.stringify(c.data));
  const f = await raw('POST', `/api/brukere/${first.id}/finish`, ck.kari, { status: 'avvik', notat: 'Fortsatt feil' });
  assert.equal(f.data.bruker.kvittert, null);
  assert.equal((await raw('POST', '/api/brukere/999999/kvitter', ck.admin, {})).status, 404);
});

test('avvik: infoskjermen får bare vite om avviket er kvittert, ikke hvem eller kommentaren', async () => {
  const s = await raw('POST', '/api/screens', ck.admin, { name: 'Gang' });
  const tok = s.data.screen.token;
  const b = await meldAvvik('Til skjermtest');
  await raw('POST', `/api/brukere/${b.id}/kvitter`, ck.admin, { notat: 'hemmelig kommentar' });
  const d = await raw('GET', `/api/screen/${tok}`);
  const row = d.data.brukere.find((x) => x.id === b.id);
  assert.equal(row.kvittert, true);
  assert.ok(!JSON.stringify(d.data).includes('hemmelig'));
});
