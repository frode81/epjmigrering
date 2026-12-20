import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { makeApp, startApp, testDb } from './helpers.js';

let main, base, db;

before(async () => {
  db = await testDb();
  main = await startApp(db);
  base = main.base;
});
after(() => main.close());

/** Liten klient som holder på cookien sin. */
function client() {
  let cookie = '';
  const call = async function (method, path, body) {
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
  call.cookie = () => cookie;
  return call;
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
  assert.deepEqual(r.data, { inserted: 3, skipped: 0, empty: 1, perAvd: { 'Sone Nord': 2, 'Sone Sør': 1 }, nyeAvd: ['Sone Nord', 'Sone Sør'] });
  const r2 = await admin('POST', '/api/import', { rows: [{ id: 'a-1', avd: 'Sone Nord' }, { id: 'B-2', avd: 'Sone Sør' }] });
  assert.equal(r2.data.inserted, 1);
  assert.equal(r2.data.skipped, 1);
  assert.deepEqual(r2.data.nyeAvd, []); // avdelingen fantes fra før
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

const UTEN_K7 = { k1: true, k2: true, k3: true, k4: true, k5: true, k6: true };
const ALLE = { ...UTEN_K7, k7: true }; // alle punkter i standardlisten. k7 må kvitteres av en annen enn den som kvitterte k4.

test('delvis ferdig: går ut av køen uten krav om alle punkter, og kan åpnes igjen og fullføres', async () => {
  const cur = (await kari('POST', '/api/next', {})).data.bruker;
  let r = await kari('POST', `/api/brukere/${cur.id}/finish`, { status: 'delvis', sjekk: UTEN_K7 });
  assert.equal(r.status, 200);
  assert.equal(r.data.bruker.status, 'delvis');
  assert.equal(r.data.bruker.claimBy, null);
  assert.equal(r.data.bruker.sjekk.k1, true);
  // kan ikke delvis-ferdigstilles på nytt, og er ikke ledig i køen
  assert.equal((await kari('POST', `/api/brukere/${cur.id}/finish`, { status: 'delvis' })).status, 409);
  assert.notEqual((await kari('POST', '/api/next', {})).data.bruker?.id, cur.id);
  // «Hent neste» fra de delvise: en annen enn den som delvis fullførte (koordinatoren har ingen reservasjon) får den, åpnet på nytt
  assert.equal((await admin('POST', '/api/next', { status: 'delvis', exclude: cur.id })).data.bruker, null); // en nettopp parkert hentes ikke rett tilbake
  r = await admin('POST', '/api/next', { status: 'delvis' });
  assert.equal(r.data.bruker.id, cur.id);
  assert.equal(r.data.bruker.status, 'ny');
  assert.equal(r.data.bruker.sjekk.k4, true); // avkrysningene er beholdt
  // samme kall igjen fortsetter på reservasjonen, og ingen andre får den
  assert.equal((await admin('POST', '/api/next', { status: 'delvis' })).data.bruker.id, cur.id);
  r = await kari('POST', '/api/next', { status: 'delvis' });
  assert.notEqual(r.data.bruker?.id, cur.id);
  // siste punkt kvitteres av koordinatoren (en annen enn den som kvitterte k4), og så kan den bli ferdig
  r = await admin('POST', `/api/brukere/${cur.id}/finish`, { status: 'ferdig', sjekk: { k7: true } });
  assert.equal(r.data.bruker.status, 'ferdig');
  // ingen flere delvise
  assert.deepEqual((await admin('POST', '/api/next', { status: 'delvis' })).data, { bruker: null, busy: false });
  const logg = await admin('GET', `/api/brukere/${cur.id}/logg`);
  assert.ok(logg.data.logg.some((l) => l.handling === 'delvis'));
});

test('«Hent neste» fra Delvise henter en delvis selv om jeg har en vanlig reservasjon (den slippes)', async () => {
  const a = (await kari('POST', '/api/next', {})).data.bruker;
  assert.equal((await kari('POST', `/api/brukere/${a.id}/finish`, { status: 'delvis', sjekk: { k1: true } })).status, 200);
  const ny = (await kari('POST', '/api/next', { exclude: a.id })).data.bruker; // som i appen: neste hentes i bakgrunnen
  assert.notEqual(ny.id, a.id);
  // så velger kari køen «Delvise» og trykker «Hent neste»
  const r = (await kari('POST', '/api/next', { status: 'delvis' })).data.bruker;
  assert.equal(r.id, a.id, 'den delvise hentes, ikke den nye reservasjonen');
  assert.equal(r.status, 'ny');
  const st = (await kari('GET', '/api/state')).data.brukere;
  assert.equal(st.find((b) => b.id === ny.id).claimBy, null, 'den nye reservasjonen er sluppet');
  // samme kall igjen fortsetter på den gjenåpnede
  assert.equal((await kari('POST', '/api/next', { status: 'delvis' })).data.bruker.id, a.id);
  assert.equal((await kari('POST', `/api/brukere/${a.id}/release`, {})).status, 200);
});

test('sjekkliste, notat og ferdig/avvik', async () => {
  const cur = (await kari('POST', '/api/next', {})).data.bruker;
  let r = await kari('PATCH', `/api/brukere/${cur.id}`, { sjekk: { k1: true, k2: true } });
  r = await kari('PATCH', `/api/brukere/${cur.id}`, { sjekk: { k2: false }, notat: 'hei' });
  assert.deepEqual(r.data.bruker.sjekk, { k1: true, k2: false });
  assert.equal(r.data.bruker.notat, 'hei');
  // avvik uten notat avvises
  assert.equal((await kari('POST', `/api/brukere/${cur.id}/finish`, { status: 'avvik', notat: ' ' })).status, 400);
  // ferdig krever at alle punkter er kvittert
  assert.equal((await kari('POST', `/api/brukere/${cur.id}/finish`, { status: 'ferdig', sjekk: { k1: true }, notat: '' })).status, 400);
  // samme person kan ikke kvittere både k4 og k7
  assert.equal((await kari('POST', `/api/brukere/${cur.id}/finish`, { status: 'ferdig', sjekk: ALLE, notat: '' })).status, 400);
  r = await kari('PATCH', `/api/brukere/${cur.id}`, { sjekk: UTEN_K7 });
  assert.equal(r.status, 200);
  r = await ola('POST', `/api/brukere/${cur.id}/claim`, { force: true });
  r = await ola('POST', `/api/brukere/${cur.id}/finish`, { status: 'ferdig', sjekk: { k7: true }, notat: '' });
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

test('revisjonslogg: hvem har gjort hva med en gammel EPJ-ID (kun koordinator)', async () => {
  const cur = (await kari('POST', '/api/next', {})).data.bruker;
  const kariId = (await kari('GET', '/api/me')).data.user.id;
  await kari('PATCH', `/api/brukere/${cur.id}`, { sjekk: { k1: true } });
  await kari('PATCH', `/api/brukere/${cur.id}`, { notat: 'HEMMELIG-N' });
  await kari('PATCH', `/api/brukere/${cur.id}`, { notat: 'HEMMELIG-NOTAT' }); // slås sammen med forrige
  await kari('PATCH', `/api/brukere/${cur.id}`, { notat: 'HEMMELIG-NOTAT' }); // uendret: ingen ny linje
  const r = await admin('GET', `/api/logg?epj=${encodeURIComponent(cur.epjId)}`);
  assert.equal(r.status, 200);
  const hs = r.data.logg.map((l) => l.handling);
  assert.ok(hs.includes('reservert') && hs.includes('sjekkliste endret'));
  assert.equal(hs.filter((h) => h === 'notat endret').length, 1);
  assert.ok(r.data.logg.every((l) => l.epjId === cur.epjId));
  // radens eventuelle tidligere reservasjon kan være en annen sin, men endringene her er karis
  assert.ok(r.data.logg.filter((l) => l.handling === 'sjekkliste endret' || l.handling === 'notat endret').every((l) => l.userId === kariId));
  assert.deepEqual(r.data.logg.find((l) => l.handling === 'sjekkliste endret').detaljer, { punkt: 'k1', på: true });
  assert.ok(!JSON.stringify(r.data).includes('HEMMELIG'), 'notatets innhold skal ikke ligge i loggen');
  // filter på medarbeider og på EPJ-ID-prefiks; % og _ er ikke jokertegn
  assert.ok((await admin('GET', `/api/logg?user=${kariId}`)).data.logg.length >= r.data.logg.filter((l) => l.userId === kariId).length);
  assert.equal((await admin('GET', '/api/logg?epj=%25')).data.logg.length, 0);
  assert.equal((await admin('GET', '/api/logg?user=abc')).status, 400);
  assert.equal((await admin('GET', '/api/logg?side=x')).status, 400);
  assert.equal((await admin('GET', '/api/logg?side=0')).status, 400);
  const p1 = (await admin('GET', '/api/logg?alle=1')).data;
  assert.ok(p1.total >= 1 && p1.side === 1 && p1.sider >= 1 && p1.logg.length <= 25);
  assert.equal((await admin('GET', '/api/logg?alle=1&side=999')).data.side, p1.sider); // for høyt sidetall klemmes
  // administrative hendelser uten EPJ-ID vises bare med alle=1
  assert.ok(!(await admin('GET', '/api/logg')).data.logg.some((l) => l.handling === 'oppsett'));
  assert.ok((await admin('GET', '/api/logg?alle=1&side=999')).data.logg.some((l) => l.handling === 'oppsett')); // eldste hendelser ligger på siste side
  // ikke tilgjengelig for andre
  assert.equal((await kari('GET', '/api/logg')).status, 403);
  assert.equal((await tv('GET', '/api/logg')).status, 403);
  assert.equal((await anon('GET', '/api/logg')).status, 401);
  // CSV-eksport havner i loggen
  await admin('GET', '/api/export.csv');
  assert.ok((await admin('GET', '/api/logg?alle=1')).data.logg.some((l) => l.handling.startsWith('status eksportert')));
  // min egen historikk: bare mine handlinger
  const mine = await kari('GET', '/api/me/logg');
  assert.equal(mine.status, 200);
  assert.ok(mine.data.logg.length > 0 && mine.data.logg.some((l) => l.epjId === cur.epjId));
  assert.ok(!(await admin('GET', '/api/me/logg')).data.logg.some((l) => l.epjId === cur.epjId));
  assert.equal((await anon('GET', '/api/me/logg')).status, 401);
  assert.ok((await kari('GET', `/api/me/logg?epj=${encodeURIComponent(String(cur.epjId).slice(0, 2))}`)).data.logg.every((l) => l.epjId.startsWith(String(cur.epjId).slice(0, 2))));
  assert.equal((await kari('GET', '/api/me/logg?epj=%25')).data.total, 0);
  // historikk per rad følger EPJ-ID-en, ikke den interne rad-ID-en (som gjenbrukes etter «slett alle»)
  const h = await admin('GET', `/api/brukere/${cur.id}/logg`);
  assert.ok(h.data.logg.some((l) => l.handling === 'sjekkliste endret'));
  await kari('POST', `/api/brukere/${cur.id}/release`, {});
});

test('revisjonslogg: eldre database får EPJ-ID fylt ut i loggen (SQLite)', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { DatabaseSync } = await import('node:sqlite');
  const dir = mkdtempSync(join(tmpdir(), 'epj-'));
  try {
    const f = join(dir, 'gammel.sqlite');
    const old = new DatabaseSync(f);
    old.exec(`CREATE TABLE avdelinger (id INTEGER PRIMARY KEY, navn TEXT NOT NULL UNIQUE);
      CREATE TABLE brukere (id INTEGER PRIMARY KEY, epj_id TEXT NOT NULL UNIQUE, avd_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'ny', sjekk TEXT NOT NULL DEFAULT '{}', notat TEXT NOT NULL DEFAULT '', claim_by INTEGER, claim_until INTEGER NOT NULL DEFAULT 0, done_by INTEGER, done_at INTEGER NOT NULL DEFAULT 0, rad INTEGER NOT NULL DEFAULT 0, import_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE logg (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, user_id INTEGER, bruker_id INTEGER, handling TEXT NOT NULL, detaljer TEXT);
      INSERT INTO avdelinger(id, navn) VALUES (1, 'A'); INSERT INTO brukere(id, epj_id, avd_id) VALUES (7, '0100236', 1);
      INSERT INTO logg(at, bruker_id, handling) VALUES (1, 7, 'reservert');`);
    old.close();
    const d2 = openDb(f);
    assert.equal(d2.raw.prepare('SELECT epj_id FROM logg').get().epj_id, '0100236');
    d2.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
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

test('innlogging med engangslenke', async () => {
  const users = (await admin('GET', '/api/users')).data.users;
  const kariU = users.find((u) => u.username === 'kari');
  const olaU = users.find((u) => u.username === 'ola'); // deaktivert i forrige test
  // bare koordinator kan lage lenker
  assert.equal((await anon('POST', `/api/users/${kariU.id}/login-link`, {})).status, 401);
  assert.equal((await kari('POST', `/api/users/${kariU.id}/login-link`, {})).status, 403);
  assert.equal((await admin('POST', `/api/users/${olaU.id}/login-link`, {})).status, 409); // deaktivert
  assert.equal((await admin('POST', '/api/users/99999/login-link', {})).status, 404);

  const l1 = (await admin('POST', `/api/users/${kariU.id}/login-link`, {})).data;
  assert.ok(l1.token.length >= 20);
  assert.ok(l1.expires_at - Date.now() > 23 * 3600e3 && l1.expires_at - Date.now() <= 24 * 3600e3);
  // tokenet lagres ikke i klartekst
  assert.equal((await db.get('SELECT COUNT(*) n FROM login_tokens WHERE token = ?', [l1.token])).n, 0);

  // ny lenke erstatter den forrige
  const l2 = (await admin('POST', `/api/users/${kariU.id}/login-link`, {})).data;
  const dev = client();
  assert.equal((await dev('POST', '/api/login-link', { token: l1.token })).status, 401);

  // gyldig lenke logger inn, og virker bare én gang
  const ok = await dev('POST', '/api/login-link', { token: l2.token });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.username, 'kari');
  assert.equal((await dev('GET', '/api/state')).status, 200);
  assert.equal((await client()('POST', '/api/login-link', { token: l2.token })).status, 401);

  // ugyldig, tom og feiltyper avvises
  for (const token of ['', 'kort', 123, null, 'x'.repeat(40)]) {
    assert.equal((await client()('POST', '/api/login-link', { token })).status, 401);
  }

  // utløpt lenke
  const l3 = (await admin('POST', `/api/users/${kariU.id}/login-link`, {})).data;
  await db.run('UPDATE login_tokens SET expires_at = ?', [Date.now() - 1000]);
  assert.equal((await client()('POST', '/api/login-link', { token: l3.token })).status, 401);

  // deaktivering og passordbytte rydder ubrukte lenker
  const l4 = (await admin('POST', `/api/users/${kariU.id}/login-link`, {})).data;
  assert.equal((await admin('PATCH', `/api/users/${kariU.id}`, { password: 'nyttkari123' })).status, 200);
  assert.equal((await client()('POST', '/api/login-link', { token: l4.token })).status, 401);
  const l5 = (await admin('POST', `/api/users/${kariU.id}/login-link`, {})).data;
  assert.equal((await admin('PATCH', `/api/users/${kariU.id}`, { active: false })).status, 200);
  assert.equal((await client()('POST', '/api/login-link', { token: l5.token })).status, 401);
  assert.equal((await admin('PATCH', `/api/users/${kariU.id}`, { active: true })).status, 200);

  // CSRF-vern gjelder også her
  const r = await fetch(base + '/api/login-link', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: '{}' });
  assert.equal(r.status, 403);
  // lenke-lagring er med i loggen
  assert.ok((await db.get(`SELECT COUNT(*) n FROM logg WHERE handling = 'innloggingslenke laget'`)).n >= 4);
});

test('for mange feil forsøk med samme lenke blokkeres', async () => {
  const c = client();
  let last;
  for (let i = 0; i < 12; i++) last = await c('POST', '/api/login-link', { token: 'y'.repeat(30) });
  assert.equal(last.status, 429);
});

test('sikkerhetskopi: kun koordinator, gyldig fil uten økter', async () => {
  assert.equal((await anon('GET', '/api/backup')).status, 401);
  assert.equal((await tv('GET', '/api/backup')).status, 403);
  const l = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'koord', password: 'hemmelig123' }) });
  const cookie = l.headers.get('set-cookie').split(';')[0];
  const r = await fetch(base + '/api/backup', { headers: { cookie } });
  assert.equal(r.status, 200);
  if (db.kind === 'postgres') {
    assert.match(r.headers.get('content-disposition'), /epj-migrering-backup-\d{4}-\d{2}-\d{2}\.sql"/);
    const sql = await r.text();
    assert.match(sql, /^-- EPJ-migrering: sikkerhetskopi/);
    assert.match(sql, /INSERT INTO users\(/); assert.match(sql, /INSERT INTO brukere\(/);
    assert.doesNotMatch(sql, /INTO (sessions|login_tokens|screens|rate_limits)\b/);
    // Gjenoppretting i en tom database gir de samme dataene
    const ny = await testDb();
    try {
      await ny.pool.query(sql);
      for (const t of ['users', 'brukere', 'avdelinger', 'bilder', 'kunngjoringer']) assert.equal((await ny.get(`SELECT COUNT(*) n FROM ${t}`)).n, (await db.get(`SELECT COUNT(*) n FROM ${t}`)).n, t);
      // loggen kan ha fått én rad til (nedlastingen logges etter at kopien er laget)
      assert.ok((await ny.get('SELECT COUNT(*) n FROM logg')).n >= (await db.get('SELECT COUNT(*) n FROM logg')).n - 1);
      // id-tellerne er satt forbi gjenopprettede rader
      await ny.run("INSERT INTO avdelinger(navn) VALUES ('Etter gjenoppretting')");
    } finally { await ny.close(); }
    assert.ok((await db.get(`SELECT COUNT(*) n FROM logg WHERE handling = 'sikkerhetskopi lastet ned'`)).n >= 1);
    return;
  }
  if (db.kind === 'd1') {
    assert.match(r.headers.get('content-disposition'), /epj-migrering-backup-\d{4}-\d{2}-\d{2}\.sql"/);
    const sql = await r.text();
    assert.match(sql, /^-- EPJ-migrering: sikkerhetskopi/);
    assert.doesNotMatch(sql, /INTO (sessions|login_tokens|screens|rate_limits)\b/);
    // Gjenoppretting i en ny D1-database (som `wrangler d1 execute --file`) gir de samme dataene
    const { splitSql } = await import('./d1-helper.js');
    const ny = await testDb();
    try {
      await ny.d1.batch(splitSql(sql).map((st) => ny.d1.prepare(st)));
      for (const t of ['users', 'brukere', 'avdelinger', 'bilder', 'kunngjoringer', 'settings']) assert.equal((await ny.get(`SELECT COUNT(*) n FROM ${t}`)).n, (await db.get(`SELECT COUNT(*) n FROM ${t}`)).n, t);
      assert.ok((await ny.get('SELECT COUNT(*) n FROM logg')).n >= (await db.get('SELECT COUNT(*) n FROM logg')).n - 1);
    } finally { await ny.close(); }
    return;
  }
  assert.match(r.headers.get('content-disposition'), /epj-migrering-backup-\d{4}-\d{2}-\d{2}\.sqlite/);
  const buf = Buffer.from(await r.arrayBuffer());
  assert.equal(buf.subarray(0, 15).toString(), 'SQLite format 3');
  const { DatabaseSync } = await import('node:sqlite');
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'bk-test-')); const f = join(dir, 'b.sqlite'); writeFileSync(f, buf);
  const copy = new DatabaseSync(f);
  assert.ok(copy.prepare('SELECT COUNT(*) n FROM users').get().n >= 3);
  assert.ok(copy.prepare('SELECT COUNT(*) n FROM brukere').get().n > 0);
  assert.equal(copy.prepare('SELECT COUNT(*) n FROM sessions').get().n, 0);
  assert.equal(copy.prepare('SELECT COUNT(*) n FROM login_tokens').get().n, 0);
  copy.close(); rmSync(dir, { recursive: true, force: true });
  assert.ok((await db.get(`SELECT COUNT(*) n FROM logg WHERE handling = 'sikkerhetskopi lastet ned'`)).n >= 1);
});

test('infoskjerm: uten innlogging, anonymiserte data, egen lenke per skjerm', async () => {
  // bare koordinator administrerer skjermene
  assert.equal((await anon('GET', '/api/screens')).status, 401);
  assert.equal((await tv('POST', '/api/screens', { name: 'X' })).status, 403);
  assert.equal((await tv('GET', '/api/screens')).status, 403);
  assert.deepEqual((await admin('GET', '/api/screens')).data.screens, []);
  assert.equal((await admin('POST', '/api/screens', { name: '  ' })).status, 400);
  // før noen lenke finnes, gir ingenting tilgang
  assert.equal((await anon('GET', '/api/screen/' + 'a'.repeat(43))).status, 404);

  const a = (await admin('POST', '/api/screens', { name: 'Resepsjon' })).data.screen;
  const b = (await admin('POST', '/api/screens', { name: 'Kantina' })).data.screen;
  assert.ok(a.token.length >= 40 && b.token.length >= 40 && a.token !== b.token);
  assert.equal(a.online, false);
  assert.equal((await admin('PATCH', `/api/screens/${b.id}`, { name: 'Kantine' })).data.screen.name, 'Kantine');

  // åpen uten innlogging, men uten sensitive felt
  const bruker = (await admin('GET', '/api/state')).data.brukere[0];
  assert.equal((await admin('PATCH', `/api/brukere/${bruker.id}`, { notat: 'HEMMELIG-NOTAT-123' })).status, 200);
  const r = await fetch(base + '/api/screen/' + a.token);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const raw = await r.text();
  const d = JSON.parse(raw);
  assert.ok(d.brukere.length > 0);
  for (const x of d.brukere) assert.deepEqual(Object.keys(x).sort(), ['avd', 'claimBy', 'claimUntil', 'doneAt', 'doneBy', 'id', 'kvittert', 'status', 'tid', 'v']);
  assert.ok(!raw.includes('HEMMELIG-NOTAT-123') && !raw.includes(bruker.epjId));
  assert.ok(!raw.includes('hemmelig123') && !('me' in d));
  assert.ok(d.users.some((u) => u.name === 'KN'), JSON.stringify(d.users)); // «Kari Nordmann» → «KN»
  assert.ok(!d.users.some((u) => u.name.includes('Nordmann')));

  // live-strøm: gir bare anonymiserte hendelser
  const ac = new AbortController();
  const sr = await fetch(base + '/api/screen/' + a.token + '/events', { signal: ac.signal });
  assert.equal(sr.status, 200);
  const reader = sr.body.getReader(); const dec = new TextDecoder();
  let seen = '';
  const pump = (async () => { try { for (;;) { const { value, done } = await reader.read(); if (done) break; seen += dec.decode(value); } } catch { /* abort */ } })();
  const waitFor = async (fn) => { for (let i = 0; i < 60; i++) { if (await fn()) return true; await new Promise((r2) => setTimeout(r2, 50)); } return false; };
  const get = async (id) => (await admin('GET', '/api/screens')).data.screens.find((x) => x.id === id);
  assert.ok(await waitFor(async () => (await get(a.id)).online));
  assert.equal((await get(b.id)).online, false); // hver skjerm for seg
  { const sa = await get(a.id); assert.equal(sa.conns.length, 1); assert.ok(sa.conns[0].ip && sa.conns[0].device && sa.conns[0].since); }
  assert.equal((await admin('PATCH', `/api/brukere/${bruker.id}`, { notat: 'ANNET-HEMMELIG-456' })).status, 200);
  assert.ok(await waitFor(async () => seen.includes('"t":"rows"')), seen);
  assert.ok(seen.includes('"t":"hello"'));
  assert.ok(!seen.includes('ANNET-HEMMELIG-456') && !seen.includes(bruker.epjId) && !seen.includes('notat'));

  // last inn på nytt: kun for koordinator, treffer riktig skjerm
  assert.equal((await tv('POST', `/api/screens/${a.id}/refresh`, {})).status, 403);
  assert.equal((await admin('POST', `/api/screens/${b.id}/refresh`, {})).data.sent, 0);
  assert.equal((await admin('POST', `/api/screens/${a.id}/refresh`, {})).data.sent, 1);
  assert.ok(await waitFor(async () => seen.includes('"t":"refresh"')), seen);

  // ny lenke for én skjerm: gammel dør og strømmen avsluttes, den andre skjermen er urørt
  const a2 = (await admin('POST', `/api/screens/${a.id}/rotate`, {})).data.screen;
  assert.notEqual(a.token, a2.token);
  await Promise.race([pump, new Promise((r2) => setTimeout(r2, 1000))]);
  assert.equal((await fetch(base + '/api/screen/' + a.token)).status, 404);
  assert.equal((await fetch(base + '/api/screen/' + a2.token)).status, 200);
  assert.equal((await fetch(base + '/api/screen/' + b.token)).status, 200);
  ac.abort();

  // slett én skjerm: kun den slutter å virke
  assert.equal((await admin('DELETE', `/api/screens/${b.id}`)).status, 200);
  assert.equal((await fetch(base + '/api/screen/' + b.token)).status, 404);
  assert.equal((await fetch(base + '/api/screen/' + a2.token)).status, 200);
  assert.equal((await admin('DELETE', `/api/screens/${b.id}`)).status, 404);

  // IP-begrensning: ugyldig input avvises, feil IP får samme 404 som feil lenke, riktig IP slipper inn
  assert.equal((await admin('PATCH', `/api/screens/${a.id}`, { allow: 'ikke-en-ip' })).status, 400);
  assert.equal((await admin('PATCH', `/api/screens/${a.id}`, { allow: '10.0.0.0/33' })).status, 400);
  assert.equal((await tv('PATCH', `/api/screens/${a.id}`, { allow: '10.0.0.1' })).status, 403);
  assert.deepEqual((await admin('PATCH', `/api/screens/${a.id}`, { allow: '10.9.9.9, 192.168.2.0/24' })).data.screen.allow, ['10.9.9.9', '192.168.2.0/24']);
  assert.equal((await fetch(base + '/api/screen/' + a2.token)).status, 404);
  assert.deepEqual((await admin('PATCH', `/api/screens/${a.id}`, { allow: '127.0.0.1, ::1' })).data.screen.allow, ['127.0.0.1', '::1']);
  assert.equal((await fetch(base + '/api/screen/' + a2.token)).status, 200);
  assert.deepEqual((await admin('PATCH', `/api/screens/${a.id}`, { allow: '' })).data.screen.allow, []);
  assert.equal((await fetch(base + '/api/screen/' + a2.token)).status, 200);

  // lenkene følger ikke med i sikkerhetskopien
  const l = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'koord', password: 'hemmelig123' }) });
  const bk = await fetch(base + '/api/backup', { headers: { cookie: l.headers.get('set-cookie').split(';')[0] } });
  assert.ok(!Buffer.from(await bk.arrayBuffer()).includes(Buffer.from(a2.token)));
  assert.equal((await admin('DELETE', `/api/screens/${a.id}`)).status, 200);
  assert.deepEqual((await admin('GET', '/api/screens')).data.screens, []);
});

test('skjermlenke: samme feil lenke blokkeres etter for mange forsøk', async () => {
  let last;
  for (let i = 0; i < 12; i++) last = await fetch(base + '/api/screen/' + 'z'.repeat(30));
  assert.equal(last.status, 429);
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

test('admin ser hvem som er online', async () => {
  const find = async (username) => (await admin('GET', '/api/users')).data.users.find((u) => u.username === username);
  const wait = async (want) => { for (let i = 0; i < 40; i++) { if ((await find('tv')).online === want) return; await new Promise((r) => setTimeout(r, 50)); } };
  assert.equal((await find('tv')).online, false);
  const ac = new AbortController();
  const es = await fetch(base + '/api/events', { headers: { cookie: tv.cookie() }, signal: ac.signal });
  assert.equal(es.status, 200);
  await wait(true);
  assert.equal((await find('tv')).online, true);
  { const cn = (await find('tv')).conns; assert.equal(cn.length, 1); assert.ok(cn[0].ip && cn[0].device && cn[0].since); }
  assert.equal((await find('kari')).online, false);
  ac.abort();
  await wait(false);
  assert.equal((await find('tv')).online, false);
});

test('sikkerhetshoder settes på alle svar', async () => {
  for (const path of ['/', '/api/state']) {
    const r = await fetch(base + path);
    assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
    assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('strict-transport-security'), null); // kun bak HTTPS
  }
});

test('QR-innlogging: kamera er tillatt kun for egen side, og QR-leseren serveres lokalt', async () => {
  const r = await fetch(base + '/');
  const pp = r.headers.get('permissions-policy');
  assert.match(pp, /camera=\(self\)/);
  assert.match(pp, /microphone=\(\)/);
  assert.match(pp, /geolocation=\(\)/);
  const js = await fetch(base + '/vendor/jsQR.js');
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /javascript/);
  assert.match(await js.text(), /jsQR/);
});

test('ALLOW_IPS: hele appen er stengt for andre IP-er', async () => {
  const run = async (allowIps) => {
    const t = await startApp(await testDb(), { allowIps });
    try {
      const b = t.base;
      return [(await fetch(b + '/')).status, (await fetch(b + '/api/state')).status, (await fetch(b + '/app.js')).status];
    } finally { t.close(); }
  };
  assert.deepEqual(await run('10.1.2.3, 192.168.0.0/16'), [404, 404, 404]);
  const ok = await run('127.0.0.1, ::1');
  assert.equal(ok[0], 200); assert.equal(ok[2], 200); assert.equal(ok[1], 401);
  assert.deepEqual((await run('')).slice(0, 1), [200]);
  await assert.rejects(async () => makeApp(await testDb(), { allowIps: 'tull' }), /gyldig IP/);
});

test('helsesjekk, ingen mellomlagring av API, tåler ugyldig cookie', async () => {
  const h = await fetch(base + '/healthz');
  assert.equal(h.status, 200); assert.equal(await h.text(), 'ok');
  const r = await fetch(base + '/api/me', { headers: { cookie: 'epjmig_sid=%E0%A4%A' } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal((await fetch(base + '/api/state')).headers.get('cache-control'), 'no-store');
  // helsesjekken virker selv om ALLOW_IPS er satt (kommer fra serveren selv)
  const t = await startApp(await testDb(), { allowIps: '10.1.2.3' });
  try { assert.equal((await fetch(`${t.base}/healthz`)).status, 200); }
  finally { t.close(); }
});

test('DATA_KEY: notater krypteres i databasen, og feil nøkkel stopper oppstart', async () => {
  const key = Buffer.alloc(32, 7).toString('base64');
  const db2 = await testDb();
  const run = async (opts, fn) => {
    const t = await startApp(db2, opts);
    try { return await fn(t.base); } finally { t.close(); }
  };
  const mk = (b) => { let ck = ''; return async (m, p, body) => {
    const r = await fetch(b + p, { method: m, headers: { 'content-type': 'application/json', ...(ck ? { cookie: ck } : {}) }, body: m === 'GET' ? undefined : JSON.stringify(body ?? {}) });
    const sc = r.headers.get('set-cookie'); if (sc) ck = sc.split(';')[0];
    return { status: r.status, data: await r.json().catch(() => null) };
  }; };

  // 1) uten nøkkel: klartekst. Så slås kryptering på, og eksisterende notat blir kryptert
  let id;
  await run({ dataKey: '' }, async (b) => {
    const c = mk(b);
    await c('POST', '/api/setup', { username: 'adm', name: 'Adm', password: 'passord123' });
    await c('POST', '/api/import', { rows: [{ id: 'X-1', avd: 'A' }, { id: 'X-2', avd: 'A' }] });
    id = (await c('GET', '/api/state')).data.brukere[0].id;
    await c('POST', `/api/brukere/${id}/claim`, {});
    assert.equal((await c('PATCH', `/api/brukere/${id}`, { notat: 'GAMMEL-KLARTEKST' })).status, 200);
  });
  assert.equal((await db2.get('SELECT notat FROM brukere WHERE id = ?', [id])).notat, 'GAMMEL-KLARTEKST');

  await run({ dataKey: key }, async (b) => {
    const c = mk(b);
    assert.equal((await c('POST', '/api/login', { username: 'adm', password: 'passord123' })).status, 200);
    assert.equal((await c('GET', '/api/state')).data.brukere.find((x) => x.id === id).notat, 'GAMMEL-KLARTEKST');
    const id2 = (await c('GET', '/api/state')).data.brukere.find((x) => x.id !== id).id;
    await c('POST', `/api/brukere/${id2}/claim`, {});
    assert.equal((await c('POST', `/api/brukere/${id2}/finish`, { status: 'avvik', notat: 'NYTT-HEMMELIG æøå' })).status, 200);
    assert.equal((await c('GET', `/api/brukere/${id2}/logg`)).data.logg[0].detaljer.notat, 'NYTT-HEMMELIG æøå');
    assert.match((await (await fetch(b + '/api/export.csv', { headers: {} })).text()), /./); // krever innlogging, bare at den svarer
  });
  const raw = (await db2.all('SELECT notat FROM brukere')).map((r) => r.notat).join(',') + (await db2.all('SELECT detaljer FROM logg')).map((r) => r.detaljer).join(',');
  assert.ok(raw.includes('enc:v1:'));
  assert.ok(!raw.includes('GAMMEL-KLARTEKST') && !raw.includes('NYTT-HEMMELIG'), 'klartekst i databasen');

  // 2) feil eller manglende nøkkel nekter oppstart
  await assert.rejects(() => makeApp(db2, { dataKey: Buffer.alloc(32, 9).toString('base64') }), /passer ikke/);
  await assert.rejects(() => makeApp(db2, { dataKey: '' }), /ikke satt/);
  await assert.rejects(async () => makeApp(await testDb(), { dataKey: 'for-kort' }), /32 byte/);
});

test('herding: __Host--cookie med HTTPS, CSP uten inline <style>, cross-site-nedlasting avvises, skjermlenker krypteres', async () => {
  const key = Buffer.alloc(32, 5).toString('base64');
  const db2 = await testDb();
  const t = await startApp(db2, { dataKey: key, secureCookie: true });
  try {
    const login = await fetch(t.base + '/api/setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'adm', name: 'Adm', password: 'passord123' }) });
    const sc = login.headers.get('set-cookie');
    assert.match(sc, /^__Host-epjmig_sid=/);
    assert.match(sc, /; Secure/); assert.match(sc, /Path=\//); assert.doesNotMatch(sc, /Domain=/);
    const ck = sc.split(';')[0];
    const get = (p, h = {}) => fetch(t.base + p, { headers: { cookie: ck, ...h } });
    const me = await (await get('/api/me')).json();
    assert.equal(me.user.username, 'adm', 'cookien med prefiks gir innlogging');

    const csp = (await get('/api/me')).headers.get('content-security-policy');
    assert.match(csp, /style-src 'self';/); assert.match(csp, /style-src-attr 'unsafe-inline'/);

    for (const p of ['/api/backup', '/api/export.csv']) {
      assert.equal((await get(p, { 'sec-fetch-site': 'cross-site' })).status, 403, p);
      assert.equal((await get(p, { 'sec-fetch-site': 'same-origin' })).status, 200, p);
      assert.equal((await get(p)).status, 200, p);
    }

    // skjermlenke: krypteres i databasen, men virker som før og vises til koordinator
    const post = (p, body) => fetch(t.base + p, { method: 'POST', headers: { 'content-type': 'application/json', cookie: ck }, body: JSON.stringify(body ?? {}) });
    const scr = (await (await post('/api/screens', { name: 'Resepsjon' })).json()).screen;
    assert.ok(scr.token.length >= 20);
    assert.ok((await db2.get('SELECT token FROM screens')).token.startsWith('enc:v1:'));
    assert.equal((await fetch(t.base + '/api/screen/' + scr.token)).status, 200);
    const rot = (await (await post(`/api/screens/${scr.id}/rotate`)).json()).screen;
    assert.notEqual(rot.token, scr.token);
    assert.equal((await fetch(t.base + '/api/screen/' + scr.token)).status, 404);
    assert.equal((await fetch(t.base + '/api/screen/' + rot.token)).status, 200);

    // ødelagt loggrad gir ikke 500
    await post('/api/import', { rows: [{ id: 'L-1', avd: 'A' }] });
    const id = (await (await get('/api/state')).json()).brukere[0].id;
    await post(`/api/brukere/${id}/claim`);
    await db2.run("UPDATE logg SET detaljer = 'enc:v1:ødelagt' WHERE detaljer IS NOT NULL");
    assert.equal((await get(`/api/brukere/${id}/logg`)).status, 200);
  } finally { t.close(); }
});
