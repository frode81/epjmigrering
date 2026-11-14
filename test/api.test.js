import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';

let server, base, db;

before(async () => {
  db = openDb(':memory:');
  const app = createApp(db);
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
  server.on('close', () => app.close());
});
after(() => { server.closeAllConnections?.(); server.close(); });

/** Liten klient som holder på cookien sin. */
function client() {
  let cookie = '';
  return async function call(method, path, body) {
    const headers = {};
    if (cookie) headers.cookie = cookie;
    if (method !== 'GET') headers['content-type'] = 'application/json';
    const r = await fetch(base + path, { method, headers, body: method !== 'GET' ? JSON.stringify(body ?? {}) : undefined });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0].endsWith('=') ? '' : sc.split(';')[0];
    const text = await r.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data };
  };
}

const admin = client(), kari = client(), ola = client(), tv = client(), anon = client();

test('første oppstart krever oppsett', async () => {
  const r = await anon('GET', '/api/me');
  assert.equal(r.data.setupNeeded, true);
  assert.equal(r.data.user, null);
  assert.equal((await anon('GET', '/api/state')).status, 401);
});

test('oppsett av koordinator og innlogging', async () => {
  assert.equal((await admin('POST', '/api/setup', { username: 'ko', name: 'Koordinator', password: 'kort' })).status, 400);
  const r = await admin('POST', '/api/setup', { username: 'koord', name: 'Kari Koordinator', password: 'hemmelig123' });
  assert.equal(r.status, 200);
  assert.equal(r.data.user.role, 'admin');
  // kan ikke gjøres to ganger
  assert.equal((await anon('POST', '/api/setup', { username: 'x2', name: 'X', password: 'hemmelig123' })).status, 403);
  assert.equal((await admin('GET', '/api/me')).data.user.username, 'koord');
});

test('CSRF: krever JSON og samme opprinnelse', async () => {
  const r1 = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'username=a&password=b' });
  assert.equal(r1.status, 415);
  const r2 = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: '{}' });
  assert.equal(r2.status, 403);
});

test('koordinator oppretter kontoer; roller håndheves', async () => {
  for (const [username, name, role] of [['kari', 'Kari Nordmann', 'medarbeider'], ['ola', 'Ola Nordmann', 'medarbeider'], ['tv', 'Storskjerm', 'leser']]) {
    const r = await admin('POST', '/api/users', { username, name, role, password: 'passord123' });
    assert.equal(r.status, 200, JSON.stringify(r.data));
  }
  assert.equal((await admin('POST', '/api/users', { username: 'KARI', name: 'Dup', role: 'leser', password: 'passord123' })).status, 409);
  assert.equal((await kari('POST', '/api/login', { username: 'kari', password: 'feil' })).status, 401);
  assert.equal((await kari('POST', '/api/login', { username: 'kari', password: 'passord123' })).status, 200);
  assert.equal((await ola('POST', '/api/login', { username: 'ola', password: 'passord123' })).status, 200);
  assert.equal((await tv('POST', '/api/login', { username: 'tv', password: 'passord123' })).status, 200);
  assert.equal((await kari('GET', '/api/users')).status, 403);
  assert.equal((await kari('POST', '/api/import', { rows: [] })).status, 403);
});

test('import hopper over duplikater og lager avdelinger', async () => {
  const rows = [{ id: 'A-1', avd: 'Sone Nord' }, { id: 'A-2', avd: 'Sone Nord' }, { id: 'B-1', avd: 'Sone Sør' }, { id: '', avd: 'x' }];
  const r = await admin('POST', '/api/import', { rows });
  assert.deepEqual(r.data, { inserted: 3, skipped: 0, empty: 1 });
  const r2 = await admin('POST', '/api/import', { rows: [{ id: 'a-1', avd: 'Sone Nord' }, { id: 'B-2', avd: 'Sone Sør' }] });
  assert.equal(r2.data.inserted, 1);
  assert.equal(r2.data.skipped, 1);
  const s = await kari('GET', '/api/state');
  assert.equal(s.data.brukere.length, 4);
  assert.equal(Object.keys(s.data.avdelinger).length, 2);
  assert.ok(s.data.config.sjekkliste.length > 0);
});

test('to medarbeidere får aldri samme bruker', async () => {
  const [a, b] = await Promise.all([kari('POST', '/api/next', { avd: '*' }), ola('POST', '/api/next', { avd: '*' })]);
  assert.ok(a.data.bruker && b.data.bruker);
  assert.notEqual(a.data.bruker.id, b.data.bruker.id);
  // samme kall igjen gir samme reservasjon (fortsett der du var)
  const again = await kari('POST', '/api/next', { avd: '*' });
  assert.equal(again.data.bruker.id, a.data.bruker.id);
  // ola kan ikke ta karis uten å overta
  assert.equal((await ola('POST', `/api/brukere/${a.data.bruker.id}/claim`, {})).status, 409);
  // og kan ikke endre den
  assert.equal((await ola('PATCH', `/api/brukere/${a.data.bruker.id}`, { notat: 'x' })).status, 409);
  // leser kan ikke reservere
  assert.equal((await tv('POST', '/api/next', { avd: '*' })).status, 403);
});

test('sjekkliste, notat og ferdig/avvik', async () => {
  const cur = (await kari('POST', '/api/next', {})).data.bruker;
  let r = await kari('PATCH', `/api/brukere/${cur.id}`, { sjekk: { k1: true, k2: true } });
  r = await kari('PATCH', `/api/brukere/${cur.id}`, { sjekk: { k2: false }, notat: 'hei' });
  assert.deepEqual(r.data.bruker.sjekk, { k1: true, k2: false });
  assert.equal(r.data.bruker.notat, 'hei');
  // avvik uten notat avvises
  assert.equal((await kari('POST', `/api/brukere/${cur.id}/finish`, { status: 'avvik', notat: ' ' })).status, 400);
  r = await kari('POST', `/api/brukere/${cur.id}/finish`, { status: 'ferdig', sjekk: { k1: true }, notat: '' });
  assert.equal(r.data.bruker.status, 'ferdig');
  assert.equal(r.data.bruker.claimBy, null);
  // kan ikke ferdigstilles to ganger
  assert.equal((await kari('POST', `/api/brukere/${cur.id}/finish`, { status: 'ferdig' })).status, 409);
  // angre = overta med force → tilbake til 'ny' og reservert av meg
  r = await kari('POST', `/api/brukere/${cur.id}/claim`, { force: true });
  assert.equal(r.data.bruker.status, 'ny');
  assert.equal(r.data.bruker.claimBy, (await kari('GET', '/api/me')).data.user.id);
  r = await kari('POST', `/api/brukere/${cur.id}/finish`, { status: 'avvik', notat: 'Mangler vedtak' });
  assert.equal(r.data.bruker.status, 'avvik');
  const logg = await admin('GET', `/api/brukere/${cur.id}/logg`);
  assert.ok(logg.data.logg.some((l) => l.handling === 'avvik'));
});

test('overta, legge tilbake og én reservasjon per person', async () => {
  const olaCur = (await ola('POST', '/api/next', {})).data.bruker;
  const r = await kari('POST', `/api/brukere/${olaCur.id}/claim`, { force: true });
  assert.equal(r.status, 200);
  const s = (await admin('GET', '/api/state')).data.brukere;
  const kariId = (await kari('GET', '/api/me')).data.user.id;
  const now = Date.now();
  assert.equal(s.filter((b) => b.claimBy === kariId && b.claimUntil > now && b.status === 'ny').length, 1);
  assert.equal((await kari('POST', `/api/brukere/${olaCur.id}/release`, {})).data.bruker.claimBy, null);
});

test('CSV-eksport', async () => {
  const r = await admin('GET', '/api/export.csv');
  assert.equal(r.status, 200);
  assert.match(r.data, /epj_id;avdeling;status/);
  assert.match(r.data, /Mangler vedtak/);
});

test('oppsett kan endres av koordinator', async () => {
  const r = await admin('PUT', '/api/config', { tittel: 'Testkommune', sjekkliste: [{ id: 'k1', tekst: 'Ett punkt' }, { id: 'k9', tekst: '  ' }] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.config, { tittel: 'Testkommune', sjekkliste: [{ id: 'k1', tekst: 'Ett punkt' }] });
  assert.equal((await kari('PUT', '/api/config', { tittel: 'x', sjekkliste: [] })).status, 403);
});

test('passordbytte og deaktivering', async () => {
  assert.equal((await ola('POST', '/api/me/password', { current: 'feil', password: 'nyttpassord1' })).status, 400);
  assert.equal((await ola('POST', '/api/me/password', { current: 'passord123', password: 'nyttpassord1' })).status, 200);
  assert.equal((await ola('GET', '/api/state')).status, 200); // denne sesjonen beholdes
  const users = (await admin('GET', '/api/users')).data.users;
  const olaU = users.find((u) => u.username === 'ola');
  assert.equal((await admin('PATCH', `/api/users/${olaU.id}`, { active: false })).status, 200);
  assert.equal((await ola('GET', '/api/state')).status, 401);
  assert.equal((await ola('POST', '/api/login', { username: 'ola', password: 'nyttpassord1' })).status, 401);
  // siste koordinator kan ikke degraderes
  const me = users.find((u) => u.username === 'koord');
  assert.equal((await admin('PATCH', `/api/users/${me.id}`, { role: 'leser' })).status, 409);
});

test('sletting krever bekreftelse', async () => {
  assert.equal((await admin('POST', '/api/wipe', {})).status, 400);
  assert.equal((await admin('POST', '/api/wipe', { confirm: 'SLETT' })).data.deleted, 4);
  assert.equal((await admin('GET', '/api/state')).data.brukere.length, 0);
});

test('utlogging', async () => {
  assert.equal((await kari('POST', '/api/logout', {})).status, 200);
  assert.equal((await kari('GET', '/api/state')).status, 401);
});
