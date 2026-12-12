// Tidsbruk, frigjøring av reservasjoner, «ikke avvik», rapport og masseimport av kontoer med startpassord.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { startPassword, usernameFrom } from '../server/auth.js';
import { startApp } from './helpers.js';

let t, db;
const ck = {};
const MIN = 60e3;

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
const ALL = { k1: true, k2: true, k3: true, k4: true, k5: true, k6: true };

before(async () => {
  db = openDb(':memory:');
  t = await startApp(db);
  ck.admin = (await raw('POST', '/api/setup', null, { username: 'adm', name: 'Ada Koordinator', password: 'passord123' })).cookie;
  for (const [u, role] of [['kari', 'medarbeider'], ['ola', 'medarbeider'], ['les', 'leser']]) {
    await raw('POST', '/api/users', ck.admin, { username: u, name: u[0].toUpperCase() + u.slice(1) + ' Test', role, password: 'passord123' });
    ck[u] = await login(u, 'passord123');
  }
  await raw('POST', '/api/import', ck.admin, { rows: [
    { id: 'T-1', avd: 'Hjemmetjeneste' }, { id: 'T-2', avd: 'Hjemmetjeneste' }, { id: 'T-3', avd: 'Sykehjem' }, { id: 'T-4', avd: 'Sykehjem' }, { id: 'T-5', avd: 'Sykehjem' },
  ] });
});
after(() => t.close());

/** Kari: hent neste, vent `ms`, lukk med status. Ola kvitterer k7 (to-personskontroll). Returnerer raden. */
async function behandle(ctx, ms, status, notat) {
  let clock = Date.now();
  ctx.mock.method(Date, 'now', () => clock);
  const b = (await raw('POST', '/api/next', ck.kari)).data.bruker;
  assert.ok(b.claimAt, 'claimAt settes ved reservasjon');
  await raw('PATCH', `/api/brukere/${b.id}`, ck.kari, { sjekk: ALL });
  clock += ms;
  const f = await raw('POST', `/api/brukere/${b.id}/finish`, ck.kari, { status, notat, sjekk: status === 'ferdig' ? {} : undefined });
  ctx.mock.restoreAll();
  return { b, f };
}

test('tidsbruk: tid fra reservasjon til ferdig lagres, og reservasjonsstart endres ikke av lagringer', async (ctx) => {
  let clock = Date.now();
  ctx.mock.method(Date, 'now', () => clock);
  const b = (await raw('POST', '/api/next', ck.kari)).data.bruker;
  const start = b.claimAt;
  assert.equal(start, clock);
  clock += 5 * MIN;
  const p = await raw('PATCH', `/api/brukere/${b.id}`, ck.kari, { sjekk: ALL, notat: '' });
  assert.equal(p.data.bruker.claimAt, start); // lagring fornyer reservasjonen, men ikke starten
  clock += 7 * MIN;
  const f = await raw('POST', `/api/brukere/${b.id}/finish`, ck.kari, { status: 'delvis', notat: 'mangler vedtak' });
  assert.equal(f.data.bruker.tid, 12 * MIN);
  assert.equal(f.data.bruker.claimAt, null);
  // Senere: hentes igjen som delvis og fullføres. Øktene legges sammen.
  clock += 60 * MIN;
  const again = (await raw('POST', `/api/brukere/${b.id}/claim`, ck.ola, { force: true })).data.bruker;
  assert.equal(again.claimAt, clock);
  await raw('PATCH', `/api/brukere/${b.id}`, ck.ola, { sjekk: { k7: true } });
  clock += 3 * MIN;
  const done = await raw('POST', `/api/brukere/${b.id}/finish`, ck.ola, { status: 'ferdig' });
  assert.equal(done.status, 200);
  assert.equal(done.data.bruker.tid, 15 * MIN);
});

test('koordinator kan legge en annens reservasjon tilbake i køen; medarbeider kan ikke', async () => {
  const b = (await raw('POST', '/api/next', ck.kari)).data.bruker;
  assert.equal((await raw('POST', `/api/brukere/${b.id}/release`, ck.ola)).status, 409);
  const r = await raw('POST', `/api/brukere/${b.id}/release`, ck.admin);
  assert.equal(r.status, 200);
  assert.equal(r.data.bruker.claimBy, null);
  const log = (await raw('GET', `/api/brukere/${b.id}/logg`, ck.admin)).data.logg;
  const fri = log.find((l) => l.handling === 'frigjort');
  assert.ok(fri);
  assert.equal(fri.detaljer.fra, (await db.get("SELECT id FROM users WHERE username = 'kari'")).id);
});

test('«Ferdig, ikke avvik» logges når brukeren har notat', async () => {
  const b = (await raw('POST', '/api/next', ck.kari)).data.bruker;
  await raw('PATCH', `/api/brukere/${b.id}`, ck.kari, { sjekk: ALL });
  await raw('POST', `/api/brukere/${b.id}/release`, ck.kari);
  await raw('POST', `/api/brukere/${b.id}/claim`, ck.ola);
  await raw('PATCH', `/api/brukere/${b.id}`, ck.ola, { sjekk: { k7: true } }); // to-personskontroll: en annen enn Kari
  const r = await raw('POST', `/api/brukere/${b.id}/finish`, ck.ola, { status: 'ferdig', notat: 'Pårørende ikke registrert ennå', ikkeAvvik: true });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const log = (await raw('GET', `/api/brukere/${b.id}/logg`, ck.admin)).data.logg;
  assert.deepEqual(log.find((l) => l.handling === 'ferdig').detaljer, { ikkeAvvik: true });
});

test('rapport: status, tidsbruk og deltakere per avdeling og totalt, bare for koordinator', async (ctx) => {
  await behandle(ctx, 20 * MIN, 'avvik', 'Feil i vedtak');
  const r = await raw('GET', '/api/rapport', ck.admin);
  assert.equal(r.status, 200);
  const T = r.data.total;
  assert.equal(T.brukere, 5);
  assert.equal(T.ferdig + T.avvik + T.delvis + T.pagar + T.gjenstar, 5);
  assert.ok(T.avvik >= 1 && T.ferdig >= 1);
  assert.ok(T.deltakere >= 2); // Kari og Ola (og koordinatoren som frigjorde)
  assert.ok(T.tid.malt >= 2 && T.tid.snitt > 0 && T.tid.median > 0);
  assert.equal(r.data.avdelinger.length, 2);
  assert.equal(r.data.avdelinger.reduce((a, x) => a + x.brukere, 0), 5);
  const kari = r.data.medarbeidere.find((m) => m.navn === 'Kari Test');
  assert.ok(kari && kari.behandlet >= 1);
  const D = r.data.dager;
  assert.ok(D.length >= 1 && D.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.dag)));
  assert.equal(D.reduce((a, d) => a + d.ferdig, 0), T.ferdig);
  assert.equal(D.reduce((a, d) => a + d.avvik, 0), T.avvik);
  for (const who of ['kari', 'les']) assert.equal((await raw('GET', '/api/rapport', ck[who])).status, 403);
  const csv = await raw('GET', '/api/rapport.csv', ck.admin);
  assert.equal(csv.status, 200);
  assert.match(csv.data, /avdeling;brukere;ferdig/);
  assert.match(csv.data, /TOTALT;5;/);
  assert.match(csv.data, /medarbeider;behandlet/);
});

test('startpassord og brukernavn lages riktig', () => {
  for (let i = 0; i < 50; i++) assert.match(startPassword(), /^[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}$/);
  assert.equal(usernameFrom('Kari Ånes Nordmann'), 'kari.nordmann');
  assert.equal(usernameFrom('  Øystein  Bråthen '), 'oystein.braathen');
  assert.equal(usernameFrom('José Ærø-Müller'), 'jose.muller');
  assert.equal(usernameFrom('Prince'), 'prince');
});

test('masseimport av kontoer: brukernavn lages og gjøres unike, feil rapporteres per linje', async () => {
  const r = await raw('POST', '/api/users/bulk', ck.admin, { users: [
    { name: 'Lise Berg' }, { name: 'Lise Berg' }, { name: 'Per Ny', username: 'per.n', role: 'leser' },
    { name: 'Kari Dobbel', username: 'kari' }, { name: 'Ukjent Rolle', role: 'sjef' }, { name: '' },
  ] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.created.map((u) => u.username), ['lise.berg', 'lise.berg2', 'per.n']);
  assert.deepEqual(r.data.created.map((u) => u.role), ['medarbeider', 'medarbeider', 'leser']);
  assert.equal(r.data.errors.length, 3);
  const row = await db.get("SELECT pw, must_change FROM users WHERE username = 'lise.berg'");
  assert.equal(row.must_change, 1);
  assert.ok(!row.pw.includes(r.data.created[0].password)); // bare hashen lagres
  assert.equal((await raw('POST', '/api/users/bulk', ck.kari, { users: [{ name: 'X Y' }] })).status, 403);
  assert.equal((await raw('POST', '/api/users/bulk', ck.admin, { users: Array(51).fill({ name: 'A B' }) })).status, 400);
});

test('startpassord må byttes ved første innlogging; nye startpassord gjør gamle ugyldige', async () => {
  const { created } = (await raw('POST', '/api/users/bulk', ck.admin, { users: [{ name: 'Nina Start' }] })).data;
  const [u] = created;
  const c = await login(u.username, u.password);
  assert.ok(c);
  const me = (await raw('GET', '/api/me', c)).data.user;
  assert.equal(me.mustChange, true);
  const blocked = await raw('GET', '/api/state', c);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.code, 'must_change');
  assert.equal((await raw('POST', '/api/next', c)).status, 403);
  assert.equal((await raw('POST', '/api/me/password', c, { current: u.password, password: u.password })).status, 400); // samme passord
  assert.equal((await raw('POST', '/api/me/password', c, { current: u.password, password: 'mitt-eget-pw' })).status, 200);
  assert.equal((await raw('GET', '/api/state', c)).status, 200);
  assert.equal((await raw('GET', '/api/me', c)).data.user.mustChange, false);

  // Koordinatoren lager nytt startpassord: gammel økt og gammelt passord slutter å virke
  const id = me.id;
  const r = await raw('POST', '/api/users/startpassord', ck.admin, { ids: [id, (await raw('GET', '/api/me', ck.admin)).data.user.id] });
  assert.equal(r.status, 200);
  assert.equal(r.data.created.length, 1); // egen konto hoppes over
  assert.equal((await raw('GET', '/api/state', c)).status, 401);
  assert.equal(await login(u.username, 'mitt-eget-pw'), null);
  const c2 = await login(u.username, r.data.created[0].password);
  assert.equal((await raw('GET', '/api/me', c2)).data.user.mustChange, true);
  assert.equal((await raw('POST', '/api/users/startpassord', ck.kari, { ids: [id] })).status, 403);
});
