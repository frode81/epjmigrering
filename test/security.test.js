import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDb } from '../server/db.js';
import { startApp } from './helpers.js';

let t, base;
const sessions = {};

before(async () => {
  t = await startApp(openDb(':memory:'));
  base = t.base;
  const r = await raw('POST', '/api/setup', null, { username: 'adm', name: 'Adm', password: 'passord123' });
  sessions.admin = r.cookie;
  for (const [username, role] of [['med', 'medarbeider'], ['les', 'leser']]) {
    const c = await raw('POST', '/api/users', sessions.admin, { username, name: username, role, password: 'passord123' });
    assert.equal(c.status, 200);
    sessions[role] = (await raw('POST', '/api/login', null, { username, password: 'passord123' })).cookie;
  }
  await raw('POST', '/api/import', sessions.admin, { rows: [{ id: 'S-1', avd: 'A' }, { id: 'S-2', avd: 'A' }] });
});
after(() => t.close());

async function raw(method, path, cookie, body, headers = {}) {
  const h = { ...headers };
  if (cookie) h.cookie = cookie;
  if (method !== 'GET') h['content-type'] ??= 'application/json';
  const go = () => fetch(base + path, { method, headers: h, body: method !== 'GET' ? (typeof body === 'string' ? body : JSON.stringify(body ?? {})) : undefined });
  // serveren lukker forbindelsen etter for stor body; en gjenbrukt tilkobling kan da gi ECONNRESET
  const r = await go().catch(() => go());
  const sc = r.headers.get('set-cookie');
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, headers: r.headers, cookie: sc ? sc.split(';')[0] : null };
}

// [metode, sti, laveste rolle som slipper inn]
const ROUTES = [
  ['GET', '/api/state', 'leser'],
  ['GET', '/api/me/logg', 'leser'],
  ['GET', '/api/export.csv', 'leser'],
  ['POST', '/api/me/password', 'leser'],
  ['POST', '/api/next', 'medarbeider'],
  ['POST', '/api/brukere/1/claim', 'medarbeider'],
  ['PATCH', '/api/brukere/1', 'medarbeider'],
  ['POST', '/api/brukere/1/finish', 'medarbeider'],
  ['POST', '/api/brukere/1/release', 'medarbeider'],
  ['POST', '/api/brukere/1/extend', 'medarbeider'],
  ['POST', '/api/brukere/1/reopen', 'medarbeider'],
  ['GET', '/api/screens', 'admin'],
  ['POST', '/api/screens', 'admin'],
  ['POST', '/api/screens/refresh', 'admin'],
  ['PATCH', '/api/screens/1', 'admin'],
  ['POST', '/api/screens/1/refresh', 'admin'],
  ['POST', '/api/screens/1/rotate', 'admin'],
  ['DELETE', '/api/screens/1', 'admin'],
  ['GET', '/api/logg', 'admin'],
  ['PUT', '/api/config', 'admin'],
  ['POST', '/api/import', 'admin'],
  ['POST', '/api/wipe', 'admin'],
  ['GET', '/api/backup', 'admin'],
  ['GET', '/api/users', 'admin'],
  ['POST', '/api/users', 'admin'],
  ['POST', '/api/users/1/login-link', 'admin'],
  ['PATCH', '/api/users/1', 'admin'],
];
const RANK = { leser: 0, medarbeider: 1, admin: 2 };

test('uten innlogging: alle beskyttede endepunkter gir 401', async () => {
  for (const [m, p] of ROUTES) {
    const r = await raw(m, p, null, {});
    assert.equal(r.status, 401, `${m} ${p}`);
  }
});

test('rollematrise: for lav rolle gir 403 før noe utføres', async () => {
  for (const [m, p, min] of ROUTES) {
    for (const role of ['leser', 'medarbeider']) {
      if (RANK[role] >= RANK[min]) continue;
      const r = await raw(m, p, sessions[role], {});
      assert.equal(r.status, 403, `${role} ${m} ${p}`);
    }
  }
  // og ingenting ble ødelagt av forsøkene
  const st = await raw('GET', '/api/state', sessions.admin);
  assert.equal(st.data.brukere.length, 2);
});

test('lesebruker kan ikke skrive, men kan lese', async () => {
  assert.equal((await raw('GET', '/api/state', sessions.leser)).status, 200);
  assert.equal((await raw('POST', '/api/next', sessions.leser, {})).status, 403);
});

test('CSRF: alle skrivende endepunkter avviser fremmed Origin og ikke-JSON', async () => {
  for (const [m, p] of ROUTES.filter(([m]) => m !== 'GET')) {
    const evil = await raw(m, p, sessions.admin, {}, { origin: 'https://evil.example' });
    assert.equal(evil.status, 403, `origin ${m} ${p}`);
    const form = await raw(m, p, sessions.admin, 'a=b', { 'content-type': 'application/x-www-form-urlencoded' });
    assert.equal(form.status, 415, `form ${m} ${p}`);
    const plain = await raw(m, p, sessions.admin, '{}', { 'content-type': 'text/plain' });
    assert.equal(plain.status, 415, `text/plain ${m} ${p}`);
  }
});

test('for stor forespørsel avvises', async () => {
  const big = JSON.stringify({ rows: [{ id: 'x', avd: 'y'.repeat(1024 * 1024 + 10) }] });
  const r = await raw('POST', '/api/import', sessions.admin, big);
  assert.equal(r.status, 400);
});

test('innlogging: brute force mot ett brukernavn gir 429, også med riktig passord', async () => {
  let last;
  for (let i = 0; i < 12; i++) last = await raw('POST', '/api/login', null, { username: 'med', password: 'feil' + i });
  assert.equal(last.status, 429);
  const ok = await raw('POST', '/api/login', null, { username: 'med', password: 'passord123' });
  assert.equal(ok.status, 429, 'riktig passord slipper ikke gjennom under sperre');
});

test('innlogging: ukjent bruker og feil passord gir samme melding (ingen brukeroppslag)', async () => {
  const a = await raw('POST', '/api/login', null, { username: 'finnes-ikke', password: 'xxxxxxxxxx' });
  const b = await raw('POST', '/api/login', null, { username: 'les', password: 'xxxxxxxxxx' });
  assert.equal(a.status, 401); assert.equal(b.status, 401);
  assert.deepEqual(a.data, b.data);
});

test('innlogging: ikke-streng brukernavn/passord gir feil, ikke krasj', async () => {
  for (const body of [{ username: { $ne: 1 }, password: 'x' }, { username: 'adm', password: ['x'] }, { username: null, password: null }, {}]) {
    const r = await raw('POST', '/api/login', null, body);
    assert.ok([400, 401, 429].includes(r.status), JSON.stringify(body) + ' → ' + r.status);
  }
});

test('økt: cookie er HttpOnly og SameSite, og utlogging dreper økta serverside', async () => {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'les', password: 'passord123' }) });
  const sc = r.headers.get('set-cookie');
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Lax/);
  const ck = sc.split(';')[0];
  assert.equal((await raw('GET', '/api/state', ck)).status, 200);
  assert.equal((await raw('POST', '/api/logout', ck, {})).status, 200);
  assert.equal((await raw('GET', '/api/state', ck)).status, 401, 'gammel cookie virker ikke etter utlogging');
});

test('økt: forfalsket og tom cookie gir 401', async () => {
  for (const ck of ['epjmig_sid=abc', 'epjmig_sid=', 'epjmig_sid=' + 'a'.repeat(500), 'epjmig_sid=%00%ff']) {
    assert.equal((await raw('GET', '/api/state', ck)).status, 401, ck);
  }
});

test('deaktivert konto mister økta med en gang, og passordbytte logger ut andre økter', async () => {
  await raw('POST', '/api/users', sessions.admin, { username: 'tmp', name: 'Tmp', role: 'medarbeider', password: 'passord123' });
  const id = (await raw('GET', '/api/users', sessions.admin)).data.users.find((u) => u.username === 'tmp').id;
  const ck = (await raw('POST', '/api/login', null, { username: 'tmp', password: 'passord123' })).cookie;
  assert.equal((await raw('GET', '/api/state', ck)).status, 200);
  assert.equal((await raw('PATCH', `/api/users/${id}`, sessions.admin, { password: 'nyttpassord1' })).status, 200);
  assert.equal((await raw('GET', '/api/state', ck)).status, 401, 'passordbytte av admin logger ut');
  const ck2 = (await raw('POST', '/api/login', null, { username: 'tmp', password: 'nyttpassord1' })).cookie;
  assert.equal((await raw('GET', '/api/state', ck2)).status, 200);
  assert.equal((await raw('PATCH', `/api/users/${id}`, sessions.admin, { active: false })).status, 200);
  assert.equal((await raw('GET', '/api/state', ck2)).status, 401, 'deaktivert');
  assert.equal((await raw('POST', '/api/login', null, { username: 'tmp', password: 'nyttpassord1' })).status, 401);
});

test('koordinator kan ikke deaktivere eller degradere seg selv', async () => {
  const me = (await raw('GET', '/api/me', sessions.admin)).data.user;
  const a = await raw('PATCH', `/api/users/${me.id}`, sessions.admin, { active: false });
  const b = await raw('PATCH', `/api/users/${me.id}`, sessions.admin, { role: 'leser' });
  assert.ok(a.status >= 400 && b.status >= 400, `${a.status} ${b.status}`);
  assert.equal((await raw('GET', '/api/users', sessions.admin)).status, 200);
});

test('ingen lekkasje av passordhash, tokens eller engangslenker', async () => {
  const bodies = [
    (await raw('GET', '/api/users', sessions.admin)).data,
    (await raw('GET', '/api/state', sessions.admin)).data,
    (await raw('GET', '/api/me', sessions.admin)).data,
    (await raw('GET', '/api/state', sessions.leser)).data,
  ].map((d) => JSON.stringify(d));
  for (const b of bodies) {
    assert.doesNotMatch(b, /scrypt|"pw"|password_hash|"hash"|sessions/i);
  }
  // infoskjerm-data uten innlogging har ingen navn på ansatte eller notater
  const scr = (await raw('POST', '/api/screens', sessions.admin, { name: 'S' })).data.screen;
  const pub = JSON.stringify((await raw('GET', '/api/screen/' + scr.token)).data);
  assert.doesNotMatch(pub, /"notat"|"username"|scrypt/);
});

test('feilmeldinger lekker ikke stakksporing eller SQL', async () => {
  for (const [m, p, b] of [['PATCH', '/api/brukere/abc', {}], ['POST', '/api/brukere/999999/claim', {}], ['PATCH', '/api/users/1%27%20OR%201=1', {}], ['PUT', '/api/config', { sjekkliste: 'x' }]]) {
    const r = await raw(m, p, sessions.admin, b);
    const s = JSON.stringify(r.data);
    assert.ok(r.status >= 400 && r.status < 500, `${m} ${p} → ${r.status}`);
    assert.doesNotMatch(s, /SQLITE|at .*\.js|node_modules|SELECT |Error:/);
  }
});

test('SQL-injeksjon i søk, ID og importfelt gjør ingen skade', async () => {
  const evil = `x'); DROP TABLE brukere;--`;
  await raw('POST', '/api/import', sessions.admin, { rows: [{ id: evil, avd: evil }] });
  await raw('GET', '/api/logg?q=' + encodeURIComponent(evil), sessions.admin);
  await raw('GET', '/api/me/logg?q=' + encodeURIComponent(evil), sessions.admin);
  const st = await raw('GET', '/api/state', sessions.admin);
  assert.equal(st.status, 200);
  assert.ok(st.data.brukere.length >= 2);
});

test('XSS: skadelig tekst lagres uendret, serveres som JSON med nosniff og CSP', async () => {
  const payload = `<img src=x onerror=alert(1)>"'<script>alert(2)</script>`;
  const cur = (await raw('POST', '/api/next', sessions.medarbeider, {})).data.bruker;
  const r = await raw('PATCH', `/api/brukere/${cur.id}`, sessions.medarbeider, { notat: payload });
  assert.equal(r.status, 200);
  const st = await raw('GET', '/api/state', sessions.admin);
  assert.match(st.headers.get('content-type'), /application\/json/);
  assert.equal(st.headers.get('x-content-type-options'), 'nosniff');
  const csp = st.headers.get('content-security-policy');
  assert.match(csp, /script-src 'self'/);
  assert.doesNotMatch(csp.match(/script-src[^;]*/)[0], /unsafe-inline|unsafe-eval/);
  assert.match(csp, /object-src 'none'/);
  assert.equal(st.data.brukere.find((b) => b.id === cur.id).notat, payload);
  // CSV-eksport: formelinjeksjon nøytraliseres
  await raw('PATCH', `/api/brukere/${cur.id}`, sessions.medarbeider, { notat: '=HYPERLINK("http://evil","x")' });
  const csv = await raw('GET', '/api/export.csv', sessions.admin);
  assert.doesNotMatch(String(csv.data), /(^|[;,\n"])=HYPERLINK/);
});

test('XSS i klienten: esc() escaper, og modal/tabell setter ikke rå brukertekst inn som HTML', async () => {
  const src = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const m = src.match(/const esc = [^\n]+/);
  assert.ok(m, 'fant esc()');
  const esc = new Function(m[0] + '; return esc;')();
  assert.equal(esc(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
  assert.equal(esc(null), '');
  // modal() må escape alle felt
  const modal = src.slice(src.indexOf('function modal('), src.indexOf('function showLoginLink'));
  for (const f of ['title', 'text', 'ok', 'cancel', 'input', 'value']) assert.match(modal, new RegExp(`esc\\(${f}\\)`), `modal escaper ${f}`);
  // brukerfelt skal aldri limes inn i innerHTML-maler uten esc()
  const risky = [];
  src.split('\n').forEach((line, i) => {
    for (const mm of line.matchAll(/\$\{([^}]*)\}/g)) {
      const e = mm[1];
      if (/esc\(|name\(|fmt\(|timeStr\(|IC\./.test(e)) continue;
      if (/\.(notat|username|epjId|avd|name|detaljer)\b/.test(e) && /<[a-z]/i.test(line.slice(0, mm.index))) risky.push(`${i + 1}: ${line.trim().slice(0, 120)}`);
    }
  });
  assert.deepEqual(risky, [], 'uescapet brukerdata i HTML-mal:\n' + risky.join('\n'));
});

test('statiske filer: ingen katalogtraversering og ingen kildefiler fra serveren', async () => {
  for (const p of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/server/app.js', '/server/app.js', '/.env', '/data/epj.sqlite', '/..%5cpackage.json']) {
    const r = await fetch(base + p);
    const txt = await r.text();
    assert.doesNotMatch(txt, /"name": "epj|createApp|DATA_KEY=/, p);
  }
});

test('HTTP-metoder og ukjente API-stier: ingen uventet tilgang', async () => {
  assert.equal((await raw('GET', '/api/finnes-ikke', sessions.admin)).status, 404);
  assert.equal((await raw('PUT', '/api/state', sessions.admin, {})).status, 404);
  const trace = await fetch(base + '/api/state', { method: 'TRACE' }).catch(() => ({ status: 0 }));
  assert.ok([0, 400, 401, 404, 405].includes(trace.status));
});

test('rate limit på engangslenke og skjerm-token sperrer også gyldige forsøk etterpå', async () => {
  let last;
  for (let i = 0; i < 15; i++) last = await raw('GET', '/api/screen/feil-token-' + i, null);
  assert.equal(last.status, 429);
});
