// Innlogging med Microsoft Entra ID. En falsk Entra-tjeneste (token-endepunkt og nøkler) kjører lokalt, med egne nøkler.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import { makeApp, startApp, testDb } from './helpers.js';
import { parseLoginConfig, roleFromClaims } from '../server/entra.js';
import { tokenHash } from '../server/auth.js';

const TENANT = randomUUID(), CLIENT = randomUUID(), SECRET = 'hemmelig-klientnokkel';

/** Falsk Entra ID. codes: kode → { claims, nonce }. Sjekker klient, hemmelighet, PKCE og redirect-URI som Entra gjør. */
async function fakeEntra() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  const codes = new Map();
  const fx = { codes, requests: [], signer: privateKey, kid: 'k1' };
  const server = createServer(async (req, res) => {
    const send = (s, o) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === `/${TENANT}/discovery/v2.0/keys`) return send(200, { keys: [jwk] });
    if (req.method === 'POST' && req.url === `/${TENANT}/oauth2/v2.0/token`) {
      let body = ''; for await (const ch of req) body += ch;
      const f = new URLSearchParams(body);
      fx.requests.push(Object.fromEntries(f));
      const c = codes.get(f.get('code'));
      if (!c || f.get('client_id') !== CLIENT || f.get('client_secret') !== SECRET || f.get('redirect_uri') !== c.redirectUri) return send(400, { error: 'invalid_grant' });
      if (createHash('sha256').update(f.get('code_verifier') || '').digest('base64url') !== c.challenge) return send(400, { error: 'invalid_grant', error_description: 'PKCE' });
      codes.delete(f.get('code'));
      if (fx.delay) await new Promise((r) => setTimeout(r, fx.delay)); // svartid hos Microsoft
      const claims = { tid: TENANT, nonce: c.nonce, ...c.claims };
      const jwt = await new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: fx.kid })
        .setIssuer(c.issuer ?? `${fx.base}/${TENANT}/v2.0`).setAudience(c.aud ?? CLIENT).setIssuedAt().setExpirationTime('1h')
        .sign(c.key ?? fx.signer);
      return send(200, { id_token: jwt, token_type: 'Bearer' });
    }
    send(404, {});
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  fx.base = `http://127.0.0.1:${server.address().port}`;
  fx.close = () => server.close();
  return fx;
}

/** Klient som holder på alle cookies og ikke følger omdirigeringer. */
function client(base) {
  const jar = new Map();
  const call = async (method, path, body) => {
    const headers = { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') };
    if (method !== 'GET') headers['content-type'] = 'application/json';
    const r = await fetch(base + path, { method, headers, redirect: 'manual', body: method !== 'GET' ? JSON.stringify(body ?? {}) : undefined });
    for (const sc of r.headers.getSetCookie()) {
      const [kv] = sc.split(';'); const i = kv.indexOf('=');
      const k = kv.slice(0, i), v = kv.slice(i + 1);
      if (v && !/Max-Age=0\b/.test(sc)) jar.set(k, v); else jar.delete(k);
    }
    const text = await r.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data, location: r.headers.get('location'), setCookie: r.headers.getSetCookie() };
  };
  call.jar = jar;
  return call;
}

/**
 * Hele Microsoft-innloggingen: start → (falsk) Microsoft → callback. claims er det Entra legger i ID-tokenet.
 * tamper kan endre det som sendes tilbake (state) eller det Entra signerer (nonce, aud, nøkkel).
 */
async function entraLogin(fx, cl, claims, tamper = {}) {
  const s = await cl('GET', '/api/auth/entra/start');
  assert.equal(s.status, 302);
  const url = new URL(s.location);
  assert.equal(url.origin + url.pathname, `${fx.base}/${TENANT}/oauth2/v2.0/authorize`);
  const p = url.searchParams;
  assert.equal(p.get('client_id'), CLIENT);
  assert.equal(p.get('code_challenge_method'), 'S256');
  const code = 'kode-' + randomUUID();
  fx.codes.set(code, {
    claims, nonce: tamper.nonce ?? p.get('nonce'), challenge: p.get('code_challenge'), redirectUri: p.get('redirect_uri'),
    aud: tamper.aud, key: tamper.key, issuer: tamper.issuer,
  });
  const q = new URLSearchParams({ code, state: tamper.state ?? p.get('state') });
  return cl('GET', '/api/auth/entra/callback?' + q);
}

const KARI = randomUUID();
const person = (over = {}) => ({ oid: randomUUID(), name: 'Kari Nordmann', preferred_username: 'kari.nordmann@kommune.no', roles: ['Medarbeider'], ...over });

describe('innstillinger', () => {
  test('uten Entra-oppsett er det bare passord', () => {
    assert.deepEqual(parseLoginConfig({}), { mode: 'passord', passord: true, entra: null });
  });
  test('med Entra-oppsett blir standard «begge»', () => {
    const c = parseLoginConfig({ ENTRA_TENANT_ID: TENANT, ENTRA_CLIENT_ID: CLIENT, ENTRA_CLIENT_SECRET: 'x' });
    assert.equal(c.mode, 'begge'); assert.equal(c.passord, true); assert.equal(c.entra.sessionMs, 12 * 3600e3);
  });
  test('ugyldige verdier stopper oppstarten', () => {
    const ok = { ENTRA_TENANT_ID: TENANT, ENTRA_CLIENT_ID: CLIENT, ENTRA_CLIENT_SECRET: 'x' };
    assert.throws(() => parseLoginConfig({ INNLOGGING: 'kanskje' }), /INNLOGGING/);
    assert.throws(() => parseLoginConfig({ INNLOGGING: 'entra' }), /ENTRA_TENANT_ID, ENTRA_CLIENT_ID, ENTRA_CLIENT_SECRET/);
    assert.throws(() => parseLoginConfig({ ...ok, ENTRA_TENANT_ID: 'kommune.onmicrosoft.com' }), /GUID/);
    assert.throws(() => parseLoginConfig({ ...ok, ENTRA_OKT_TIMER: '0' }), /ENTRA_OKT_TIMER/);
    assert.throws(() => parseLoginConfig({ ...ok, PUBLIC_URL: 'http://migrering.kommune.no' }), /PUBLIC_URL/);
    assert.equal(parseLoginConfig({ ...ok, PUBLIC_URL: 'https://migrering.kommune.no/' }).entra.publicUrl, 'https://migrering.kommune.no');
  });
  test('createApp starter ikke med halvt oppsett', async () => {
    await assert.rejects(makeApp(await testDb(), { login: { INNLOGGING: 'begge', ENTRA_TENANT_ID: TENANT } }), /ENTRA_CLIENT_ID/);
  });
  test('roller fra Entra', () => {
    assert.equal(roleFromClaims(['Leser', 'Koordinator']), 'admin');
    assert.equal(roleFromClaims(['medarbeider']), 'medarbeider');
    assert.equal(roleFromClaims(['Leser']), 'leser');
    assert.equal(roleFromClaims(['Noe annet']), null);
    assert.equal(roleFromClaims(undefined), null);
  });
});

describe('INNLOGGING=begge', () => {
  let fx, srv, db, admin;
  before(async () => {
    fx = await fakeEntra();
    db = await testDb();
    srv = await startApp(db, { login: { INNLOGGING: 'begge', ENTRA_TENANT_ID: TENANT, ENTRA_CLIENT_ID: CLIENT, ENTRA_CLIENT_SECRET: SECRET, ENTRA_AUTHORITY: fx.base } });
    admin = client(srv.base);
    assert.equal((await admin('POST', '/api/setup', { username: 'koord', name: 'Koordinator', password: 'passord123' })).status, 200);
  });
  after(() => { srv.close(); fx.close(); });

  test('/api/me viser begge innloggingsmåtene', async () => {
    const r = await client(srv.base)('GET', '/api/me');
    assert.deepEqual(r.data.login, { passord: true, entra: true });
  });

  test('ny person får konto med rollen fra Entra og en økt på 12 timer', async () => {
    const cl = client(srv.base);
    const oid = randomUUID();
    const r = await entraLogin(fx, cl, person({ oid, name: 'Ola Hansen', preferred_username: 'ola.hansen@kommune.no', roles: ['Leser'] }));
    assert.equal(r.status, 302); assert.equal(r.location, '/');
    assert.ok(r.setCookie.some((c) => /^epjmig_sid=.+Max-Age=43200/.test(c)), 'øktcookie på 12 t');
    assert.ok(!cl.jar.has('epjmig_oidc'), 'state-cookien er fjernet');
    const me = await cl('GET', '/api/me');
    assert.equal(me.data.user.name, 'Ola Hansen');
    assert.equal(me.data.user.username, 'ola.hansen@kommune.no');
    assert.equal(me.data.user.role, 'leser');
    assert.equal(me.data.user.entra, true);
    // Token-forespørselen hadde PKCE og redirect-URI-en på denne serveren
    const req = fx.requests.at(-1);
    assert.equal(req.redirect_uri, srv.base + '/api/auth/entra/callback');
    assert.ok(req.code_verifier.length >= 43);
    // Neste innlogging med ny rolle i Entra: rollen oppdateres, samme konto
    const again = await entraLogin(fx, client(srv.base), person({ oid, name: 'Ola Hansen', preferred_username: 'ola.hansen@kommune.no', roles: ['Medarbeider'] }));
    assert.equal(again.location, '/');
    const users = (await admin('GET', '/api/users')).data.users.filter((u) => u.username === 'ola.hansen@kommune.no');
    assert.equal(users.length, 1); assert.equal(users[0].role, 'medarbeider'); assert.equal(users[0].entra, true);
  });

  test('Microsoft-økten fornyes ikke (varer ENTRA_OKT_TIMER), selv når den snart går ut', async () => {
    const cl = client(srv.base);
    assert.equal((await entraLogin(fx, cl, person({ oid: randomUUID(), preferred_username: 'kort.okt@kommune.no' }))).location, '/');
    const h = tokenHash(cl.jar.get('epjmig_sid'));
    const snart = Date.now() + 3600e3;
    await db.run('UPDATE sessions SET expires_at = ? WHERE token = ?', [snart, h]);
    const r = await cl('GET', '/api/state');
    assert.equal(r.status, 200);
    assert.equal(r.setCookie.length, 0, 'ingen ny cookie');
    assert.equal((await db.get('SELECT expires_at FROM sessions WHERE token = ?', [h])).expires_at, snart);
  });

  test('konto med bare delen før @ som brukernavn kobles ikke (kan ikke overtas)', async () => {
    const koord = await admin('POST', '/api/users', { username: 'ola', name: 'Ola Lokal', role: 'admin', password: 'olaspassord1' });
    const cl = client(srv.base);
    const r = await entraLogin(fx, cl, person({ oid: randomUUID(), name: 'Ola Fra Entra', preferred_username: 'ola@kommune.no', roles: ['Leser'] }));
    assert.equal(r.location, '/');
    const me = (await cl('GET', '/api/me')).data.user;
    assert.notEqual(me.id, koord.data.user.id, 'egen, ny konto');
    assert.equal(me.username, 'ola@kommune.no'); assert.equal(me.role, 'leser');
    // den lokale kontoen er urørt: fortsatt koordinator, og passordet virker
    const lokal = await client(srv.base)('POST', '/api/login', { username: 'ola', password: 'olaspassord1' });
    assert.equal(lokal.status, 200); assert.equal(lokal.data.user.role, 'admin'); assert.equal(lokal.data.user.entra, false);
  });

  test('eksisterende konto kobles når brukernavnet er hele e-postadressen, og passordet slutter å virke', async () => {
    const created = await admin('POST', '/api/users', { username: 'kari.nordmann@kommune.no', name: 'Kari N', role: 'medarbeider', password: 'gammeltpassord' });
    const id = created.data.user.id;
    const local = client(srv.base);
    assert.equal((await local('POST', '/api/login', { username: 'kari.nordmann@kommune.no', password: 'gammeltpassord' })).status, 200);
    const cl = client(srv.base);
    const r = await entraLogin(fx, cl, person({ oid: KARI, roles: ['Koordinator'] }));
    assert.equal(r.location, '/');
    const me = (await cl('GET', '/api/me')).data.user;
    assert.equal(me.id, id, 'samme konto (historikken følger med)');
    assert.equal(me.role, 'admin'); assert.equal(me.name, 'Kari Nordmann');
    assert.equal((await local('GET', '/api/me')).data.user, null, 'gamle økter er logget ut');
    assert.equal((await client(srv.base)('POST', '/api/login', { username: 'kari.nordmann@kommune.no', password: 'gammeltpassord' })).status, 401);
  });

  test('koordinatoren kan ikke sette passord, rolle eller innloggingslenke på en Microsoft-konto', async () => {
    const u = (await admin('GET', '/api/users')).data.users.find((x) => x.username === 'kari.nordmann@kommune.no');
    assert.equal((await admin('PATCH', `/api/users/${u.id}`, { password: 'nyttpassord1' })).status, 409);
    assert.equal((await admin('PATCH', `/api/users/${u.id}`, { role: 'leser' })).status, 409);
    assert.equal((await admin('POST', `/api/users/${u.id}/login-link`, {})).status, 409);
    const sp = await admin('POST', '/api/users/startpassord', { ids: [u.id] });
    assert.deepEqual(sp.data.created, []);
    // Deaktivering virker, og stopper Microsoft-innloggingen
    assert.equal((await admin('PATCH', `/api/users/${u.id}`, { active: false })).status, 200);
    const r = await entraLogin(fx, client(srv.base), person({ oid: KARI, roles: ['Koordinator'] }));
    assert.equal(r.location, '/?entra=deaktivert');
  });

  test('uten app-rolle i Entra slipper man ikke inn', async () => {
    const r = await entraLogin(fx, client(srv.base), person({ oid: randomUUID(), preferred_username: 'uten.rolle@kommune.no', roles: [] }));
    assert.equal(r.location, '/?entra=ingen-rolle');
    assert.ok(!(await admin('GET', '/api/users')).data.users.some((u) => u.username === 'uten.rolle@kommune.no'));
  });

  test('mange uten rolle bak samme IP stenger ikke ute de som har rolle', async () => {
    for (let i = 0; i < 12; i++) {
      const r = await entraLogin(fx, client(srv.base), person({ oid: randomUUID(), preferred_username: `uten${i}@kommune.no`, roles: [] }));
      assert.equal(r.location, '/?entra=ingen-rolle');
    }
    const r = await entraLogin(fx, client(srv.base), person({ oid: randomUUID(), preferred_username: 'med.rolle@kommune.no', roles: ['Medarbeider'] }));
    assert.equal(r.location, '/');
  });

  test('mange samtidige Microsoft-innlogginger fra samme IP slipper alle inn', async () => {
    fx.delay = 300; // mens token-endepunktet svarer, er alle forsøkene «underveis» samtidig
    const res = await Promise.all(Array.from({ length: 25 }, (_, i) =>
      entraLogin(fx, client(srv.base), person({ oid: randomUUID(), preferred_username: `samtidig${i}@kommune.no`, roles: ['Medarbeider'] }))));
    fx.delay = 0;
    assert.deepEqual(res.map((r) => r.location), res.map(() => '/'));
  });

  test('feil state, nonce, mottaker, utsteder eller nøkkel avvises', async () => {
    const other = (await generateKeyPair('RS256')).privateKey;
    for (const tamper of [{ state: 'feil' }, { nonce: 'feil' }, { aud: randomUUID() }, { issuer: 'https://login.microsoftonline.com/annen/v2.0' }, { key: other }]) {
      const cl = client(srv.base);
      const r = await entraLogin(fx, cl, person({ oid: randomUUID(), preferred_username: 'angriper@kommune.no', roles: ['Koordinator'] }), tamper);
      assert.equal(r.location, '/?entra=feil', JSON.stringify(Object.keys(tamper)));
      assert.equal((await cl('GET', '/api/me')).data.user, null);
    }
  });

  test('callback uten start (ingen state-cookie) avvises', async () => {
    const r = await client(srv.base)('GET', '/api/auth/entra/callback?code=x&state=y');
    assert.equal(r.location, '/?entra=feil');
  });

  test('avbrutt hos Microsoft', async () => {
    const r = await client(srv.base)('GET', '/api/auth/entra/callback?error=access_denied&error_description=avbrutt');
    assert.equal(r.location, '/?entra=avbrutt');
  });

  test('feiltekst fra adressen kan ikke lage falske linjer i loggen', async (t) => {
    const warn = t.mock.method(console, 'warn', () => {});
    const falsk = encodeURIComponent('x\n2026-01-01 Innlogget som admin\r\u2028');
    const r = await client(srv.base)('GET', `/api/auth/entra/callback?error=${falsk}&error_description=${falsk}`);
    assert.equal(r.location, '/?entra=feil');
    const linje = warn.mock.calls.map((c) => c.arguments.join(' ')).join('\n');
    assert.match(linje, /Innlogget som admin/);
    assert.doesNotMatch(linje, /[\r\n\u2028]/);
  });

  test('Microsoft-kontoer kan ikke bytte passord i appen', async () => {
    const cl = client(srv.base);
    await entraLogin(fx, cl, person({ oid: randomUUID(), preferred_username: 'per@kommune.no', roles: ['Medarbeider'] }));
    assert.equal((await cl('POST', '/api/me/password', { current: 'x', password: 'nyttpassord1' })).status, 409);
  });
});

describe('INNLOGGING=entra', () => {
  let fx, srv;
  before(async () => {
    fx = await fakeEntra();
    srv = await startApp(await testDb(), { login: { INNLOGGING: 'entra', ENTRA_TENANT_ID: TENANT, ENTRA_CLIENT_ID: CLIENT, ENTRA_CLIENT_SECRET: SECRET, ENTRA_AUTHORITY: fx.base, ENTRA_OKT_TIMER: '8' } });
  });
  after(() => { srv.close(); fx.close(); });

  test('passord, førstegangsoppsett og innloggingslenker er slått av', async () => {
    const cl = client(srv.base);
    const me = await cl('GET', '/api/me');
    assert.deepEqual(me.data.login, { passord: false, entra: true });
    assert.equal(me.data.setupNeeded, false);
    assert.equal((await cl('POST', '/api/setup', { username: 'x', name: 'X', password: 'passord123' })).status, 403);
    assert.equal((await cl('POST', '/api/login', { username: 'x', password: 'passord123' })).status, 403);
    assert.equal((await cl('POST', '/api/login-link', { token: 'a'.repeat(40) })).status, 403);
  });

  test('første koordinator kommer fra Entra', async () => {
    const cl = client(srv.base);
    const r = await entraLogin(fx, cl, person({ roles: ['Koordinator'] }));
    assert.ok(r.setCookie.some((c) => /^epjmig_sid=.+Max-Age=28800/.test(c)), 'ENTRA_OKT_TIMER=8');
    assert.equal((await cl('GET', '/api/users')).status, 200);
  });
});

describe('INNLOGGING=passord (standard)', () => {
  let srv;
  before(async () => { srv = await startApp(await testDb()); });
  after(() => srv.close());
  test('Microsoft-endepunktene finnes ikke', async () => {
    const cl = client(srv.base);
    assert.deepEqual((await cl('GET', '/api/me')).data.login, { passord: true, entra: false });
    assert.equal((await cl('GET', '/api/auth/entra/start')).status, 404);
  });
});
