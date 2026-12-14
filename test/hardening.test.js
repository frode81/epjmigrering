import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { LoginLimiter, ipScope } from '../server/auth.js';
import { parseIpMax } from '../server/app.js';
import { startApp } from './helpers.js';

let t, base;
const S = {}; // cookie per bruker
const ID = {}; // EPJ-ID -> rad-id

async function raw(method, path, cookie, body) {
  const h = {};
  if (cookie) h.cookie = cookie;
  if (method !== 'GET') h['content-type'] = 'application/json';
  const r = await fetch(base + path, { method, headers: h, body: method !== 'GET' ? JSON.stringify(body ?? {}) : undefined });
  const sc = r.headers.get('set-cookie');
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, cookie: sc ? sc.split(';')[0] : null };
}

/** Leser en SSE-strøm til predikatet er oppfylt, eller til fristen er ute. Heng aldri. */
async function readUntil(reader, pred, ms = 3000) {
  const dec = new TextDecoder();
  let text = '';
  const end = Date.now() + ms;
  while (!pred(text)) {
    const left = end - Date.now();
    if (left <= 0) break;
    let timer;
    const timeout = new Promise((res) => { timer = setTimeout(() => res(null), left); });
    const chunk = await Promise.race([reader.read(), timeout]);
    clearTimeout(timer);
    if (!chunk || chunk.done) break;
    text += dec.decode(chunk.value, { stream: true });
  }
  return text;
}

before(async () => {
  t = await startApp(openDb(':memory:'));
  base = t.base;
  S.admin = (await raw('POST', '/api/setup', null, { username: 'koord', name: 'Koord', password: 'passord123' })).cookie;
  for (const [username, role] of [['kari', 'medarbeider'], ['ola', 'medarbeider'], ['les', 'leser']]) {
    assert.equal((await raw('POST', '/api/users', S.admin, { username, name: username, role, password: 'passord123' })).status, 200);
    S[username] = (await raw('POST', '/api/login', null, { username, password: 'passord123' })).cookie;
  }
  assert.equal((await raw('POST', '/api/import', S.admin, { rows: [{ id: 'R-1', avd: 'A' }, { id: 'R-2', avd: 'A' }] })).status, 200);
  for (const b of (await raw('GET', '/api/state', S.admin)).data.brukere) ID[b.epjId] = b.id;
});
after(() => t.close());

test('CSV-eksport: bare koordinator, medarbeider og leser får 403', async () => {
  assert.equal((await raw('GET', '/api/export.csv', S.admin)).status, 200);
  assert.equal((await raw('GET', '/api/export.csv', S.kari)).status, 403);
  assert.equal((await raw('GET', '/api/export.csv', S.les)).status, 403);
});

test('ferdigstilling krever reservasjon: uten å holde den gir 409, med den gir 200', async () => {
  const r1 = ID['R-1'];
  assert.equal((await raw('POST', `/api/brukere/${r1}/finish`, S.kari, { status: 'ferdig' })).status, 409); // ledig rad
  assert.equal((await raw('POST', `/api/brukere/${r1}/claim`, S.kari, {})).status, 200);
  assert.equal((await raw('POST', `/api/brukere/${r1}/finish`, S.ola, { status: 'ferdig' })).status, 409); // andres reservasjon
  // Avkrysninger og notat lagret underveis beholdes når ferdigstillingen ikke sender dem på nytt
  assert.equal((await raw('PATCH', `/api/brukere/${r1}`, S.kari, { sjekk: { k1: true, k2: true, k3: true, k4: true, k5: true, k6: true }, notat: 'behold meg' })).status, 200);
  assert.equal((await raw('POST', `/api/brukere/${r1}/finish`, S.kari, { status: 'ferdig' })).status, 400); // k7 mangler
  // k7 må kvitteres av en annen enn kari, som kvitterte k4
  assert.equal((await raw('POST', `/api/brukere/${r1}/claim`, S.ola, { force: true })).status, 200);
  assert.equal((await raw('PATCH', `/api/brukere/${r1}`, S.ola, { sjekk: { k7: true } })).status, 200);
  assert.equal((await raw('POST', `/api/brukere/${r1}/finish`, S.ola, { status: 'ferdig' })).status, 200);
  const st = await raw('GET', '/api/state', S.kari);
  const row = st.data.brukere.find((b) => b.id === r1);
  assert.equal(row.status, 'ferdig');
  assert.equal(row.notat, 'behold meg');
  assert.equal(row.sjekk.k1, true);
});

test('to-person-regelen: k7 krever en annen enn k4, og følger k4 hvis den fjernes', async () => {
  assert.equal((await raw('POST', '/api/import', S.admin, { rows: [{ id: 'R-3', avd: 'A' }] })).status, 200);
  const st = await raw('GET', '/api/state', S.admin);
  const id = st.data.brukere.find((b) => b.epjId === 'R-3').id;
  const me = async (c) => (await raw('GET', '/api/me', c)).data.user.id;
  const [kari, ola] = [await me(S.kari), await me(S.ola)];
  const patch = (c, sjekk) => raw('PATCH', `/api/brukere/${id}`, c, { sjekk });
  assert.equal((await raw('POST', `/api/brukere/${id}/claim`, S.kari, {})).status, 200);
  assert.equal((await patch(S.kari, { k7: true })).status, 400); // k4 er ikke kvittert
  assert.equal((await patch(S.kari, { k4: true })).status, 200);
  assert.equal((await patch(S.kari, { k7: true })).status, 400); // samme person
  assert.equal((await raw('POST', `/api/brukere/${id}/finish`, S.kari, { status: 'delvis', sjekk: { k7: true } })).status, 400); // heller ikke via finish
  // en annen kvitterer k7
  assert.equal((await raw('POST', `/api/brukere/${id}/claim`, S.ola, { force: true })).status, 200);
  let r = await patch(S.ola, { k7: true });
  assert.equal(r.status, 200);
  assert.equal(r.data.bruker.sjekk.k7, true);
  assert.deepEqual([r.data.bruker.sjekkAv.k4, r.data.bruker.sjekkAv.k7], [kari, ola]);
  // fjernes k4, nullstilles k7 (den hvilte på k4)
  r = await patch(S.ola, { k4: false });
  assert.equal(r.status, 200);
  assert.deepEqual([r.data.bruker.sjekk.k4, r.data.bruker.sjekk.k7], [false, false]);
  assert.equal(r.data.bruker.sjekkAv.k7, undefined);
});

test('hent neste delvis: to samtidige får aldri samme rad, og tom gruppe gir ingen', async () => {
  assert.equal((await raw('POST', '/api/import', S.admin, { rows: [{ id: 'R-4', avd: 'A' }] })).status, 200);
  const id = (await raw('GET', '/api/state', S.admin)).data.brukere.find((b) => b.epjId === 'R-4').id;
  assert.equal((await raw('POST', `/api/brukere/${id}/claim`, S.kari, {})).status, 200);
  assert.equal((await raw('POST', `/api/brukere/${id}/finish`, S.kari, { status: 'delvis', sjekk: { k1: true } })).status, 200);
  const [a, b] = await Promise.all([raw('POST', '/api/next', S.admin, { status: 'delvis' }), raw('POST', '/api/next', S.kari, { status: 'delvis' })]);
  assert.deepEqual([a.status, b.status], [200, 200]);
  const got = [a, b].filter((x) => x.data.bruker);
  assert.equal(got.length, 1); // nøyaktig én fikk raden
  assert.equal(got[0].data.bruker.id, id);
  assert.equal([a, b].find((x) => !x.data.bruker).data.busy, false); // ingen flere delvise
  const winner = got[0] === a ? S.admin : S.kari;
  assert.equal((await raw('POST', `/api/brukere/${id}/release`, winner, {})).status, 200); // rydd opp
});

test('frigi på en ferdig rad gir 409', async () => {
  assert.equal((await raw('POST', `/api/brukere/${ID['R-1']}/release`, S.kari, {})).status, 409);
});

test('gjenåpne: rad som en annen jobber med gir 409; ferdig og ledig rad kan gjenåpnes', async () => {
  const r2 = ID['R-2'];
  assert.equal((await raw('POST', `/api/brukere/${r2}/claim`, S.ola, {})).status, 200);
  assert.equal((await raw('POST', `/api/brukere/${r2}/reopen`, S.kari, {})).status, 409);
  assert.equal((await raw('POST', `/api/brukere/${ID['R-1']}/reopen`, S.admin, {})).status, 200);
});

test('passordbytte: live-forbindelsen fra den andre økten avsluttes med logout', async () => {
  assert.equal((await raw('POST', '/api/users', S.admin, { username: 'per', name: 'Per', role: 'medarbeider', password: 'passord123' })).status, 200);
  const pA = (await raw('POST', '/api/login', null, { username: 'per', password: 'passord123' })).cookie;
  const pB = (await raw('POST', '/api/login', null, { username: 'per', password: 'passord123' })).cookie;
  const ac = new AbortController();
  const es = await fetch(base + '/api/events', { headers: { cookie: pB }, signal: ac.signal });
  assert.equal(es.status, 200);
  const reader = es.body.getReader();
  try {
    assert.equal((await raw('POST', '/api/me/password', pA, { current: 'passord123', password: 'nyttpassord1' })).status, 200);
    const text = await readUntil(reader, (s) => s.includes('"t":"logout"'));
    assert.match(text, /"t":"logout"/);
    assert.equal((await raw('GET', '/api/state', pB)).status, 401); // økten er borte
  } finally { ac.abort(); }
});

test('innloggingsbegrensningen: når tabellen er full, lages ingen nye rader per brukernavn, men innlogging stenges ikke', async (ctx) => {
  const db = openDb(':memory:');
  ctx.mock.method(Math, 'random', () => 0); // opprydding og flagg oppdateres ved hvert kall i denne testen
  const lim = new LoginLimiter(db, 10, 15 * 60e3, 3);
  assert.equal(await lim.take('10.0.0.1', 'a'), true); // rad for IP + rad for a
  assert.equal(await lim.take('10.0.0.1', 'b'), true); // + rad for b: tabellen er nå full (3 rader)
  assert.equal(lim.full, true);
  assert.equal(await lim.take('10.0.0.1', 'c'), true); // ny nøkkel: slippes gjennom, men får ingen egen rad
  assert.equal((await db.get('SELECT COUNT(*) n FROM rate_limits')).n, 3);
  assert.equal(await lim.take('10.0.0.9', 'kari'), true); // en annen avsender stenges ikke ute (bare IP-raden legges til)
  assert.equal((await db.get('SELECT COUNT(*) n FROM rate_limits')).n, 4);
  assert.equal(await lim.take('10.0.0.1', 'a'), true); // kjent nøkkel teller videre
  db.close();
});

test('innloggingsbegrensningen: full tabell med utløpte rader rydder opp, og nye nøkler telles igjen', async () => {
  const db = openDb(':memory:');
  const lim = new LoginLimiter(db, 10, 15 * 60e3, 3);
  // To utløpte rader fyller tabellen sammen med IP-raden, og flagget er satt fra en tidligere opprydding
  await db.run('INSERT INTO rate_limits(key, n, until) VALUES (?, 5, ?), (?, 5, ?)', ['gammel1', 1, 'gammel2', 1]);
  lim.full = true;
  assert.equal(await lim.take('10.0.0.2', 'ny'), true); // ryddes først, så telles nøkkelen
  assert.equal(lim.full, false);
  assert.equal((await db.get('SELECT COUNT(*) n FROM rate_limits')).n, 2); // IP-raden og raden for «ny»
  db.close();
});

test('innloggingsbegrensningen: grense per IP uansett brukernavn, og vellykkede forsøk teller ikke', async () => {
  const db = openDb(':memory:');
  const lim = new LoginLimiter(db, 10, 15 * 60e3, 20000, 5);
  for (let i = 0; i < 5; i++) assert.equal(await lim.take('10.0.0.3', 'bruker' + i), true);
  assert.equal(await lim.take('10.0.0.3', 'enda-en'), false); // 6. feil fra samme IP stoppes
  assert.equal(await lim.take('10.0.0.4', 'bruker0'), true); // andre IP-er påvirkes ikke
  // Vellykkede forsøk trekkes fra: en avsender som lykkes hver gang, når aldri grensen
  for (let i = 0; i < 20; i++) { assert.equal(await lim.take('10.0.0.5', 'ok'), true); await lim.ok('10.0.0.5', 'ok'); }
  db.close();
});

test('innloggingsbegrensningen: IPv6 telles per /64', async () => {
  assert.equal(ipScope('2001:db8:1:2:aaaa::1'), '2001:db8:1:2::/64');
  assert.equal(ipScope('2001:db8:1:2:bbbb:cccc:dddd:eeee'), '2001:db8:1:2::/64');
  assert.equal(ipScope('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(ipScope('::1'), '0:0:0:0::/64');
  assert.equal(ipScope('10.0.0.1'), '10.0.0.1');
  const db = openDb(':memory:');
  const lim = new LoginLimiter(db, 10, 15 * 60e3, 20000, 3);
  for (let i = 1; i <= 3; i++) assert.equal(await lim.take(`2001:db8:1:2::${i}`, 'x' + i), true);
  assert.equal(await lim.take('2001:db8:1:2::99', 'y'), false); // ny adresse i samme /64 hjelper ikke
  db.close();
});

test('LOGIN_IP_MAX: grensen per IP kan justeres, og ugyldig verdi stopper oppstart', async () => {
  assert.equal(parseIpMax(undefined), 100);
  assert.equal(parseIpMax(''), 100);
  assert.equal(parseIpMax(' 1000 '), 1000);
  for (const v of ['abc', '5', '1.5', '-1', '100001']) assert.throws(() => parseIpMax(v), /LOGIN_IP_MAX/);
  // Gjennom appen: med grense 12 stoppes det 13. feilforsøket fra samme IP, selv med nye brukernavn hver gang
  const db = openDb(':memory:');
  const t = await startApp(db, { loginIpMax: '12' });
  const login = (u) => fetch(t.base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: 'feil' }) }).then((r) => r.status);
  const st = [];
  for (let i = 0; i < 13; i++) st.push(await login('ukjent' + i));
  assert.deepEqual(st, [...Array(12).fill(401), 429]);
  t.close(); db.close();
  await assert.rejects(startApp(openDb(':memory:'), { loginIpMax: 'mange' }), /LOGIN_IP_MAX/);
});

test('innloggingsbegrensningen: avviste forsøk teller ikke, så en topp med samtidige innlogginger fra én IP går over', async () => {
  const db = openDb(':memory:');
  const lim = new LoginLimiter(db, 10, 15 * 60e3, 20000, 3);
  // Tre innlogginger pågår samtidig (passordet sjekkes), og ti til fra samme IP avvises imens
  for (let i = 0; i < 3; i++) assert.equal(await lim.take('10.0.0.9', 'u' + i), true);
  for (let i = 0; i < 10; i++) assert.equal(await lim.take('10.0.0.9', 'v' + i), false);
  // De tre lykkes. Da er telleren tilbake på null, og de som ble avvist, kommer inn med en gang
  for (let i = 0; i < 3; i++) await lim.ok('10.0.0.9', 'u' + i);
  for (let i = 0; i < 3; i++) assert.equal(await lim.take('10.0.0.9', 'v' + i), true);
  db.close();
});
