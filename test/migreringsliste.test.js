// Komplett manuell migreringsliste (reserve hvis systemet faller ut): status, sjekkpunkter, hvem og notat for alle brukere.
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

before(async () => {
  db = openDb(':memory:');
  t = await startApp(db);
  ck.admin = (await raw('POST', '/api/setup', null, { username: 'adm', name: 'Ada Koordinator', password: 'passord123' })).cookie;
  await raw('POST', '/api/users', ck.admin, { username: 'kari', name: 'Kari Test', role: 'medarbeider', password: 'passord123' });
  ck.kari = await login('kari', 'passord123');
  await raw('POST', '/api/import', ck.admin, { rows: [{ id: 'M-1', avd: 'Sykehjem' }, { id: 'M-2', avd: 'Sykehjem' }, { id: 'M-3', avd: 'Hjemmetjeneste' }, { id: '=2+2', avd: 'Hjemmetjeneste' }] });
  const b = (await raw('POST', '/api/next', ck.kari)).data.bruker; // M-1
  await raw('PATCH', `/api/brukere/${b.id}`, ck.kari, { sjekk: { k1: true, k2: true } });
  await raw('POST', `/api/brukere/${b.id}/finish`, ck.kari, { status: 'avvik', notat: 'Vedtak mangler;\n sjekk "IPLOS"' });
  const b2 = (await raw('POST', '/api/next', ck.kari)).data.bruker; // M-2, blir stående som pågår
  await raw('PATCH', `/api/brukere/${b2.id}`, ck.kari, { sjekk: { k1: true } });
});
after(() => t.close());

test('migreringsliste (JSON): alle brukere, sjekkpunkter med hvem, det som gjenstår først per avdeling', async () => {
  const r = await raw('GET', '/api/migreringsliste', ck.admin);
  assert.equal(r.status, 200);
  const l = r.data;
  assert.deepEqual(l.sjekkliste.map((i) => i.nr), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(l.rader.map((x) => [x.avdeling, x.epjId, x.status]), [
    ['Hjemmetjeneste', 'M-3', 'Gjenstår'], ['Hjemmetjeneste', '=2+2', 'Gjenstår'],
    ['Sykehjem', 'M-2', 'Pågår'], ['Sykehjem', 'M-1', 'Avvik'],
  ]);
  const m1 = l.rader.find((x) => x.epjId === 'M-1');
  assert.deepEqual(m1.sjekk.slice(0, 3), [true, true, false]);
  assert.deepEqual(m1.sjekkAv.slice(0, 3), ['Kari Test', 'Kari Test', '']);
  assert.deepEqual(m1.mangler, [3, 4, 5, 6, 7]);
  assert.match(m1.notat, /Vedtak mangler/);
  assert.equal(m1.hvem, 'Kari Test');
  const m2 = l.rader.find((x) => x.epjId === 'M-2');
  assert.equal(m2.hvem, 'Kari Test');
  assert.ok(m2.tidspunkt > 0);
  const log = await db.get("SELECT detaljer FROM logg WHERE handling = 'migreringsliste lastet ned'");
  assert.deepEqual(JSON.parse(log.detaljer), { format: 'Excel', antall: 4 });
});

test('migreringsliste (CSV): én kolonne per sjekkpunkt, notater og formler gjøres trygge, bare for koordinator', async () => {
  const r = await raw('GET', '/api/migreringsliste.csv', ck.admin);
  assert.equal(r.status, 200);
  const lines = r.data.replace(/^﻿/, '').split('\r\n');
  assert.equal(lines.length, 5);
  assert.match(lines[0], /^epj_id;avdeling;status;behandlet_eller_reservert_av;tidspunkt;1\. Bruker funnet/);
  assert.match(lines[0], /mangler_sjekkpunkt;notat_avvik;behandlingstid_min;manuelt_utfort_av;manuelt_dato$/);
  const m1 = lines.find((l) => l.startsWith('M-1;'));
  assert.match(m1, /;Avvik;Kari Test;/);
  assert.match(m1, /;✓ Kari Test;✓ Kari Test;;/);
  assert.ok(m1.includes('"Vedtak mangler; sjekk ""IPLOS"""'));
  assert.ok(lines.some((l) => l.startsWith("'=2+2;")), 'formler nøytraliseres');
  assert.equal((await raw('GET', '/api/migreringsliste.csv', ck.kari)).status, 403);
  assert.equal((await raw('GET', '/api/migreringsliste', ck.kari)).status, 403);
});
