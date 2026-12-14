// «Ikke aktuelt» på et sjekkpunkt: teller som kvittert for «Ferdig», kan angres, logges, og vises i rapport og migreringsliste.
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
const UTEN_K4_K7 = { k1: true, k2: true, k3: true, k5: true, k6: true };

before(async () => {
  db = openDb(':memory:');
  t = await startApp(db);
  ck.admin = (await raw('POST', '/api/setup', null, { username: 'adm', name: 'Ada Koordinator', password: 'passord123' })).cookie;
  for (const u of ['kari', 'ola']) {
    await raw('POST', '/api/users', ck.admin, { username: u, name: u + ' Test', role: 'medarbeider', password: 'passord123' });
    ck[u] = await login(u, 'passord123');
  }
  await raw('POST', '/api/import', ck.admin, { rows: [{ id: 'N-1', avd: 'Sykehjem' }, { id: 'N-2', avd: 'Sykehjem' }, { id: 'N-3', avd: 'Sykehjem' }] });
});
after(() => t.close());

test('ikke aktuelt teller som kvittert, og to-person-regelen gjelder ikke når legemiddellisten ikke er aktuell', async () => {
  const b = (await raw('POST', '/api/next', ck.kari)).data.bruker;
  // Uten k4/k7 kan den ikke bli ferdig
  await raw('PATCH', `/api/brukere/${b.id}`, ck.kari, { sjekk: UTEN_K4_K7 });
  assert.equal((await raw('POST', `/api/brukere/${b.id}/finish`, ck.kari, { status: 'ferdig' })).status, 400);
  // Brukeren har ingen legemidler: begge punktene er ikke aktuelle, markert av samme person
  const p = await raw('PATCH', `/api/brukere/${b.id}`, ck.kari, { sjekk: { k4: 'na', k7: 'na' } });
  assert.equal(p.status, 200, JSON.stringify(p.data));
  assert.equal(p.data.bruker.sjekk.k4, 'na');
  assert.equal(p.data.bruker.sjekk.k7, 'na');
  const kari = (await db.get("SELECT id FROM users WHERE username = 'kari'")).id;
  assert.equal(p.data.bruker.sjekkAv.k4, kari); // hvem som markerte det, lagres som ved avkrysning
  const f = await raw('POST', `/api/brukere/${b.id}/finish`, ck.kari, { status: 'ferdig' });
  assert.equal(f.status, 200, JSON.stringify(f.data));
  assert.equal(f.data.bruker.status, 'ferdig');
  const log = (await raw('GET', `/api/brukere/${b.id}/logg`, ck.admin)).data.logg;
  assert.ok(log.some((l) => l.handling === 'sjekkliste endret' && l.detaljer.punkt === 'k4' && l.detaljer.på === 'na'));
});

test('k4 ikke aktuelt: k7 kan kvitteres av samme person; k4 kvittert: k7 krever fortsatt en annen', async () => {
  const b = (await raw('POST', '/api/next', ck.kari)).data.bruker;
  assert.equal((await raw('PATCH', `/api/brukere/${b.id}`, ck.kari, { sjekk: { k4: 'na', k7: true } })).status, 200);
  // angre: k4 kvitteres i stedet. k7 er da kvittert av samme person, men regelen sjekkes bare når k7 selv endres
  const r = await raw('PATCH', `/api/brukere/${b.id}`, ck.kari, { sjekk: { k4: true, k7: false } });
  assert.equal(r.status, 200);
  assert.equal(r.data.bruker.sjekk.k4, true);
  assert.equal((await raw('PATCH', `/api/brukere/${b.id}`, ck.kari, { sjekk: { k7: true } })).status, 400);
  // k7 kan likevel markeres ikke aktuelt av samme person
  assert.equal((await raw('PATCH', `/api/brukere/${b.id}`, ck.kari, { sjekk: { k7: 'na' } })).status, 200);
});

test('ikke aktuelt kan angres, og ukjente verdier blir vanlige avkrysninger', async () => {
  const b = (await raw('POST', '/api/next', ck.ola)).data.bruker;
  let r = await raw('PATCH', `/api/brukere/${b.id}`, ck.ola, { sjekk: { k5: 'na', k6: 'tull' } });
  assert.equal(r.data.bruker.sjekk.k5, 'na');
  assert.equal(r.data.bruker.sjekk.k6, true);
  r = await raw('PATCH', `/api/brukere/${b.id}`, ck.ola, { sjekk: { k5: false } });
  assert.equal(r.data.bruker.sjekk.k5, false);
  assert.equal(r.data.bruker.sjekkAv.k5, undefined);
  await raw('PATCH', `/api/brukere/${b.id}`, ck.ola, { sjekk: { k5: 'na' } });
});

test('rapport og migreringsliste viser ikke aktuelt', async () => {
  const rap = (await raw('GET', '/api/rapport', ck.admin)).data;
  const sp = Object.fromEntries(rap.sjekkpunkter.map((x) => [x.tekst, x]));
  assert.equal(sp['Legemiddelliste samstemt'].ikkeAktuelt, 1);
  assert.equal(sp['Legemiddelliste kontrollert'].ikkeAktuelt, 2);
  assert.equal(sp['Pårørende / kontaktpersoner kontrollert'].ikkeAktuelt, 1);
  assert.equal(rap.sjekkpunkter[0].nr, 1);
  const l = (await raw('GET', '/api/migreringsliste', ck.admin)).data;
  const n1 = l.rader.find((x) => x.epjId === 'N-1');
  const i4 = l.sjekkliste.findIndex((i) => i.tekst === 'Legemiddelliste samstemt');
  assert.equal(n1.sjekk[i4], 'na');
  assert.equal(n1.mangler.length, 0); // ikke aktuelt mangler ikke
  const csv = (await raw('GET', '/api/migreringsliste.csv', ck.admin)).data;
  assert.match(csv, /Ikke aktuelt kari Test/);
  const exp = (await raw('GET', '/api/export.csv', ck.admin)).data;
  assert.match(exp, /7\/7 \(2 ikke aktuelt\)/);
});
