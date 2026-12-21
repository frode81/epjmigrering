// Appen er skrevet mot Web-standard Request/Response (Hono), så den kjører uendret i Node (Docker) og i Cloudflare Workers.
// Alt som er forskjellig mellom de to (database, live-forbindelser, statiske filer, IP-adresse) kommer inn utenfra:
//   createApp(db, { hub, assets, socketIp, healthz, dataKey, secureCookie, trustProxy, allowIps, tz })
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { timingSafeEqual } from 'node:crypto';
import { DEFAULT_CHECKS, DEFAULT_HJELP } from './defaults.js';
import { HttpError, bad, conflict } from './errors.js';
import { parseAllow, ipAllowed, parseTrustProxy, clientIp } from './ip.js';
import { openVault, parseKey } from './vault.js';
import { deviceOf, screenRow, screenUsers } from './hub.js';
import { batchChunked, isUniqueError } from './sql.js';
import {
  ROLES, SESSION_MS, LOGIN_LINK_MS, COOKIE, hashPassword, verifyPassword, validatePassword, validateUsername,
  newToken, tokenHash, parseCookies, LoginLimiter, startPassword, usernameFrom,
} from './auth.js';
import { parseLoginConfig, roleFromClaims, EntraClient } from './entra.js';

export { parseAllow } from './ip.js';
export const CLAIM_MS = 60 * 60 * 1000; // reservasjon av en bruker: 60 min
const MAX_BRUKERE = 50000;
const MAX_BILDE = 600 * 1024; // bytes etter dekoding; base64 i JSON holder seg under MAX_BODY
const MAX_BILDER = 200, MAX_BILDER_PER_PUNKT = 4;
const BILDE_ID = /^[A-Za-z0-9]{16,32}$/;
/** Bildetype ut fra de første bytene (ikke det klienten påstår). Bare PNG, JPEG og WebP. */
function imageType(b) {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}
const MAX_HJELP_TEKST = 4000;
const MAX_KUNNGJ = 50, MAX_KUNNGJ_TEKST = 500, NIVAER = ['info', 'viktig'];
const MAX_BODY = 1024 * 1024;
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; style-src-elem 'self'; style-src-attr 'unsafe-inline'; font-src 'self';img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const lcAscii = (s) => s.replace(/[A-Z]/g, (ch) => ch.toLowerCase()); // som SQLite sin COLLATE NOCASE: bare A–Z
const CHECK_ID = /^[\w-]{1,40}$/; // gyldig ID for et sjekkpunkt

/** Avkrysningene lagret på raden. Ødelagt JSON gir et tomt objekt. */
function parseSjekk(r) {
  try { return JSON.parse(r.sjekk || '{}'); } catch { return {}; }
}
/** Verdien til ett sjekkpunkt: true (kvittert), false (åpent) eller 'na' (ikke aktuelt for denne brukeren). */
const NA = 'na';
const ckVal = (v) => (v === NA ? NA : !!v);
/** Slå sammen innsendte avkrysninger med base. Bare punkter som finnes i sjekklisten tas med, og verdiene blir true/false/'na'. */
function cleanSjekk(input, base, items) {
  const sjekk = { ...base };
  const known = new Set(items.map((i) => i.id));
  if (input && typeof input === 'object') {
    for (const [k, v] of Object.entries(input)) if (known.has(k)) sjekk[k] = ckVal(v);
  }
  return sjekk;
}
/** Hvem som kvitterte hvert punkt: { punktId: brukerId }. Ødelagt JSON gir et tomt objekt. */
function parseSjekkAv(r) {
  try { const v = JSON.parse(r.sjekk_av || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
/**
 * Som cleanSjekk, men holder også rede på hvem som kvitterte hva. Et punkt med `annen: true` må kvitteres av en annen
 * enn den som kvitterte punktet rett før det i listen (som da må være kvittert). Fjernes det forrige punktet, nullstilles
 * punktet etter. Ukjent person (avkrysning fra før sjekk_av fantes) regnes som en annen. Kaster 400 ved brudd.
 * «Ikke aktuelt» regnes som kvittert (av den som markerte det). Er et av de to punktene ikke aktuelt, er det ingenting
 * å kontrollere, og to-person-regelen gjelder ikke.
 */
function applySjekk(input, before, beforeBy, items, uid) {
  const sjekk = cleanSjekk(input, before, items);
  const av = { ...beforeBy };
  const changed = new Set(Object.keys(sjekk).filter((k) => ckVal(before[k]) !== sjekk[k]));
  for (const k of changed) { if (sjekk[k]) av[k] = uid; else delete av[k]; }
  items.forEach((it, i) => {
    if (!it.annen || i === 0 || !sjekk[it.id] || sjekk[it.id] === NA) return;
    const p = items[i - 1];
    if (changed.has(it.id)) {
      if (!sjekk[p.id]) throw bad(`«${p.tekst}» må kvitteres først, av en annen person enn deg.`);
      if (sjekk[p.id] !== NA && av[p.id] === uid) throw bad(`«${it.tekst}» må kvitteres av en annen enn den som kvitterte «${p.tekst}».`);
    } else if (changed.has(p.id) && !sjekk[p.id]) { sjekk[it.id] = false; delete av[it.id]; } // bare når forrige punkt akkurat ble fjernet
  });
  return { sjekk, av };
}
/** Host-delen av en Origin-header, eller null hvis den ikke kan tolkes. */
function originHost(origin) {
  try { return new URL(origin).host; } catch { return null; }
}
/** Navn trimmes og kortes ned til 100 tegn. Tomt navn gir null. */
const cleanName = (v) => String(v ?? '').trim().slice(0, 100) || null;

/** Sett headere på et svar. Svar hentet med fetch() (statiske filer, Durable Object) har uforanderlige headere, så da lages en kopi. */
function withHeaders(res, headers) {
  const apply = (r) => { for (const [k, v] of Object.entries(headers)) if (v != null) r.headers.set(k, v); return r; };
  try { return apply(res); } catch { return apply(new Response(res.body, res)); }
}

/**
 * LOGIN_IP_MAX: hvor mange innloggingsforsøk én IP-adresse kan ha på 15 minutter, uansett brukernavn (standard 100).
 * Øk den når mange medarbeidere deler én IP mot appen (NAT eller proxy i kommunenettet). Ugyldig verdi stopper oppstart.
 */
export function parseIpMax(v) {
  if (v == null || String(v).trim() === '') return 100;
  const n = Number(String(v).trim());
  if (!Number.isInteger(n) || n < 10 || n > 100000) throw new Error('LOGIN_IP_MAX må være et heltall mellom 10 og 100000.');
  return n;
}

export async function createApp(db, opts = {}) {
  const hub = opts.hub;
  if (!hub) throw new Error('createApp krever et hub-objekt for live-oppdateringer.');
  const secureCookie = !!opts.secureCookie;
  const trust = parseTrustProxy(opts.trustProxy);
  const tz = opts.tz || 'Europe/Oslo';
  // Ugyldig verdi stopper oppstarten. Global IP-begrensning settes på serveren, ikke i appen, så en feil ikke kan låse alle ute for godt.
  const allowIps = parseAllow(opts.allowIps ?? '').join(',');
  const limiter = new LoginLimiter(db, undefined, undefined, undefined, parseIpMax(opts.loginIpMax));
  // Innloggingsmåte: passord, Microsoft Entra ID eller begge (se entra.js). Ugyldig oppsett stopper oppstarten.
  const login = parseLoginConfig(opts.login || {});
  const entra = login.entra ? new EntraClient(login.entra, opts.entraFetch) : null;
  // Notater og loggdetaljer krypteres i databasen når DATA_KEY er satt. Feil/manglende nøkkel stopper oppstart.
  const vault = await openVault(db, parseKey(opts.dataKey));
  const app = new Hono();
  const ipOf = (c) => clientIp(opts.socketIp?.(c) ?? '', c.req.header('x-forwarded-for'), trust);

  /* ---------------- sikkerhetsheadere, helsesjekk og IP-begrensning ---------------- */
  app.use('*', async (c, next) => {
    await next();
    const h = {
      'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': c.get('screenLink') ? 'no-referrer' : 'same-origin',
      'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Strict-Transport-Security': secureCookie ? 'max-age=31536000' : null,
    };
    // API-svar skal aldri mellomlagres (kan inneholde notater og lenker)
    if (new URL(c.req.url).pathname.startsWith('/api/') && !c.res.headers.has('Cache-Control')) h['Cache-Control'] = 'no-store';
    c.res = withHeaders(c.res, h);
  });
  // Helsesjekk for Docker/overvåking: svarer bare «ok», uten data, og bare til forbindelser fra serveren selv.
  if (opts.healthz) app.get('/healthz', (c, next) => (opts.healthz(c) && !c.req.header('x-forwarded-for') ? c.text('ok') : next()));
  // Utestengte får et nøytralt 404 uten å avsløre at appen finnes.
  if (allowIps) app.use('*', (c, next) => (ipAllowed(allowIps, ipOf(c)) ? next() : c.text('Not found', 404)));

  /* ---------------- hjelpefunksjoner ---------------- */
  const getSetting = async (k, d) => { const r = await db.get('SELECT value FROM settings WHERE key = ?', [k]); try { return r ? JSON.parse(r.value) : d; } catch { return d; } };
  const config = async () => { const [tittel, sjekkliste] = await Promise.all([getSetting('tittel', ''), getSetting('sjekkliste', DEFAULT_CHECKS)]); return { tittel, sjekkliste }; };
  const avdMap = async () => Object.fromEntries((await db.all('SELECT id, navn FROM avdelinger')).map((a) => [a.id, { navn: a.navn }]));
  const userNames = async () => (await db.all('SELECT id, name, active FROM users')).map((u) => ({ id: u.id, name: u.name, active: !!u.active }));
  const publicUser = (u) => u && ({ id: u.id, username: u.username, name: u.name, role: u.role, mustChange: !!u.must_change, entra: !!u.entra_oid, ...(u.ekte_rolle ? { ekteRolle: u.ekte_rolle } : {}) });
  const logEvent = (uid, bid, handling, detaljer) => db.run(
    'INSERT INTO logg(at, user_id, bruker_id, handling, detaljer, epj_id) VALUES (?, ?, ?, ?, ?, (SELECT epj_id FROM brukere WHERE id = ?))',
    [Date.now(), uid ?? null, bid ?? null, handling, detaljer == null ? null : vault.enc(JSON.stringify(detaljer)), bid ?? null]);

  function rowOut(r) {
    return {
      id: r.id, epjId: r.epj_id, avd: r.avd_id, status: r.status, sjekk: parseSjekk(r), sjekkAv: parseSjekkAv(r), notat: vault.dec(r.notat),
      claimBy: r.claim_by, claimUntil: r.claim_until, claimAt: r.claim_at || null, doneBy: r.done_by, doneAt: r.done_at, rad: r.rad,
      tid: r.tid_ms ?? null, // samlet behandlingstid i ms (null = ukjent)
      // Kvittering av avvik (Admin → Avvik). Gjelder bare så lenge brukeren står som avvik.
      kvittert: r.status === 'avvik' && r.kvittert_at > 0 ? { by: r.kvittert_by, at: r.kvittert_at, notat: vault.dec(r.kvittert_notat) || '' } : null,
      v: r.updated_at, // versjon: øker ved hver endring, så klienten kan se bort fra live-meldinger som kommer i feil rekkefølge
    };
  }
  const getRow = (id) => db.get('SELECT * FROM brukere WHERE id = ?', [id]);
  const pushRows = async (ids) => {
    const rows = [];
    for (const id of new Set(ids)) { const r = await getRow(id); rows.push(r ? rowOut(r) : { id, deleted: true }); }
    if (rows.length) await hub.broadcast({ t: 'rows', rows });
  };
  /** Alt klienten trenger for å vise tilstanden: oppsett, avdelinger, medarbeidere og alle brukere. */
  const snapshot = async () => {
    const [cfg, avd, users, brukere] = await Promise.all([config(), avdMap(), userNames(), db.all('SELECT * FROM brukere')]);
    return { cfg, avd, users, brukere: brukere.map(rowOut) };
  };

  /* ---------------- middleware ---------------- */
  // Størrelsen sjekkes mens kroppen leses (også uten Content-Length), før noe annet får lese den.
  app.use('/api/*', bodyLimit({ maxSize: MAX_BODY, onError: (c) => c.json({ error: 'Fila er for stor.', code: 'bad_request' }, 400) }));
  // CSRF-vern: alle endrende kall må være JSON fra samme opprinnelse.
  app.use('/api/*', async (c, next) => {
    const m = c.req.method;
    if (m === 'GET' || m === 'HEAD') return next();
    if (!/^application\/json\b/i.test(c.req.header('content-type') || '')) throw new HttpError(415, 'Forventet JSON.', 'bad_request');
    const origin = c.req.header('origin');
    // Ugyldig Origin og Origin fra en annen vert avvises likt.
    if (origin && originHost(origin) !== c.req.header('host')) throw new HttpError(403, 'Ugyldig opprinnelse.', 'forbidden');
    if (Number(c.req.header('content-length') || 0) > MAX_BODY) throw bad('Fila er for stor.');
    const buf = await c.req.arrayBuffer();
    if (buf.byteLength > MAX_BODY) throw bad('Fila er for stor.');
    let body = {};
    if (buf.byteLength) { try { body = JSON.parse(new TextDecoder().decode(buf)); } catch { throw bad('Ugyldig JSON.'); } }
    c.set('body', body && typeof body === 'object' ? body : {});
    return next();
  });
  const bodyOf = (c) => c.get('body') || {};

  // Med HTTPS brukes __Host--prefikset: nettleseren godtar da bare cookien hvis den er Secure, på Path=/ og uten Domain.
  const cookieName = secureCookie ? '__Host-' + COOKIE : COOKIE;
  const cookieAttrs = `Path=/; HttpOnly; SameSite=Lax${secureCookie ? '; Secure' : ''}`;
  const setCookie = (c, tok, ms = SESSION_MS) => c.header('Set-Cookie', `${cookieName}=${tok}; ${cookieAttrs}; Max-Age=${Math.floor(ms / 1000)}`, { append: true });
  const clearCookie = (c) => c.header('Set-Cookie', `${cookieName}=; ${cookieAttrs}; Max-Age=0`, { append: true });

  // Sesjon
  app.use('/api/*', async (c, next) => {
    const tok = parseCookies(c.req.header('cookie'))[cookieName];
    c.set('user', null);
    if (tok) {
      const h = tokenHash(tok);
      const s = await db.get('SELECT s.expires_at, s.created_at, s.rolle AS vis_rolle, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?', [h]);
      const now = Date.now();
      if (s && s.expires_at > now && s.active) {
        // Koordinator som har byttet rolle i denne økten: serveren behandler økten som den valgte rollen (ekteRolle beholdes).
        c.set('user', s.role === 'admin' && ROLES.includes(s.vis_rolle) && s.vis_rolle !== 'admin' ? { ...s, role: s.vis_rolle, ekte_rolle: 'admin' } : s); c.set('sess', h);
        // glidende utløp: forny når det er under halve levetiden igjen. Microsoft-innlogginger fornyes ikke: de varer
        // ENTRA_OKT_TIMER, så en som er fjernet eller sperret i Entra ID ikke beholder tilgangen i ukevis.
        if (!s.entra_oid && s.expires_at - now < SESSION_MS / 2) { await db.run('UPDATE sessions SET expires_at = ? WHERE token = ?', [now + SESSION_MS, h]); setCookie(c, tok); }
      } else if (s) await db.run('DELETE FROM sessions WHERE token = ?', [h]);
    }
    return next();
  });

  async function startSession(c, uid, ms = SESSION_MS) {
    const tok = newToken(), now = Date.now();
    await db.batch([
      ['INSERT INTO sessions(token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', [tokenHash(tok), uid, now, now + ms]],
      ['UPDATE users SET last_login = ? WHERE id = ?', [now, uid]],
      ['DELETE FROM sessions WHERE expires_at < ?', [now]], // rydd utløpte økter
    ]);
    setCookie(c, tok, ms);
  }

  // Har kontoen fått et startpassord, må personen velge eget passord før noe annet (bare /api/me/password er åpent).
  const auth = (c, next) => {
    const u = c.get('user');
    if (!u) return Promise.reject(new HttpError(401, 'Du må logge inn.', 'unauthenticated'));
    if (u.must_change && c.req.path !== '/api/me/password') return Promise.reject(new HttpError(403, 'Du må velge et nytt passord først.', 'must_change'));
    return next();
  };
  const canWrite = (c, next) => (c.get('user')?.role === 'leser' ? Promise.reject(new HttpError(403, 'Du har bare lesetilgang.', 'forbidden')) : next());
  const admin = (c, next) => (c.get('user')?.role === 'admin' ? next() : Promise.reject(new HttpError(403, 'Kun for koordinator.', 'forbidden')));
  const tooMany = (msg) => new HttpError(429, msg || 'For mange forsøk. Vent 15 minutter og prøv igjen.', 'rate_limited');
  // Nøkkel i innloggingsbegrensningen for innlogging med lenke, skjermlenke og Microsoft: én teller per lenke (eller per
  // Microsoft-forsøk), ikke én felles for hele IP-adressen. Ellers ville noen få feil (en brukt lenke som åpnes igjen, en TV med
  // gammel skjermlenke som prøver igjen hvert 5. sekund, folk uten rolle i Entra ID) stengt alle bak samme IP (NAT) ute i 15
  // minutter. Gjetting med mange ulike lenker begrenses fortsatt av grensen per IP (LOGIN_IP_MAX).
  const lenkeKey = (type, tok) => `${type}:${tokenHash(String(tok ?? '')).slice(0, 32)}`;

  /* ---------------- autentisering ---------------- */
  // login: hvilke innloggingsmåter som er slått på, så innloggingssiden viser riktige knapper.
  // Førstegangsoppsett med passord finnes ikke når bare Microsoft er slått på: da blir den første med rollen Koordinator i Entra ID koordinator.
  app.get('/api/me', async (c) => c.json({
    user: publicUser(c.get('user')),
    setupNeeded: login.passord && (await db.get('SELECT COUNT(*) n FROM users')).n === 0,
    login: { passord: login.passord, entra: !!entra },
    serverNow: Date.now(),
  }));
  const passordAv = () => new HttpError(403, 'Innlogging med passord er slått av. Bruk «Logg inn med Microsoft».', 'password_disabled');

  // Første oppstart: opprett første koordinator (kun når det ikke finnes noen brukere).
  app.post('/api/setup', async (c) => {
    if (!login.passord) throw passordAv();
    const { username, name, password } = bodyOf(c);
    const navn = cleanName(name || '');
    const err = validateUsername(username) || validatePassword(password) || (!navn ? 'Skriv inn navn.' : null);
    if (err) throw bad(err);
    const pw = await hashPassword(password);
    // Én enkelt setning, så to samtidige oppsett aldri begge lykkes.
    const r = await db.run(
      "INSERT INTO users(username, name, pw, role, active, created_at) SELECT ?, ?, ?, 'admin', 1, ? WHERE NOT EXISTS (SELECT 1 FROM users)",
      [username.trim(), navn, pw, Date.now()]);
    if (!r.changes) throw new HttpError(403, 'Oppsettet er allerede gjort.', 'forbidden');
    const u = await db.get('SELECT * FROM users WHERE username = ?', [username.trim()]);
    await logEvent(u.id, null, 'oppsett');
    await startSession(c, u.id);
    return c.json({ user: publicUser(u) });
  });

  app.post('/api/login', async (c) => {
    if (!login.passord) throw passordAv();
    const { username, password } = bodyOf(c);
    const ip = ipOf(c);
    // Samme normaliserte brukernavn brukes både i begrensningen og i oppslaget. Ellers kunne « admin», «admin » osv.
    // gitt hver sin teller for samme konto. Oppslaget er uansett uavhengig av store/små bokstaver (COLLATE NOCASE).
    const uname = typeof username === 'string' ? username.trim().toLowerCase() : '';
    if (!(await limiter.take(ip, uname))) throw tooMany();
    const u = uname ? await db.get('SELECT * FROM users WHERE username = ?', [uname]) : null;
    const ok = u ? await verifyPassword(String(password || ''), u.pw) : (await hashPassword('dummy-timing'), false);
    if (!ok || !u.active) {
      throw new HttpError(401, u && ok && !u.active ? 'Kontoen er deaktivert.' : 'Feil brukernavn eller passord.', 'bad_login');
    }
    await limiter.ok(ip, uname);
    await startSession(c, u.id);
    return c.json({ user: publicUser(u) });
  });

  // Innlogging med engangslenke/QR-kode (laget av koordinator). Tokenet brukes én gang.
  app.post('/api/login-link', async (c) => {
    if (!login.passord) throw passordAv();
    const { token } = bodyOf(c);
    const ip = ipOf(c), lk = lenkeKey('lenke', token);
    if (!(await limiter.take(ip, lk))) throw tooMany();
    const invalid = async () => new HttpError(401, 'Lenken er ugyldig, brukt eller utløpt. Be koordinatoren om en ny.', 'bad_link');
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) throw await invalid();
    // engangs: DELETE ... RETURNING gjør at to samtidige forsøk aldri begge lykkes
    const [t] = await db.all('DELETE FROM login_tokens WHERE token = ? RETURNING user_id, expires_at', [tokenHash(token)]);
    if (!t || t.expires_at < Date.now()) throw await invalid();
    const u = await db.get('SELECT * FROM users WHERE id = ?', [t.user_id]);
    if (!u || !u.active) throw new HttpError(401, 'Kontoen er deaktivert.', 'bad_link');
    if (u.entra_oid) throw await invalid(); // kontoen er koblet til Microsoft etter at lenken ble laget
    await limiter.ok(ip, lk);
    await startSession(c, u.id);
    await logEvent(u.id, null, 'innlogging med lenke');
    return c.json({ user: publicUser(u) });
  });

  app.post('/api/logout', async (c) => {
    if (c.get('sess')) {
      await db.run('DELETE FROM sessions WHERE token = ?', [c.get('sess')]);
      await hub.kickSession(c.get('sess'));
    }
    clearCookie(c);
    return c.json({ ok: true });
  });

  /* ---------------- Microsoft Entra ID ---------------- */
  if (entra) {
    const OIDC_COOKIE = secureCookie ? '__Host-epjmig_oidc' : 'epjmig_oidc';
    const oidcCookie = (c, val, maxAge) => c.header('Set-Cookie', `${OIDC_COOKIE}=${val}; ${cookieAttrs}; Max-Age=${maxAge}`, { append: true });
    // Adressen Microsoft sender personen tilbake til. Må stå som «Redirect URI» i app-registreringen.
    const redirectUri = (c) => {
      if (login.entra.publicUrl) return login.entra.publicUrl + '/api/auth/entra/callback';
      const o = new URL(c.req.url).origin;
      return (secureCookie ? o.replace(/^http:/, 'https:') : o) + '/api/auth/entra/callback';
    };
    // Feil vises på innloggingssiden (?entra=<kode>); detaljene står bare i serverloggen.
    const fail = (c, code) => { oidcCookie(c, '', 0); return c.redirect('/?entra=' + code, 302); };

    app.get('/api/auth/entra/start', (c) => {
      const { url, cookie } = entra.start(redirectUri(c));
      oidcCookie(c, cookie, 600); // 10 minutter til å logge inn hos Microsoft
      return c.redirect(url, 302);
    });

    // Tekst fra adressen kan inneholde linjeskift og kontrolltegn som lager falske linjer i loggen. Byttes ut med mellomrom og kortes ned.
    const tilLogg = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').slice(0, 200);
    app.get('/api/auth/entra/callback', async (c) => {
      const q = c.req.query();
      if (q.error) { console.warn('Entra ID:', tilLogg(q.error), tilLogg(q.error_description)); return fail(c, q.error === 'access_denied' ? 'avbrutt' : 'feil'); }
      const ip = ipOf(c), lk = lenkeKey('entra', q.state);
      if (!(await limiter.take(ip, lk))) return fail(c, 'forsok');
      let id;
      try {
        id = await entra.finish({ code: q.code, state: q.state, cookie: parseCookies(c.req.header('cookie'))[OIDC_COOKIE], redirectUri: redirectUri(c) });
      } catch (e) { console.warn('Entra ID-innlogging feilet:', tilLogg(e?.message || e)); return fail(c, 'feil'); }
      // Microsoft har bekreftet hvem personen er: forsøket teller ikke som feil, selv om personen mangler rolle eller er deaktivert.
      await limiter.ok(ip, lk);
      const role = roleFromClaims(id.roles);
      if (!role) return fail(c, 'ingen-rolle');
      const name = cleanName(id.name) || id.upn || 'Ukjent navn';
      let u = await db.get('SELECT * FROM users WHERE entra_oid = ?', [id.oid]);
      if (!u) u = await linkOrCreate(id, role, name);
      else if (u.role !== role || u.name !== name) {
        await db.run('UPDATE users SET role = ?, name = ? WHERE id = ?', [role, name, u.id]);
        if (u.role !== role) await logEvent(u.id, null, 'rolle fra Entra ID', { fra: u.role, til: role });
        u = { ...u, role, name };
        await hub.broadcast({ t: 'users', users: await userNames() });
        await hub.me(u.id);
      }
      if (!u.active) return fail(c, 'deaktivert');
      oidcCookie(c, '', 0);
      await startSession(c, u.id, login.entra.sessionMs);
      await logEvent(u.id, null, 'innlogging med Microsoft');
      return c.redirect('/', 302);
    });

    /**
     * Første Microsoft-innlogging for en person. Finnes det en konto uten Microsoft-kobling med brukernavn lik personens
     * hele e-postadressen/UPN-en (kari.nordmann@kommune.no), kobles den, slik at historikken følger med. Passordet og
     * innloggingslenkene til kontoen slutter da å virke. Ellers opprettes en ny konto. Bare hele adresser kobles: en
     * konto som heter «kari» skal ikke kunne overtas av kari@… (eller av en annen med samme navn før @).
     */
    async function linkOrCreate(id, role, name) {
      for (const cand of [id.upn, id.email].filter((x, i, a) => x && x.includes('@') && a.indexOf(x) === i)) {
        const u = await db.get('SELECT * FROM users WHERE username = ? AND entra_oid IS NULL', [cand]);
        if (!u) continue;
        const r = await db.run("UPDATE users SET entra_oid = ?, pw = '!entra', must_change = 0, role = ?, name = ? WHERE id = ? AND entra_oid IS NULL", [id.oid, role, name, u.id]);
        if (!r.changes) break; // en samtidig innlogging rakk det først
        await db.batch([['DELETE FROM login_tokens WHERE user_id = ?', [u.id]], ['DELETE FROM sessions WHERE user_id = ?', [u.id]]]);
        await hub.kick(u.id);
        await logEvent(u.id, null, 'konto koblet til Microsoft', { brukernavn: u.username, rolle: role });
        await hub.broadcast({ t: 'users', users: await userNames() });
        return db.get('SELECT * FROM users WHERE id = ?', [u.id]);
      }
      const existing = await db.get('SELECT * FROM users WHERE entra_oid = ?', [id.oid]);
      if (existing) return existing;
      const taken = async (n) => !!(await db.get('SELECT 1 FROM users WHERE username = ?', [n]));
      let base = !validateUsername(id.upn) ? id.upn : usernameFrom(name);
      if (base.length < 2) base = 'bruker';
      let username = base;
      for (let n = 2; await taken(username); n++) username = base.slice(0, 55) + n;
      try {
        await db.run("INSERT INTO users(username, name, pw, role, active, created_at, entra_oid) VALUES (?, ?, '!entra', ?, 1, ?, ?)", [username, name, role, Date.now(), id.oid]);
      } catch (e) {
        const again = await db.get('SELECT * FROM users WHERE entra_oid = ?', [id.oid]); // samtidig første innlogging
        if (again) return again;
        throw e;
      }
      const u = await db.get('SELECT * FROM users WHERE entra_oid = ?', [id.oid]);
      await logEvent(u.id, null, 'konto opprettet fra Microsoft', { brukernavn: username, rolle: role });
      await hub.broadcast({ t: 'users', users: await userNames() });
      return u;
    }
  }

  const microsoftKonto = () => conflict('Kontoen logger inn med Microsoft. Passord og rolle styres i Entra ID.');

  app.post('/api/me/password', auth, async (c) => {
    const me = c.get('user');
    if (me.entra_oid) throw microsoftKonto();
    const { current, password } = bodyOf(c);
    const lk = 'passord' + me.id, ip = ipOf(c);
    if (!(await limiter.take(ip, lk))) throw tooMany();
    if (!(await verifyPassword(String(current || ''), me.pw))) { throw bad('Nåværende passord er feil.'); }
    await limiter.ok(ip, lk);
    const err = validatePassword(password); if (err) throw bad(err);
    if (password === String(current)) throw bad('Velg et annet passord enn det du har nå.');
    await db.batch([
      ['UPDATE users SET pw = ?, must_change = 0 WHERE id = ?', [await hashPassword(password), me.id]],
      ['DELETE FROM sessions WHERE user_id = ? AND token <> ?', [me.id, c.get('sess')]], // logg ut andre enheter
    ]);
    await hub.kick(me.id, c.get('sess')); // åpne live-forbindelser fra de andre enhetene avsluttes
    return c.json({ ok: true });
  });

  /* ---------------- tilstand + live ---------------- */
  app.get('/api/state', auth, async (c) => {
    const { cfg, avd, users, brukere } = await snapshot();
    return c.json({ serverNow: Date.now(), me: publicUser(c.get('user')), config: cfg, avdelinger: avd, users, brukere, kunngjoringer: await aktiveKunngj() });
  });

  // Bytt rolle (bare koordinator, bare denne økten): se og bruk appen som medarbeider eller kun lesing. «admin» bytter tilbake.
  app.post('/api/me/rolle', auth, async (c) => {
    const me = c.get('user'), rolle = bodyOf(c).rolle;
    if ((me.ekte_rolle || me.role) !== 'admin') throw new HttpError(403, 'Kun for koordinator.', 'forbidden');
    if (!ROLES.includes(rolle)) throw bad('Ukjent rolle.');
    await db.run('UPDATE sessions SET rolle = ? WHERE token = ?', [rolle === 'admin' ? null : rolle, c.get('sess')]);
    if (rolle !== (me.role)) await logEvent(me.id, null, rolle === 'admin' ? 'tilbake til koordinator' : 'byttet rolle', { til: rolle });
    return c.json({ user: publicUser(rolle === 'admin' ? { ...me, role: 'admin', ekte_rolle: undefined } : { ...me, role: rolle, ekte_rolle: 'admin' }) });
  });
  app.get('/api/events', auth, async (c) => hub.connect({ uid: c.get('user').id, ip: ipOf(c), device: deviceOf(c.req.header('user-agent')), sess: c.get('sess'), until: c.get('user').expires_at }));

  /* ---------------- infoskjermer (egen lenke per skjerm, uten innlogging) ---------------- */
  const hashEq = (a, b) => { const x = Buffer.from(tokenHash(a), 'hex'), y = Buffer.from(tokenHash(b), 'hex'); return x.length === y.length && timingSafeEqual(x, y); };
  const tokOf = (r) => { try { return vault.dec(r.token); } catch { return ''; } }; // én ødelagt rad skal ikke felle alle skjermer
  const notFoundScreen = () => new HttpError(404, 'Skjermlenken er ugyldig eller slått av.', 'not_found');
  const touchScreen = (sid) => db.run('UPDATE screens SET last_seen = ? WHERE id = ?', [Date.now(), sid]);
  /** Slå opp skjermen fra lenken, sjekk IP og oppdater «sist sett». */
  async function screenGuard(c) {
    const ip = ipOf(c);
    const got = String(c.req.param('token') || ''), lk = lenkeKey('skjerm', got);
    if (!(await limiter.take(ip, lk))) throw tooMany('For mange forsøk. Vent litt og prøv igjen.');
    const scr = got.length >= 20 && got.length <= 100 ? (await db.all('SELECT * FROM screens ORDER BY id')).find((r) => hashEq(got, tokOf(r))) : null;
    // Feil IP gir samme svar som feil lenke, så ingen får bekreftet at lenken finnes.
    if (!scr || !ipAllowed(scr.allow, ip)) throw notFoundScreen();
    await limiter.ok(ip, lk); // vellykket oppslag nullstiller telleren, slik at skjermer som oppdaterer ofte ikke blir sperret
    c.set('screenLink', true); // Referrer-Policy: no-referrer, så lenken ikke lekker
    await touchScreen(scr.id);
    return scr;
  }
  app.get('/api/screen/:token', async (c) => {
    await screenGuard(c);
    const { cfg, avd, users, brukere } = await snapshot();
    return c.json({ serverNow: Date.now(), config: { tittel: cfg.tittel }, avdelinger: avd, users: screenUsers(users), brukere: brukere.map(screenRow) });
  });
  app.get('/api/screen/:token/events', async (c) => {
    const scr = await screenGuard(c);
    return hub.connect({ screen: true, sid: scr.id, ip: ipOf(c), device: deviceOf(c.req.header('user-agent')) });
  });

  // Administrasjon (kun koordinator)
  const screenOut = (r, presence) => {
    const conns = presence.screens[r.id] || [];
    return { id: r.id, name: r.name, token: vault.dec(r.token), allow: r.allow ? r.allow.split(',') : [], created_at: r.created_at, last_seen: conns.length ? Date.now() : r.last_seen, online: conns.length > 0, conns };
  };
  const screenName = (v) => {
    const n = String(v ?? '').trim().replace(/\s+/g, ' ');
    if (!n) throw bad('Skriv inn et navn på skjermen.');
    if (n.length > 40) throw bad('Navnet kan være maks 40 tegn.');
    return n;
  };
  const screenById = async (id) => { const r = await db.get('SELECT * FROM screens WHERE id = ?', [Number(id)]); if (!r) throw new HttpError(404, 'Fant ikke skjermen.', 'not_found'); return r; };
  const screenJson = async (c, id) => c.json({ screen: screenOut(await screenById(id), await hub.presence()) });
  app.get('/api/screens', auth, admin, async (c) => {
    const [rows, presence] = await Promise.all([db.all('SELECT * FROM screens ORDER BY id'), hub.presence()]);
    return c.json({ screens: rows.map((r) => screenOut(r, presence)) });
  });
  app.post('/api/screens', auth, admin, async (c) => {
    const name = screenName(bodyOf(c).name);
    if ((await db.get('SELECT COUNT(*) n FROM screens')).n >= 30) throw conflict('Maks 30 skjermer.');
    const { id } = await db.get('INSERT INTO screens(name, token, created_at) VALUES (?, ?, ?) RETURNING id', [name, vault.enc(newToken()), Date.now()]);
    await logEvent(c.get('user').id, null, 'infoskjerm opprettet', { id, name });
    return screenJson(c, id);
  });
  // Må ligge før /:id
  app.post('/api/screens/refresh', auth, admin, async (c) => c.json({ sent: await hub.refresh(null) }));
  app.patch('/api/screens/:id', auth, admin, async (c) => {
    const r = await screenById(c.req.param('id'));
    const body = bodyOf(c);
    if (body.name === undefined && body.allow === undefined) throw bad('Ingenting å endre.');
    if (body.name !== undefined) await db.run('UPDATE screens SET name = ? WHERE id = ?', [screenName(body.name), r.id]);
    if (body.allow !== undefined) {
      const list = parseAllow(Array.isArray(body.allow) ? body.allow.join(',') : body.allow).join(',');
      await db.run('UPDATE screens SET allow = ? WHERE id = ?', [list, r.id]);
      await hub.dropDisallowed(r.id, list);
      await logEvent(c.get('user').id, null, 'infoskjerm IP-begrensning endret', { id: r.id, name: r.name, allow: list });
    }
    return screenJson(c, r.id);
  });
  app.post('/api/screens/:id/refresh', auth, admin, async (c) => c.json({ sent: await hub.refresh((await screenById(c.req.param('id'))).id) }));
  app.post('/api/screens/:id/rotate', auth, admin, async (c) => {
    const r = await screenById(c.req.param('id'));
    await db.run('UPDATE screens SET token = ? WHERE id = ?', [vault.enc(newToken()), r.id]);
    await hub.closeScreens(r.id); // gammel lenke slutter å virke med en gang
    await logEvent(c.get('user').id, null, 'infoskjerm fikk ny lenke', { id: r.id, name: r.name });
    return screenJson(c, r.id);
  });
  app.delete('/api/screens/:id', auth, admin, async (c) => {
    const r = await screenById(c.req.param('id'));
    await db.run('DELETE FROM screens WHERE id = ?', [r.id]);
    await hub.closeScreens(r.id);
    await logEvent(c.get('user').id, null, 'infoskjerm slettet', { id: r.id, name: r.name });
    return c.json({ ok: true });
  });

  /* ---------------- migrering ---------------- */
  const loadRow = async (id) => {
    const r = await getRow(Number(id));
    if (!r) throw new HttpError(404, 'Fant ikke brukeren.', 'not_found');
    return r;
  };
  const claimedByOther = (r, uid, now) => r.claim_by && r.claim_by !== uid && r.claim_until > now;
  /** Når reservasjonen til uid startet: beholdes hvis uid allerede har en aktiv reservasjon på raden, ellers nå. */
  const claimStart = (r, uid, now) => (r.claim_by === uid && r.claim_until > now && r.claim_at ? r.claim_at : now);

  /**
   * Les raden, la fn avgjøre hva som skal skje (og kaste 404/409 ved brudd på reglene), og skriv med «compare-and-set»:
   * oppdateringen gjelder bare hvis raden ikke er endret siden den ble lest. Ved samtidig endring leses raden på nytt og
   * reglene sjekkes igjen. Dette erstatter transaksjonene, siden D1 ikke har interaktive transaksjoner.
   * fn(r, now) → { set: 'kol = ?, …', args: [...], after?: async () => void }
   */
  async function mutateRow(id, fn) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const r = await loadRow(id);
      // updated_at er radens versjon i compare-and-set. Den må alltid øke, også når to endringer kommer i samme millisekund,
      // ellers kunne den andre overskrive avkrysninger eller notat fra den første uten å oppdage det.
      const now = Math.max(Date.now(), (r.updated_at || 0) + 1);
      const m = await fn(r, now);
      // RETURNING gir raden slik denne endringen lagret den. En ny lesing etterpå kunne ha sett en senere, samtidig endring.
      const [saved] = await db.all(
        `UPDATE brukere SET ${m.set} WHERE id = ? AND status = ? AND claim_by IS ? AND claim_until = ? AND updated_at = ? RETURNING *`,
        [...m.args, r.id, r.status, r.claim_by, r.claim_until, r.updated_at]);
      if (saved) { await m.after?.(); return saved; }
    }
    throw conflict('Brukeren ble endret samtidig av noen andre. Prøv igjen.');
  }
  /** Slipp alle andre aktive reservasjoner brukeren har (én bruker om gangen). Returnerer id-ene som ble sluppet. */
  // Den nyeste reservasjonen (claim_at, ved lik tid: høyest id) beholdes, uansett hvem som kaller. Henter samme bruker to
  // samtidig, ser det siste av kallene begge reservasjonene og slipper den eldste, så brukeren sitter igjen med én.
  // (Kalles alltid rett etter at den nye reservasjonen er lagret.)
  async function releaseOthers(uid, now) {
    const rows = await db.all(`UPDATE brukere SET claim_by = NULL, claim_until = 0, claim_at = 0, updated_at = MAX(updated_at + 1, ?)
      WHERE claim_by = ? AND status = 'ny' AND claim_until > ?
        AND id <> (SELECT id FROM brukere WHERE claim_by = ? AND status = 'ny' AND claim_until > ? ORDER BY claim_at DESC, id DESC LIMIT 1)
      RETURNING id`, [now, uid, now, uid, now]);
    return rows.map((r) => r.id);
  }
  /**
   * Velg-og-reserver i én setning (claim). I SQLite og D1 kjøres setningene etter hverandre, så den lykkes alltid når noe er ledig.
   * I PostgreSQL kan to samtidige setninger velge samme rad; den som kommer sist finner den opptatt og får ingen rad.
   * Da prøves det igjen så lenge det fortsatt finnes en ledig (ledig() gir en rad).
   */
  async function tryClaim(claim, ledig) {
    for (let i = 0; i < 20; i++) {
      const [row] = await claim();
      if (row) return row;
      if (!(await ledig())) return null;
    }
    return null;
  }
  const rowJson = async (c, row) => { await pushRows([row.id]); return c.json({ bruker: rowOut(row) }); };

  app.post('/api/next', auth, canWrite, async (c) => {
    const uid = c.get('user').id, body = bodyOf(c);
    const avd = body.avd == null || body.avd === '*' ? null : Number(body.avd);
    const exclude = body.exclude == null ? null : Number(body.exclude);
    const now = Date.now();
    const scope = avd == null ? '' : ' AND avd_id = ?';
    const args = avd == null ? [] : [avd];
    // Har jeg allerede en aktiv reservasjon i utvalget? Fortsett på den. Fra køen «Delvise» gjelder det bare en reservasjon som
    // selv ble gjenåpnet (fra delvis). En vanlig ny reservasjon, f.eks. den som hentes i bakgrunnen etter «Ferdig», skal ikke
    // stå i veien: da hentes en delvis, og den nye slippes av releaseOthers under.
    const fraDelvis = body.status === 'delvis'
      ? " AND EXISTS (SELECT 1 FROM logg WHERE logg.bruker_id = brukere.id AND logg.user_id = brukere.claim_by AND logg.handling = 'gjenåpnet' AND logg.at >= brukere.claim_at)" : '';
    const mine = await db.get(`SELECT * FROM brukere WHERE status = 'ny' AND claim_by = ? AND claim_until > ?${scope}${exclude != null ? ' AND id <> ?' : ''}${fraDelvis} ORDER BY rad LIMIT 1`,
      [uid, now, ...args, ...(exclude != null ? [exclude] : [])]);
    if (mine) return c.json({ bruker: rowOut(mine), busy: false });
    // «Delvis ferdige»: hent den som ble delvis ferdig for lengst tid siden og åpne den på nytt for meg, i én setning.
    // En annen som tar samme rad samtidig finner at den ikke lenger er «delvis», og får neste (eller ingen).
    if (body.status === 'delvis') {
      const ex = exclude != null ? [exclude] : [];
      const ledig = `SELECT id FROM brukere WHERE status = 'delvis'${scope}${exclude != null ? ' AND id <> ?' : ''}`;
      const pick = await tryClaim(() => db.all(
        `UPDATE brukere SET status = 'ny', done_by = NULL, done_at = 0, claim_by = ?, claim_until = ?, claim_at = ?, updated_at = MAX(updated_at + 1, ?)
         WHERE id = (${ledig} ORDER BY done_at, rad LIMIT 1) AND status = 'delvis' RETURNING *`,
        [uid, now + CLAIM_MS, now, now, ...args, ...ex]), () => db.get(`${ledig} LIMIT 1`, [...args, ...ex]));
      if (!pick) {
        const any = (await db.get(`SELECT COUNT(*) n FROM brukere WHERE status = 'delvis'${scope}${exclude != null ? ' AND id <> ?' : ''}`, [...args, ...ex])).n;
        return c.json({ bruker: null, busy: any > 0 });
      }
      const released = await releaseOthers(uid, now);
      await logEvent(uid, pick.id, 'gjenåpnet', { fra: 'delvis' });
      await pushRows([...released, pick.id]);
      return c.json({ bruker: rowOut(pick), busy: false });
    }
    // Velg og reserver første ledige i én setning, så to medarbeidere aldri får samme bruker.
    const ex = exclude != null ? [exclude] : [];
    const ledig = `SELECT id FROM brukere WHERE status = 'ny' AND (claim_by IS NULL OR claim_until <= ?)${scope}${exclude != null ? ' AND id <> ?' : ''}`;
    const got = await tryClaim(() => db.all(
      `UPDATE brukere SET claim_by = ?, claim_until = ?, claim_at = ?, updated_at = MAX(updated_at + 1, ?)
       WHERE id = (${ledig} ORDER BY rad LIMIT 1)
         AND status = 'ny' AND (claim_by IS NULL OR claim_until <= ?) RETURNING *`,
      [uid, now + CLAIM_MS, now, now, now, ...args, ...ex, now]), () => db.get(`${ledig} LIMIT 1`, [now, ...args, ...ex]));
    if (!got) {
      const any = (await db.get(`SELECT COUNT(*) n FROM brukere WHERE status = 'ny'${scope}`, args)).n;
      return c.json({ bruker: null, busy: any > 0 });
    }
    const released = await releaseOthers(uid, now);
    await logEvent(uid, got.id, 'reservert');
    await pushRows([...released, got.id]);
    return c.json({ bruker: rowOut(got), busy: false });
  });

  app.post('/api/brukere/:id/claim', auth, canWrite, async (c) => {
    const uid = c.get('user').id, force = !!bodyOf(c).force;
    const changed = [];
    const row = await mutateRow(c.req.param('id'), (r, now) => {
      const other = claimedByOther(r, uid, now);
      if (!force) {
        if (r.status !== 'ny') throw conflict('Brukeren er allerede behandlet.');
        if (other) throw conflict('Noen andre jobber med denne brukeren.');
      }
      const reopen = r.status !== 'ny';
      return {
        set: reopen ? "status = 'ny', done_by = NULL, done_at = 0, kvittert_by = NULL, kvittert_at = 0, kvittert_notat = NULL, claim_by = ?, claim_until = ?, claim_at = ?, updated_at = ?" : 'claim_by = ?, claim_until = ?, claim_at = ?, updated_at = ?',
        args: [uid, now + CLAIM_MS, reopen ? now : claimStart(r, uid, now), now],
        after: async () => {
          changed.push(...await releaseOthers(uid, now));
          if (reopen) await logEvent(uid, r.id, 'gjenåpnet', { fra: r.status });
          else await logEvent(uid, r.id, other ? 'overtatt' : 'reservert', other ? { fra: r.claim_by } : null);
        },
      };
    });
    await pushRows(changed);
    return rowJson(c, row);
  });

  // Lagre avkrysninger / notat underveis
  app.patch('/api/brukere/:id', auth, canWrite, async (c) => {
    const me = c.get('user'), uid = me.id, body = bodyOf(c);
    const items = (await config()).sjekkliste;
    const row = await mutateRow(c.req.param('id'), (r, now) => {
      if (claimedByOther(r, uid, now)) throw conflict('Noen andre har overtatt denne brukeren.');
      if (r.status !== 'ny' && me.role !== 'admin') throw conflict('Brukeren er allerede markert som behandlet.');
      const before = parseSjekk(r);
      const { sjekk, av } = applySjekk(body.sjekk, before, parseSjekkAv(r), items, uid);
      const notat = typeof body.notat === 'string' ? vault.enc(body.notat.slice(0, 5000)) : r.notat;
      const ext = r.status === 'ny' ? { by: uid, until: now + CLAIM_MS, at: claimStart(r, uid, now) } : { by: r.claim_by, until: r.claim_until, at: r.claim_at };
      return {
        set: 'sjekk = ?, sjekk_av = ?, notat = ?, claim_by = ?, claim_until = ?, claim_at = ?, updated_at = ?',
        args: [JSON.stringify(sjekk), JSON.stringify(av), notat, ext.by, ext.until, ext.at, now],
        // Revisjonslogg: hvem endret hva. Notatets innhold logges ikke her, bare at det ble endret.
        after: async () => {
          for (const k of Object.keys(sjekk)) if (ckVal(before[k]) !== sjekk[k]) await logEvent(uid, r.id, 'sjekkliste endret', { punkt: k, på: sjekk[k] });
          if (typeof body.notat === 'string' && vault.dec(r.notat) !== body.notat.slice(0, 5000)) {
            // Notatet lagres mens man skriver. Slå sammen rask etterfølgende endringer fra samme person til én linje.
            const last = await db.get('SELECT id, user_id, handling, at FROM logg WHERE bruker_id = ? ORDER BY id DESC LIMIT 1', [r.id]);
            if (last && last.handling === 'notat endret' && last.user_id === uid && now - last.at < 5 * 60 * 1000) await db.run('UPDATE logg SET at = ? WHERE id = ?', [now, last.id]);
            else await logEvent(uid, r.id, 'notat endret');
          }
        },
      };
    });
    return rowJson(c, row);
  });

  app.post('/api/brukere/:id/finish', auth, canWrite, async (c) => {
    const uid = c.get('user').id, body = bodyOf(c);
    const status = body.status;
    if (status !== 'ferdig' && status !== 'avvik' && status !== 'delvis') throw bad('Ugyldig status.');
    const notat = typeof body.notat === 'string' ? body.notat.slice(0, 5000) : '';
    if (status === 'avvik' && !notat.trim()) throw bad('Skriv et notat om hva avviket gjelder.');
    const items = (await config()).sjekkliste;
    const row = await mutateRow(c.req.param('id'), (r, now) => {
      if (claimedByOther(r, uid, now)) throw conflict('Noen andre har overtatt denne brukeren.');
      if (r.status !== 'ny') throw conflict('Brukeren er allerede markert som behandlet.');
      // Bare den som har reservert brukeren kan ferdigstille den (ikke en ledig rad).
      if (!(r.claim_by === uid && r.claim_until > now)) throw conflict('Reservasjonen din har utløpt, eller brukeren er ikke reservert av deg. Forleng reservasjonen og prøv igjen.');
      // Felt som ikke sendes beholdes. Avkrysninger slås sammen med de eksisterende.
      const { sjekk, av } = applySjekk(body.sjekk, parseSjekk(r), parseSjekkAv(r), items, uid);
      // «Ferdig» krever at alle punkter er kvittert. Det som ikke kan fylles ut nå, markeres «Delvis ferdig».
      // «Ikke aktuelt» teller som kvittert.
      if (status === 'ferdig' && !items.every((i) => sjekk[i.id])) throw bad('Alle punkter må være kvittert eller markert «Ikke aktuelt» for å markere som ferdig. Bruk «Delvis ferdig» hvis noe ikke kan fylles ut nå.');
      const notatFinal = typeof body.notat === 'string' ? vault.enc(notat) : r.notat;
      // Behandlingstid: denne økten (fra reservasjonen startet) legges til tidligere økter. Ukjent start gir ingen ny tid.
      const tid = r.claim_at > 0 ? (r.tid_ms || 0) + Math.max(0, now - r.claim_at) : r.tid_ms;
      // «Ferdig likevel» etter spørsmålet «Er dette et avvik?» logges, så det kan følges opp i ettertid.
      const detaljer = status === 'avvik' ? { notat } : status === 'ferdig' && body.ikkeAvvik === true && notat.trim() ? { ikkeAvvik: true } : null;
      return {
        set: 'status = ?, sjekk = ?, sjekk_av = ?, notat = ?, done_by = ?, done_at = ?, kvittert_by = NULL, kvittert_at = 0, kvittert_notat = NULL, claim_by = NULL, claim_until = 0, claim_at = 0, tid_ms = ?, updated_at = ?',
        args: [status, JSON.stringify(sjekk), JSON.stringify(av), notatFinal, uid, now, tid ?? null, now],
        after: () => logEvent(uid, r.id, status, detaljer),
      };
    });
    return rowJson(c, row);
  });

  // Legg tilbake i køen. Koordinatoren kan også frigjøre en reservasjon som tilhører en annen (f.eks. en som er blitt stående lenge).
  app.post('/api/brukere/:id/release', auth, canWrite, async (c) => {
    const me = c.get('user'), uid = me.id;
    let freed = null;
    const row = await mutateRow(c.req.param('id'), (r, now) => {
      if (r.status !== 'ny') throw conflict('Brukeren er allerede behandlet.');
      const other = claimedByOther(r, uid, now);
      if (other && me.role !== 'admin') throw conflict('Reservasjonen tilhører en annen.');
      return {
        set: 'claim_by = NULL, claim_until = 0, claim_at = 0, updated_at = ?', args: [now],
        after: async () => {
          if (other) { freed = r.claim_by; await logEvent(uid, r.id, 'frigjort', { fra: r.claim_by, siden: r.claim_at || null }); }
          else await logEvent(uid, r.id, 'lagt tilbake');
        },
      };
    });
    // Medarbeideren som hadde brukeren, får beskjed og slutter å lagre på den (ellers ville neste lagring reservert den igjen).
    if (freed) await hub.broadcast({ t: 'freed', id: row.id, uid: freed });
    return rowJson(c, row);
  });

  app.post('/api/brukere/:id/extend', auth, canWrite, async (c) => {
    const uid = c.get('user').id;
    const row = await mutateRow(c.req.param('id'), (r, now) => {
      if (r.status !== 'ny') throw conflict('Brukeren er allerede behandlet.');
      if (claimedByOther(r, uid, now)) throw conflict('Noen andre har overtatt denne brukeren.');
      return { set: 'claim_by = ?, claim_until = ?, claim_at = ?, updated_at = ?', args: [uid, now + CLAIM_MS, claimStart(r, uid, now), now] };
    });
    return rowJson(c, row);
  });

  // Gjenåpne (fra avviksliste) – legges tilbake i køen
  app.post('/api/brukere/:id/reopen', auth, canWrite, async (c) => {
    const uid = c.get('user').id;
    const row = await mutateRow(c.req.param('id'), (r, now) => {
      // Gjenåpning skal ikke ta fra en som jobber med brukeren akkurat nå.
      if (claimedByOther(r, uid, now)) throw conflict('Noen andre jobber med denne brukeren.');
      return {
        set: "status = 'ny', done_by = NULL, done_at = 0, kvittert_by = NULL, kvittert_at = 0, kvittert_notat = NULL, claim_by = NULL, claim_until = 0, claim_at = 0, updated_at = ?", args: [now],
        after: () => logEvent(uid, r.id, 'gjenåpnet', { fra: r.status }),
      };
    });
    return rowJson(c, row);
  });

  // Kvitter ut et avvik (koordinator): avviket er sett på og fulgt opp. Valgfri kommentar om hva som ble gjort.
  // Brukeren blir stående som avvik, men regnes ikke lenger som åpent. Kan angres med DELETE.
  app.post('/api/brukere/:id/kvitter', auth, admin, async (c) => {
    const uid = c.get('user').id, body = bodyOf(c);
    const kommentar = typeof body.notat === 'string' ? body.notat.replace(/\r\n?/g, '\n').trim().slice(0, 1000) : '';
    const row = await mutateRow(c.req.param('id'), (r, now) => {
      if (r.status !== 'avvik') throw conflict('Brukeren har ikke et avvik som kan kvitteres ut.');
      if (r.kvittert_at > 0) throw conflict('Avviket er allerede kvittert ut.');
      return {
        set: 'kvittert_by = ?, kvittert_at = ?, kvittert_notat = ?, updated_at = ?', args: [uid, now, kommentar ? vault.enc(kommentar) : null, now],
        after: () => logEvent(uid, r.id, 'avvik kvittert', kommentar ? { notat: kommentar } : null),
      };
    });
    return rowJson(c, row);
  });
  app.delete('/api/brukere/:id/kvitter', auth, admin, async (c) => {
    const uid = c.get('user').id;
    const row = await mutateRow(c.req.param('id'), (r, now) => {
      if (r.status !== 'avvik' || !(r.kvittert_at > 0)) throw conflict('Avviket er ikke kvittert ut.');
      return {
        set: 'kvittert_by = NULL, kvittert_at = 0, kvittert_notat = NULL, updated_at = ?', args: [now],
        after: () => logEvent(uid, r.id, 'avvik åpnet igjen', { kvittertAv: r.kvittert_by, kvittertAt: r.kvittert_at }),
      };
    });
    return rowJson(c, row);
  });

  const decLog = (v) => { try { return v ? JSON.parse(vault.dec(v)) : null; } catch { return { feil: 'Kunne ikke dekrypteres' }; } };
  const logOut = (r) => ({ at: r.at, userId: r.user_id, handling: r.handling, detaljer: decLog(r.detaljer) });
  app.get('/api/brukere/:id/logg', auth, async (c) => {
    const rows = await db.all('SELECT at, user_id, handling, detaljer FROM logg WHERE epj_id = (SELECT epj_id FROM brukere WHERE id = ?) ORDER BY at DESC, id DESC LIMIT 100', [Number(c.req.param('id'))]);
    return c.json({ logg: rows.map(logOut) });
  });

  // Logg med sidetall. where/args bygges av kallerne; EPJ-ID søkes som prefiks, og % og _ er ikke jokertegn.
  const LOGG_SIDE = 25;
  async function loggSide(c, where, args) {
    const epj = String(c.req.query('epj') ?? '').trim().slice(0, 20); // D1 tillater maks 50 byte i LIKE-mønster
    if (epj) { where.push("l.epj_id LIKE ? ESCAPE '\\'"); args.push(epj.replace(/[\\%_]/g, (ch) => '\\' + ch) + '%'); }
    const sideQ = c.req.query('side');
    const side = sideQ === undefined ? 1 : Number(sideQ);
    if (!Number.isInteger(side) || side < 1 || side > 1e6) throw bad('Ugyldig side.');
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = (await db.get(`SELECT COUNT(*) n FROM logg l ${w}`, args)).n;
    const sider = Math.max(1, Math.ceil(total / LOGG_SIDE));
    const page = Math.min(side, sider); // for høyt sidetall gir siste side
    const rows = await db.all(`SELECT l.id, l.at, l.user_id, l.epj_id, l.handling, l.detaljer FROM logg l ${w} ORDER BY l.id DESC LIMIT ? OFFSET ?`, [...args, LOGG_SIDE, (page - 1) * LOGG_SIDE]);
    return { total, side: page, sider, logg: rows.map((r) => ({ id: r.id, epjId: r.epj_id, ...logOut(r) })) };
  }

  // Min egen historikk: hva jeg selv har gjort med hvilke EPJ-ID-er. Nyeste først.
  app.get('/api/me/logg', auth, async (c) => c.json(await loggSide(c, ['l.user_id = ?', 'l.epj_id IS NOT NULL'], [c.get('user').id])));

  // Revisjonslogg for koordinator: hvem har gjort hva med en gammel EPJ-ID. Nyeste først.
  app.get('/api/logg', auth, admin, async (c) => {
    const where = [], args = [];
    if (c.req.query('alle') !== '1') where.push('(l.epj_id IS NOT NULL OR l.bruker_id IS NOT NULL)');
    if (c.req.query('user')) { const u = Number(c.req.query('user')); if (!Number.isInteger(u)) throw bad('Ugyldig medarbeider.'); where.push('l.user_id = ?'); args.push(u); }
    return c.json(await loggSide(c, where, args));
  });

  /* ---------------- admin: oppsett, import, eksport ---------------- */
  app.put('/api/config', auth, admin, async (c) => {
    const { tittel, sjekkliste } = bodyOf(c);
    if (typeof tittel !== 'string' || tittel.length > 200) throw bad('Ugyldig tittel.');
    if (!Array.isArray(sjekkliste) || sjekkliste.length > 50) throw bad('Ugyldig sjekkliste.');
    const list = [];
    const ids = new Set();
    for (const it of sjekkliste) {
      const id = String(it?.id || ''), tekst = String(it?.tekst || '').trim().slice(0, 300);
      if (!CHECK_ID.test(id) || ids.has(id)) throw bad('Ugyldig sjekkpunkt-ID.');
      if (!tekst) continue;
      // info: instruksjon som vises bak «i»-ikonet ved punktet (valgfri, ren tekst)
      const info = typeof it.info === 'string' ? it.info.replace(/\r\n?/g, '\n').trim().slice(0, 2000) : '';
      const bilder = Array.isArray(it.bilder) ? [...new Set(it.bilder.filter((b) => typeof b === 'string' && BILDE_ID.test(b)))].slice(0, MAX_BILDER_PER_PUNKT) : [];
      ids.add(id); list.push({ id, tekst, ...(it.annen === true ? { annen: true } : {}), ...(info ? { info } : {}), ...(bilder.length ? { bilder } : {}) });
    }
    // Bare bilder som finnes beholdes. Bilder ingen punkter bruker, slettes (med en times frist for opplastinger i et ulagret utkast).
    const finnes = new Set((await db.all('SELECT id FROM bilder')).map((b) => b.id));
    for (const it of list) if (it.bilder) { it.bilder = it.bilder.filter((b) => finnes.has(b)); if (!it.bilder.length) delete it.bilder; }
    const brukt = new Set([...list.flatMap((it) => it.bilder || []), ...(await hjelpBilder())]);
    const ubrukte = [...finnes].filter((b) => !brukt.has(b));
    const upsert = 'INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value';
    await db.batch([[upsert, ['tittel', JSON.stringify(tittel.trim())]], [upsert, ['sjekkliste', JSON.stringify(list)]],
      ...ubrukte.map((b) => ['DELETE FROM bilder WHERE id = ? AND created_at < ?', [b, Date.now() - 3600e3]])]);
    await logEvent(c.get('user').id, null, 'oppsett endret');
    const cfg = await config();
    await hub.broadcast({ t: 'config', config: cfg });
    return c.json({ config: cfg });
  });

  // Bilder til instruksjonene. Opplasting: koordinator. Visning: alle innloggede (de vises i migreringsvisningen).
  app.post('/api/bilder', auth, admin, async (c) => {
    const data = bodyOf(c).data;
    if (typeof data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw bad('Ugyldig bilde.');
    const buf = Buffer.from(data, 'base64');
    if (!buf.length || buf.length > MAX_BILDE) throw bad(`Bildet er for stort (maks ${Math.round(MAX_BILDE / 1024)} kB).`);
    const type = imageType(buf);
    if (!type) throw bad('Bare PNG, JPEG og WebP er tillatt.');
    if ((await db.get('SELECT COUNT(*) n FROM bilder')).n >= MAX_BILDER) throw bad(`Det er allerede ${MAX_BILDER} bilder. Fjern noen først.`);
    const id = newToken().replace(/[^A-Za-z0-9]/g, '').slice(0, 24);
    await db.run('INSERT INTO bilder(id, type, data, size, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)', [id, type, buf.toString('base64'), buf.length, Date.now(), c.get('user').id]);
    await logEvent(c.get('user').id, null, 'bilde lastet opp', { id, type, kb: Math.round(buf.length / 1024) });
    return c.json({ id });
  });
  app.get('/api/bilder/:id', auth, async (c) => {
    const id = c.req.param('id');
    const b = BILDE_ID.test(id) ? await db.get('SELECT type, data FROM bilder WHERE id = ?', [id]) : null;
    if (!b) throw new HttpError(404, 'Fant ikke bildet.', 'not_found');
    return c.body(Buffer.from(b.data, 'base64'), 200, {
      'Content-Type': b.type, 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline',
      'Cache-Control': 'private, max-age=86400', 'Cross-Origin-Resource-Policy': 'same-origin',
    });
  });

  /* ---------------- hjelp (knappen «?», tilpasset rollen) ---------------- */
  // Én tekst (og opptil fire bilder) per rolle, lagret i settings som «hjelp:<rolle>». Mangler den, gjelder standardteksten
  // (DEFAULT_HJELP). Teksten er ren tekst med enkel formatering («## » overskrift, «- » punkt); klienten escaper den.
  const hjelpFor = async (rolle) => {
    const h = await getSetting(`hjelp:${rolle}`, null);
    return h && typeof h.tekst === 'string'
      ? { rolle, tekst: h.tekst, bilder: Array.isArray(h.bilder) ? h.bilder : [], standard: false, endret: h.endret ?? null, endretAv: h.av ?? null }
      : { rolle, tekst: DEFAULT_HJELP[rolle] || '', bilder: [], standard: true, endret: null, endretAv: null };
  };
  /** Bilder som brukes i hjelpetekstene (skal ikke ryddes bort når oppsettet lagres). */
  async function hjelpBilder() { return (await Promise.all(ROLES.map(hjelpFor))).flatMap((h) => h.bilder); }
  const rolleParam = (c) => { const r = c.req.param('rolle'); if (!ROLES.includes(r)) throw new HttpError(404, 'Ukjent rolle.', 'not_found'); return r; };
  // Min egen hjelp. Koordinator kan se en annen rolles hjelp med ?rolle= (forhåndsvisning).
  app.get('/api/hjelp', auth, async (c) => {
    const me = c.get('user'), q = c.req.query('rolle');
    // Medarbeiderhjelpen (hjelp for migrering) kan alle innloggede se; andre roller bare koordinator.
    if (q && q !== me.role && q !== 'medarbeider') { if (me.role !== 'admin') throw new HttpError(403, 'Kun for koordinator.', 'forbidden'); if (!ROLES.includes(q)) throw bad('Ukjent rolle.'); }
    return c.json({ hjelp: await hjelpFor(q || me.role) });
  });
  app.get('/api/hjelp/alle', auth, admin, async (c) => c.json({ hjelp: await Promise.all(ROLES.map(hjelpFor)) }));
  app.put('/api/hjelp/:rolle', auth, admin, async (c) => {
    const rolle = rolleParam(c), b = bodyOf(c);
    const tekst = typeof b.tekst === 'string' ? b.tekst.replace(/\r\n?/g, '\n').trim() : null;
    if (tekst === null) throw bad('Mangler tekst.');
    if (tekst.length > MAX_HJELP_TEKST) throw bad(`Teksten kan være maks ${MAX_HJELP_TEKST} tegn.`);
    if (b.bilder != null && !Array.isArray(b.bilder)) throw bad('Ugyldige bilder.');
    const finnes = new Set((await db.all('SELECT id FROM bilder')).map((x) => x.id));
    const bilder = [...new Set((b.bilder || []).filter((x) => typeof x === 'string' && BILDE_ID.test(x) && finnes.has(x)))].slice(0, MAX_BILDER_PER_PUNKT);
    if (!tekst && !bilder.length) throw bad('Skriv inn en tekst, eller tilbakestill til standard.');
    await db.run('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [`hjelp:${rolle}`, JSON.stringify({ tekst, bilder, endret: Date.now(), av: c.get('user').name })]);
    await logEvent(c.get('user').id, null, 'hjelpetekst endret', { rolle, bilder: bilder.length });
    return c.json({ hjelp: await hjelpFor(rolle) });
  });
  // Tilbakestill til standardteksten. Bildene som ble brukt, ryddes bort neste gang oppsettet lagres.
  app.delete('/api/hjelp/:rolle', auth, admin, async (c) => {
    const rolle = rolleParam(c);
    await db.run('DELETE FROM settings WHERE key = ?', [`hjelp:${rolle}`]);
    await logEvent(c.get('user').id, null, 'hjelpetekst tilbakestilt', { rolle });
    return c.json({ hjelp: await hjelpFor(rolle) });
  });

  /* ---------------- kunngjøringer (banner på migreringssiden) ---------------- */
  // Koordinator legger inn, endrer og sletter. Alle innloggede får de aktive i /api/state og live via SSE (ikke infoskjermene).
  // Teksten er ren tekst; klienten escaper den. Utløpte kunngjøringer sendes ikke ut, og klienten skjuler dem selv når tiden går ut.
  const kunngjOut = (r) => ({ id: r.id, tekst: r.tekst, niva: r.niva, aktiv: !!r.aktiv, til: r.til ?? null, opprettet: r.created_at, v: r.updated_at });
  const aktiveKunngj = async () => (await db.all('SELECT * FROM kunngjoringer WHERE aktiv = 1 AND (til IS NULL OR til > ?) ORDER BY id DESC', [Date.now()])).map(kunngjOut);
  const pushKunngj = async () => hub.broadcast({ t: 'kunngjoringer', list: await aktiveKunngj() });
  const kunngjById = async (id) => { const r = await db.get('SELECT * FROM kunngjoringer WHERE id = ?', [Number(id) || 0]); if (!r) throw new HttpError(404, 'Fant ikke kunngjøringen.', 'not_found'); return r; };
  /** Les og kontroller feltene. partial: bare feltene som er med (PATCH). */
  function kunngjFelt(b, partial) {
    const f = {};
    if (!partial || 'tekst' in b) {
      const t = typeof b.tekst === 'string' ? b.tekst.replace(/\r\n?/g, '\n').trim() : '';
      if (!t) throw bad('Skriv inn en tekst.');
      if (t.length > MAX_KUNNGJ_TEKST) throw bad(`Teksten kan være maks ${MAX_KUNNGJ_TEKST} tegn.`);
      f.tekst = t;
    }
    if (!partial || 'niva' in b) {
      const n = b.niva ?? 'info';
      if (!NIVAER.includes(n)) throw bad('Ugyldig nivå.');
      f.niva = n;
    }
    if (!partial || 'aktiv' in b) {
      if (b.aktiv != null && typeof b.aktiv !== 'boolean') throw bad('Ugyldig verdi for aktiv.');
      f.aktiv = b.aktiv === false ? 0 : 1;
    }
    if (!partial || 'til' in b) {
      const til = b.til ?? null;
      if (til !== null && (!Number.isSafeInteger(til) || til <= Date.now() || til > Date.now() + 366 * 86400e3)) throw bad('Utløpstiden må være i framtiden (innen ett år).');
      f.til = til;
    }
    return f;
  }
  app.get('/api/kunngjoringer', auth, admin, async (c) => c.json({ kunngjoringer: (await db.all('SELECT * FROM kunngjoringer ORDER BY id DESC')).map(kunngjOut) }));
  app.post('/api/kunngjoringer', auth, admin, async (c) => {
    const f = kunngjFelt(bodyOf(c), false);
    if ((await db.get('SELECT COUNT(*) n FROM kunngjoringer')).n >= MAX_KUNNGJ) throw bad(`Det er allerede ${MAX_KUNNGJ} kunngjøringer. Slett noen først.`);
    const now = Date.now();
    const r = await db.get('INSERT INTO kunngjoringer(tekst, niva, aktiv, til, created_at, created_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *', [f.tekst, f.niva, f.aktiv, f.til, now, c.get('user').id, now]);
    await logEvent(c.get('user').id, null, 'kunngjøring lagt til', { id: r.id, niva: r.niva });
    await pushKunngj();
    return c.json({ kunngjoring: kunngjOut(r) });
  });
  app.patch('/api/kunngjoringer/:id', auth, admin, async (c) => {
    const r = await kunngjById(c.req.param('id'));
    const f = kunngjFelt(bodyOf(c), true);
    const cols = Object.keys(f);
    if (!cols.length) return c.json({ kunngjoring: kunngjOut(r) });
    // monoton versjon, også når to endringer kommer i samme millisekund
    await db.run(`UPDATE kunngjoringer SET ${cols.map((k) => `${k} = ?`).join(', ')}, updated_at = MAX(updated_at + 1, ?) WHERE id = ?`, [...cols.map((k) => f[k]), Date.now(), r.id]);
    await logEvent(c.get('user').id, null, 'kunngjøring endret', { id: r.id, felt: cols });
    await pushKunngj();
    return c.json({ kunngjoring: kunngjOut(await kunngjById(r.id)) });
  });
  app.delete('/api/kunngjoringer/:id', auth, admin, async (c) => {
    const r = await kunngjById(c.req.param('id'));
    await db.run('DELETE FROM kunngjoringer WHERE id = ?', [r.id]);
    await logEvent(c.get('user').id, null, 'kunngjøring slettet', { id: r.id });
    await pushKunngj();
    return c.json({ ok: true });
  });

  app.post('/api/import', auth, admin, async (c) => {
    const input = bodyOf(c).rows;
    if (!Array.isArray(input)) throw bad('Mangler rader.');
    // Alt som skal skrives beregnes først og skrives deretter i batcher. Importen er idempotent (eksisterende EPJ-ID-er hoppes
    // over), så en avbrutt import kan kjøres på nytt uten duplikater.
    const existing = new Set((await db.all('SELECT epj_id FROM brukere')).map((r) => lcAscii(r.epj_id)));
    const avdKnown = new Set((await db.all('SELECT navn FROM avdelinger')).map((a) => a.navn));
    const total = existing.size;
    const now = Date.now();
    let inserted = 0, skipped = 0, empty = 0;
    const perAvd = {}, nyeAvd = [], rows = [];
    for (const x of input) {
      const id = String(x?.id ?? '').trim().slice(0, 100);
      if (!id) { empty++; continue; }
      if (existing.has(lcAscii(id))) { skipped++; continue; }
      if (total + inserted >= MAX_BRUKERE) throw bad(`For mange brukere – maks ${MAX_BRUKERE} totalt.`);
      const navn = String(x?.avd ?? '').trim().slice(0, 150) || 'Uten avdeling';
      if (!avdKnown.has(navn)) { avdKnown.add(navn); nyeAvd.push(navn); }
      existing.add(lcAscii(id));
      rows.push([id, navn]);
      inserted++;
    }
    // Radnummeret (rekkefølgen i køen) beregnes i selve setningen. Hver batch er atomisk, så to samtidige importer
    // får aldri samme radnummer. Antallet telles fra det som faktisk ble lagt inn: en ID som en samtidig import
    // rakk å legge inn først, regnes som hoppet over.
    const stmts = [
      ...nyeAvd.map((n) => ['INSERT INTO avdelinger(navn) VALUES (?) ON CONFLICT DO NOTHING', [n]]),
      ...rows.map(([id, navn]) => ["INSERT INTO brukere(epj_id, avd_id, status, rad, import_at, updated_at) VALUES (?, (SELECT id FROM avdelinger WHERE navn = ?), 'ny', (SELECT COALESCE(MAX(rad), 0) + 1 FROM brukere), ?, ?) ON CONFLICT DO NOTHING", [id, navn, now, now]]),
    ];
    const res = await batchChunked(db, stmts);
    rows.forEach(([, navn], i) => {
      if (res[nyeAvd.length + i].changes) perAvd[navn] = (perAvd[navn] || 0) + 1;
      else { inserted--; skipped++; }
    });
    await logEvent(c.get('user').id, null, 'import', { inserted, skipped });
    await hub.broadcast({ t: 'reload' });
    return c.json({ inserted, skipped, empty, perAvd, nyeAvd });
  });

  app.post('/api/wipe', auth, admin, async (c) => {
    if (bodyOf(c).confirm !== 'SLETT') throw bad('Skriv SLETT for å bekrefte.');
    const n = (await db.get('SELECT COUNT(*) n FROM brukere')).n;
    await db.batch([['DELETE FROM brukere', []], ['DELETE FROM avdelinger', []]]);
    await logEvent(c.get('user').id, null, 'slettet alle', { antall: n });
    await hub.broadcast({ t: 'reload' });
    return c.json({ deleted: n });
  });

  // Full sikkerhetskopi. Kun koordinator. Inneholder passord-hasher, så innloggingsøkter, ubrukte innloggingslenker
  // og skjermlenker holdes utenfor kopien. Docker: SQLite-fil. Cloudflare D1: SQL-fil med INSERT-setninger.
  // Nedlastinger skriver en loggrad. Nettleseren sender cookien også ved navigasjon fra andre nettsteder (SameSite=Lax), så slike kall avvises.
  const notCrossSite = (c, next) => (c.req.header('sec-fetch-site') === 'cross-site' ? Promise.reject(new HttpError(403, 'Ugyldig opprinnelse.', 'forbidden')) : next());
  app.get('/api/backup', auth, admin, notCrossSite, async (c) => {
    const b = await db.backup();
    await logEvent(c.get('user').id, null, 'sikkerhetskopi lastet ned');
    return c.body(b.body, 200, {
      'Content-Type': b.type,
      'Content-Disposition': `attachment; filename="epj-migrering-backup-${new Date().toISOString().slice(0, 10)}.${b.ext}"`,
      'Cache-Control': 'no-store',
    });
  });

  app.get('/api/export.csv', auth, admin, notCrossSite, async (c) => {
    const [us, avd, cfg, rows] = await Promise.all([userNames(), avdMap(), config(), db.all('SELECT * FROM brukere ORDER BY rad')]);
    const names = Object.fromEntries(us.map((u) => [u.id, u.name]));
    const items = cfg.sjekkliste;
    const now = Date.now();
    const lbl = { ferdig: 'Ferdig', delvis: 'Delvis ferdig', avvik: 'Avvik', pagar: 'Pågår', ny: 'Gjenstår' };
    const head = ['epj_id', 'avdeling', 'status', 'behandlet_av', 'tidspunkt', 'sjekket', 'behandlingstid_min', 'notat'];
    const cell = (v) => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const fmtTime = (ms) => ms ? new Date(ms).toLocaleString('nb-NO', { timeZone: tz }) : '';
    const lines = [head.join(';')];
    for (const r of rows) {
      const o = rowOut(r);
      const s = o.status !== 'ny' ? o.status : (o.claimBy && o.claimUntil > now ? 'pagar' : 'ny');
      const who = s === 'ferdig' || s === 'avvik' || s === 'delvis' ? names[o.doneBy] : s === 'pagar' ? names[o.claimBy] : '';
      lines.push([o.epjId, avd[o.avd]?.navn, lbl[s], who, fmtTime(o.doneAt), `${items.filter((i) => o.sjekk[i.id]).length}/${items.length}${items.some((i) => o.sjekk[i.id] === NA) ? ` (${items.filter((i) => o.sjekk[i.id] === NA).length} ikke aktuelt)` : ''}`, o.tid == null ? '' : Math.round(o.tid / 60000), (o.notat || '').replace(/\s+/g, ' ')].map(cell).join(';'));
    }
    await logEvent(c.get('user').id, null, 'status eksportert (CSV)', { antall: lines.length - 1 });
    return c.body('﻿' + lines.join('\r\n'), 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="epj-migrering-${new Date().toISOString().slice(0, 10)}.csv"`,
    });
  });

  /* ---------------- manuell migreringsliste (reserve hvis systemet faller ut) ---------------- */
  // Alle brukere med status, hvem som har gjort hva, hvert sjekkpunkt (kvittert av hvem, eller åpent) og notat/avvik.
  // Sortert per avdeling, med det som gjenstår først, så arbeidet kan fortsette på papir eller i Excel.
  const ST_ORDER = { pagar: 0, delvis: 1, ny: 2, avvik: 3, ferdig: 4 };
  const ST_LBL = { ferdig: 'Ferdig', delvis: 'Delvis ferdig', avvik: 'Avvik', pagar: 'Pågår', ny: 'Gjenstår' };
  async function migreringsliste() {
    const [us, avd, cfg, rows] = await Promise.all([userNames(), avdMap(), config(), db.all('SELECT * FROM brukere ORDER BY rad')]);
    const names = Object.fromEntries(us.map((u) => [u.id, u.name]));
    const items = cfg.sjekkliste, now = Date.now();
    const rader = rows.map((r) => {
      const o = rowOut(r);
      const st = o.status !== 'ny' ? o.status : (o.claimBy && o.claimUntil > now ? 'pagar' : 'ny');
      const hvem = st === 'pagar' ? names[o.claimBy] : st !== 'ny' ? names[o.doneBy] : '';
      return {
        epjId: o.epjId, avdeling: avd[o.avd]?.navn ?? '', statusKey: st, status: ST_LBL[st], hvem: hvem || '',
        tidspunkt: st === 'pagar' ? o.claimAt : o.doneAt || null, tidMin: o.tid == null ? null : Math.round(o.tid / 60000),
        sjekk: items.map((i) => ckVal(o.sjekk[i.id])), // true, false eller 'na' (ikke aktuelt)
        sjekkAv: items.map((i) => (o.sjekk[i.id] && o.sjekkAv[i.id] ? names[o.sjekkAv[i.id]] || '' : '')),
        mangler: items.map((i, n) => (o.sjekk[i.id] ? null : n + 1)).filter(Boolean),
        notat: o.notat || '', rad: o.rad,
      };
    }).sort((a, b) => a.avdeling.localeCompare(b.avdeling, 'nb') || ST_ORDER[a.statusKey] - ST_ORDER[b.statusKey] || a.rad - b.rad);
    return { generert: now, tittel: cfg.tittel, tz, sjekkliste: items.map((i, n) => ({ nr: n + 1, tekst: i.tekst, annen: !!i.annen, info: i.info || '' })), rader };
  }
  app.get('/api/migreringsliste', auth, admin, notCrossSite, async (c) => {
    const l = await migreringsliste();
    await logEvent(c.get('user').id, null, 'migreringsliste lastet ned', { format: 'Excel', antall: l.rader.length });
    c.header('Cache-Control', 'no-store');
    return c.json(l);
  });
  app.get('/api/migreringsliste.csv', auth, admin, notCrossSite, async (c) => {
    const l = await migreringsliste();
    const cell = (v) => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const t = (ms) => (ms ? new Date(ms).toLocaleString('nb-NO', { timeZone: tz }) : '');
    const head = ['epj_id', 'avdeling', 'status', 'behandlet_eller_reservert_av', 'tidspunkt', ...l.sjekkliste.map((i) => `${i.nr}. ${i.tekst}`),
      'mangler_sjekkpunkt', 'notat_avvik', 'behandlingstid_min', 'manuelt_utfort_av', 'manuelt_dato'];
    const lines = [head.map(cell).join(';')];
    for (const r of l.rader) {
      lines.push([r.epjId, r.avdeling, r.status, r.hvem, t(r.tidspunkt), ...r.sjekk.map((v, i) => (v ? `${v === NA ? 'Ikke aktuelt' : '✓'}${r.sjekkAv[i] ? ' ' + r.sjekkAv[i] : ''}` : '')),
        r.mangler.join(', '), r.notat.replace(/\s+/g, ' '), r.tidMin ?? '', '', ''].map(cell).join(';'));
    }
    await logEvent(c.get('user').id, null, 'migreringsliste lastet ned', { format: 'CSV', antall: l.rader.length });
    return c.body('﻿' + lines.join('\r\n'), 200, {
      'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="migreringsliste-${new Date().toISOString().slice(0, 10)}.csv"`,
    });
  });

  /* ---------------- rapport (kun koordinator) ---------------- */
  /** Status, tidsbruk og deltakelse per avdeling og totalt. Bygges fra brukere (status og tid) og loggen (hvem som har deltatt). */
  async function rapport() {
    const now = Date.now();
    const [cfg, avd, rows, delt, deltAlle] = await Promise.all([
      config(), avdMap(),
      db.all('SELECT avd_id, status, claim_by, claim_until, done_by, done_at, tid_ms, sjekk FROM brukere'),
      db.all('SELECT DISTINCT b.avd_id, l.user_id FROM logg l JOIN brukere b ON b.epj_id = l.epj_id WHERE l.user_id IS NOT NULL'),
      db.all('SELECT DISTINCT user_id FROM logg WHERE epj_id IS NOT NULL AND user_id IS NOT NULL'),
    ]);
    const dag = (ms) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: tz }); // ÅÅÅÅ-MM-DD
    const tidOf = (list) => {
      const v = list.filter((r) => (r.status === 'ferdig' || r.status === 'avvik') && r.tid_ms != null).map((r) => r.tid_ms).sort((a, b) => a - b);
      if (!v.length) return { malt: 0, sum: 0, snitt: null, median: null };
      const sum = v.reduce((a, b) => a + b, 0), m = v.length >> 1;
      return { malt: v.length, sum, snitt: Math.round(sum / v.length), median: v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2) };
    };
    const summary = (list, deltakere) => {
      const n = (s) => list.filter((r) => r.status === s).length;
      const pagar = list.filter((r) => r.status === 'ny' && r.claim_by && r.claim_until > now).length;
      const ferdig = n('ferdig'), avvik = n('avvik');
      const done = list.filter((r) => r.done_at > 0 && r.status !== 'ny');
      return {
        brukere: list.length, ferdig, avvik, delvis: n('delvis'), pagar, gjenstar: n('ny') - pagar,
        behandletPct: list.length ? Math.round((1000 * (ferdig + avvik)) / list.length) / 10 : 0,
        deltakere, arbeidsdager: new Set(done.map((r) => dag(r.done_at))).size,
        forste: done.length ? Math.min(...done.map((r) => r.done_at)) : null, siste: done.length ? Math.max(...done.map((r) => r.done_at)) : null,
        tid: tidOf(list),
      };
    };
    const byAvd = new Map();
    for (const r of rows) { if (!byAvd.has(r.avd_id)) byAvd.set(r.avd_id, []); byAvd.get(r.avd_id).push(r); }
    const deltAvd = new Map();
    for (const d of delt) deltAvd.set(d.avd_id, (deltAvd.get(d.avd_id) || 0) + 1);
    const avdelinger = [...byAvd.entries()].map(([id, list]) => ({ navn: avd[id]?.navn ?? String(id), ...summary(list, deltAvd.get(id) || 0) }))
      .sort((a, b) => a.navn.localeCompare(b.navn, 'nb'));
    const perDag = new Map();
    for (const r of rows) if (r.done_at > 0 && (r.status === 'ferdig' || r.status === 'avvik')) {
      const k = dag(r.done_at), d = perDag.get(k) || { dag: k, ferdig: 0, avvik: 0 };
      d[r.status]++; perDag.set(k, d);
    }
    const dager = [...perDag.values()].sort((a, b) => a.dag.localeCompare(b.dag));
    // Per sjekkpunkt: hvor mange brukere som har punktet kvittert og hvor mange der det er markert «Ikke aktuelt».
    const sjekkpunkter = cfg.sjekkliste.map((i, n) => ({ nr: n + 1, tekst: i.tekst, kvittert: 0, ikkeAktuelt: 0 }));
    for (const r of rows) {
      const sj = parseSjekk(r);
      cfg.sjekkliste.forEach((i, n) => { if (sj[i.id] === NA) sjekkpunkter[n].ikkeAktuelt++; else if (sj[i.id]) sjekkpunkter[n].kvittert++; });
    }
    return { generert: now, tittel: cfg.tittel, tz, total: summary(rows, deltAlle.length), avdelinger, dager, sjekkpunkter };
  }
  app.get('/api/rapport', auth, admin, async (c) => c.json(await rapport()));
  app.get('/api/rapport.csv', auth, admin, notCrossSite, async (c) => {
    const r = await rapport();
    const min = (ms) => (ms == null ? '' : Math.round(ms / 60000));
    const t = (ms) => (ms ? new Date(ms).toLocaleString('nb-NO', { timeZone: tz }) : '');
    const cell = (v) => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const lines = [['avdeling', 'brukere', 'ferdig', 'avvik', 'delvis', 'pagar', 'gjenstar', 'behandlet_pst', 'deltakere', 'arbeidsdager', 'forste_behandlet', 'siste_behandlet', 'tid_snitt_min', 'tid_median_min', 'tid_sum_timer', 'tid_malt_antall'].join(';')];
    for (const a of [...r.avdelinger, { navn: 'TOTALT', ...r.total }]) {
      lines.push([a.navn, a.brukere, a.ferdig, a.avvik, a.delvis, a.pagar, a.gjenstar, String(a.behandletPct).replace('.', ','), a.deltakere, a.arbeidsdager, t(a.forste), t(a.siste),
        min(a.tid.snitt), min(a.tid.median), String(Math.round(a.tid.sum / 360000) / 10).replace('.', ','), a.tid.malt].map(cell).join(';'));
    }
    await logEvent(c.get('user').id, null, 'rapport eksportert (CSV)');
    return c.body('\ufeff' + lines.join('\r\n'), 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="epj-migrering-rapport-${new Date().toISOString().slice(0, 10)}.csv"`,
    });
  });

  /* ---------------- admin: kontoer ---------------- */
  // SQL-betingelse (på tabellen users): kontoen har reservert, behandlet eller endret en bruker.
  const HAR_AKTIVITET = `EXISTS (SELECT 1 FROM brukere b WHERE b.claim_by = users.id OR b.done_by = users.id)
    OR EXISTS (SELECT 1 FROM logg l WHERE l.user_id = users.id AND l.epj_id IS NOT NULL)`;
  app.get('/api/users', auth, admin, async (c) => {
    const [counts, users, presence, brukt] = await Promise.all([
      db.all(`SELECT done_by id, COUNT(*) n FROM brukere WHERE status IN ('ferdig','avvik') AND done_by IS NOT NULL GROUP BY done_by`),
      db.all('SELECT id, username, name, role, active, created_at, last_login, entra_oid FROM users ORDER BY name COLLATE NOCASE'),
      hub.presence(),
      db.all(`SELECT claim_by id FROM brukere WHERE claim_by IS NOT NULL UNION SELECT done_by FROM brukere WHERE done_by IS NOT NULL
        UNION SELECT user_id FROM logg WHERE epj_id IS NOT NULL AND user_id IS NOT NULL`),
    ]);
    const done = Object.fromEntries(counts.map((r) => [r.id, r.n]));
    const aktiv = new Set(brukt.map((r) => r.id));
    // «Online» = har appen åpen nå (aktiv live-forbindelse). Skjermlenker teller ikke.
    return c.json({ users: users.map((u) => { const conns = u.active ? presence.users[u.id] || [] : []; const { entra_oid, ...rest } = u; return { ...rest, entra: !!entra_oid, active: !!u.active, behandlet: done[u.id] || 0, ubrukt: !aktiv.has(u.id), online: conns.length > 0, conns }; }) });
  });

  app.post('/api/users', auth, admin, async (c) => {
    const { username, name, role, password } = bodyOf(c);
    const navn = cleanName(name || '');
    const err = validateUsername(username) || validatePassword(password)
      || (!navn ? 'Skriv inn navn.' : null) || (!ROLES.includes(role) ? 'Ugyldig rolle.' : null);
    if (err) throw bad(err);
    const taken = () => conflict('Brukernavnet er allerede i bruk.');
    if (await db.get('SELECT id FROM users WHERE username = ?', [username.trim()])) throw taken();
    let id;
    try {
      ({ id } = await db.get('INSERT INTO users(username, name, pw, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?) RETURNING id',
        [username.trim(), navn, await hashPassword(password), role, Date.now()]));
    } catch (e) { if (isUniqueError(e)) throw taken(); throw e; }
    await logEvent(c.get('user').id, null, 'konto opprettet', { id, username, role });
    await hub.broadcast({ t: 'users', users: await userNames() });
    return c.json({ user: publicUser(await db.get('SELECT * FROM users WHERE id = ?', [id])) });
  });

  // Masseimport av kontoer: navn (påkrevd), brukernavn og rolle (valgfritt). Hver konto får et startpassord som må byttes ved
  // første innlogging. Passordene returneres bare her, i klartekst, én gang; i databasen lagres bare hashen.
  // Maks 50 per kall (hver hashing tar tid), så klienten sender større lister i flere omganger.
  const roleOf = (v) => {
    const r = String(v ?? '').trim().toLowerCase();
    if (!r || r === 'medarbeider') return 'medarbeider';
    if (r === 'admin' || r === 'koordinator') return 'admin';
    if (r === 'leser' || r === 'kun lesing' || r === 'lesing') return 'leser';
    return null;
  };
  app.post('/api/users/bulk', auth, admin, async (c) => {
    const input = bodyOf(c).users;
    if (!Array.isArray(input) || !input.length) throw bad('Mangler kontoer.');
    if (input.length > 50) throw bad('Maks 50 kontoer per kall.');
    const taken = new Set((await db.all('SELECT username FROM users')).map((u) => u.username.toLowerCase()));
    const created = [], errors = [];
    for (const [i, x] of input.entries()) {
      const name = cleanName(x?.name);
      const role = roleOf(x?.role);
      let username = String(x?.username ?? '').trim();
      const fail = (error) => errors.push({ i, name: name || '', username, error });
      if (!name) { fail('Mangler navn.'); continue; }
      if (!role) { fail('Ukjent rolle (bruk medarbeider, leser eller koordinator).'); continue; }
      if (username) {
        if (validateUsername(username)) { fail(validateUsername(username)); continue; }
        if (taken.has(username.toLowerCase())) { fail('Brukernavnet er allerede i bruk.'); continue; }
      } else {
        const base = usernameFrom(name);
        if (base.length < 2) { fail('Kan ikke lage brukernavn av navnet. Oppgi brukernavn.'); continue; }
        username = base;
        for (let n = 2; taken.has(username); n++) username = base + n;
      }
      const password = startPassword();
      try {
        const { id } = await db.get('INSERT INTO users(username, name, pw, role, active, created_at, must_change) VALUES (?, ?, ?, ?, 1, ?, 1) RETURNING id',
          [username, name, await hashPassword(password), role, Date.now()]);
        taken.add(username.toLowerCase());
        created.push({ id, name, username, role, password });
      } catch (e) { if (isUniqueError(e)) fail('Brukernavnet er allerede i bruk.'); else throw e; }
    }
    if (created.length) {
      await logEvent(c.get('user').id, null, 'kontoer importert', { antall: created.length, brukernavn: created.map((u) => u.username) });
      await hub.broadcast({ t: 'users', users: await userNames() });
    }
    return c.json({ created, errors });
  });

  // Nye startpassord for valgte kontoer (f.eks. alle som ikke har logget inn ennå, eller en som har mistet lappen).
  // Gamle passord, økter og innloggingslenker slutter å virke, og personen må velge eget passord ved neste innlogging.
  app.post('/api/users/startpassord', auth, admin, async (c) => {
    const me = c.get('user');
    const ids = bodyOf(c).ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > 50) throw bad('Velg 1–50 kontoer.');
    const out = [];
    for (const id of new Set(ids.map(Number))) {
      if (!Number.isInteger(id) || id === me.id) continue; // eget passord byttes under Konto
      const u = await db.get('SELECT id, name, username, role, active, entra_oid FROM users WHERE id = ?', [id]);
      if (!u || !u.active || u.entra_oid) continue; // Microsoft-kontoer har ikke passord i appen
      const password = startPassword();
      await db.batch([
        ['UPDATE users SET pw = ?, must_change = 1 WHERE id = ?', [await hashPassword(password), id]],
        ['DELETE FROM sessions WHERE user_id = ?', [id]],
        ['DELETE FROM login_tokens WHERE user_id = ?', [id]],
      ]);
      await hub.kick(id);
      out.push({ id, name: u.name, username: u.username, role: u.role, password });
    }
    if (out.length) await logEvent(me.id, null, 'nye startpassord', { antall: out.length, brukernavn: out.map((u) => u.username) });
    return c.json({ created: out, errors: [] });
  });

  // Sletting av kontoer som aldri har registrert noe arbeid (f.eks. fra en masseimport som ikke ble brukt). En konto som har
  // reservert, behandlet eller endret en bruker, kan bare deaktiveres, så loggen alltid viser hvem som gjorde hva.
  // Kravene sjekkes i selve DELETE-setningen, så en konto som reserverer en bruker samtidig ikke blir slettet.
  app.post('/api/users/slett', auth, admin, async (c) => {
    const me = c.get('user');
    const ids = bodyOf(c).ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > 200) throw bad('Velg 1–200 kontoer.');
    const slettet = [], hoppet = [];
    for (const id of new Set(ids.map(Number))) {
      if (!Number.isInteger(id)) continue;
      const u = await db.get('SELECT id, name, username, role FROM users WHERE id = ?', [id]);
      if (!u) continue;
      if (id === me.id) { hoppet.push({ id, name: u.name, grunn: 'Du kan ikke slette din egen konto.' }); continue; }
      const r = await db.run(`DELETE FROM users WHERE id = ? AND NOT (${HAR_AKTIVITET})
        AND (role <> 'admin' OR (SELECT COUNT(*) FROM users WHERE role = 'admin' AND active = 1 AND id <> ?) > 0)`, [id, id]);
      if (!r.changes) { hoppet.push({ id, name: u.name, grunn: 'Kontoen har registrert arbeid. Deaktiver den i stedet.' }); continue; }
      // CASCADE tar disse også, men vi rydder eksplisitt i tilfelle fremmednøkler ikke håndheves.
      await db.batch([['DELETE FROM sessions WHERE user_id = ?', [id]], ['DELETE FROM login_tokens WHERE user_id = ?', [id]]]);
      await hub.kick(id);
      slettet.push(u);
    }
    if (slettet.length) {
      await logEvent(me.id, null, 'kontoer slettet', { antall: slettet.length, kontoer: slettet.map((u) => `${u.name} (${u.username})`) });
      await hub.broadcast({ t: 'users', users: await userNames() });
    }
    return c.json({ slettet: slettet.map((u) => u.id), hoppet });
  });

  /** Kontoen med gitt ID, eller 404. */
  const userById = async (id) => {
    const u = await db.get('SELECT * FROM users WHERE id = ?', [id]);
    if (!u) throw new HttpError(404, 'Fant ikke kontoen.', 'not_found');
    return u;
  };

  // Lag en engangslenke (24 t) som logger personen inn på én enhet. Ny lenke erstatter eldre ubrukte.
  app.post('/api/users/:id/login-link', auth, admin, async (c) => {
    const id = Number(c.req.param('id'));
    const u = await userById(id);
    if (!login.passord) throw passordAv();
    if (u.entra_oid) throw microsoftKonto();
    if (!u.active) throw conflict('Kontoen er deaktivert.');
    const tok = newToken(), now = Date.now();
    await db.batch([
      ['DELETE FROM login_tokens WHERE expires_at < ?', [now]],
      ['DELETE FROM login_tokens WHERE user_id = ?', [id]],
      ['INSERT INTO login_tokens(token, user_id, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?)', [tokenHash(tok), id, c.get('user').id, now, now + LOGIN_LINK_MS]],
    ]);
    await logEvent(c.get('user').id, null, 'innloggingslenke laget', { id });
    return c.json({ token: tok, expires_at: now + LOGIN_LINK_MS });
  });

  app.patch('/api/users/:id', auth, admin, async (c) => {
    const me = c.get('user');
    const id = Number(c.req.param('id'));
    const u = await userById(id);
    const { name, role, active, password } = bodyOf(c);
    if (u.entra_oid && ((role !== undefined && role !== u.role) || password !== undefined || name !== undefined)) throw microsoftKonto();
    const upd = {};
    if (name !== undefined) { const navn = cleanName(name); if (!navn) throw bad('Skriv inn navn.'); upd.name = navn; }
    if (role !== undefined) { if (!ROLES.includes(role)) throw bad('Ugyldig rolle.'); upd.role = role; }
    if (active !== undefined) upd.active = active ? 1 : 0;
    if (password !== undefined) { const e = validatePassword(password); if (e) throw bad(e); upd.pw = await hashPassword(password); }
    const keys = Object.keys(upd); // bare faste kolonnenavn fra koden over
    if (keys.length) {
      // «Minst én aktiv koordinator» sjekkes i selve UPDATE-setningen, så to samtidige degraderinger ikke kan låse alle ute.
      const demote = (upd.role && upd.role !== 'admin') || upd.active === 0;
      const guard = demote && u.role === 'admin' ? " AND (SELECT COUNT(*) FROM users WHERE role = 'admin' AND active = 1 AND id <> ?) > 0" : '';
      const r = await db.run(`UPDATE users SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?${guard}`, [...keys.map((k) => upd[k]), id, ...(guard ? [id] : [])]);
      if (!r.changes) throw conflict('Det må finnes minst én aktiv koordinator.');
    }
    const after = [];
    if (upd.active === 0 || upd.pw) {
      if (id === me.id && upd.pw) after.push(['DELETE FROM sessions WHERE user_id = ? AND token <> ?', [id, c.get('sess')]]);
      else after.push(['DELETE FROM sessions WHERE user_id = ?', [id]]);
      after.push(['DELETE FROM login_tokens WHERE user_id = ?', [id]]); // ubrukte innloggingslenker dør sammen med sesjonene
    }
    // slipp reservasjoner kontoen holder
    if (upd.active === 0) after.push([`UPDATE brukere SET claim_by = NULL, claim_until = 0, claim_at = 0, updated_at = MAX(updated_at + 1, ?) WHERE claim_by = ? AND status = 'ny'`, [Date.now(), id]]);
    if (after.length) await db.batch(after);
    await logEvent(me.id, null, 'konto endret', { id, felt: keys.filter((k) => k !== 'pw').concat(upd.pw ? ['passord'] : []) });
    if (upd.active === 0) await hub.kick(id);
    else if (upd.pw) await hub.kick(id, id === me.id ? c.get('sess') : null); // passordbytte: alle økter unntatt den som gjorde endringen
    if (upd.active === 0) await hub.broadcast({ t: 'reload' });
    await hub.broadcast({ t: 'users', users: await userNames() });
    if (upd.role) await hub.me(id); // rolleendring: be klienten til kontoen hente /api/me på nytt
    const out = await db.get('SELECT * FROM users WHERE id = ?', [id]);
    return c.json({ user: { ...publicUser(out), active: !!out.active } });
  });

  /* ---------------- statiske filer ---------------- */
  app.use('/api/*', () => { throw new HttpError(404, 'Ukjent API-kall.', 'not_found'); });
  app.all('*', (c) => {
    if ((c.req.method === 'GET' || c.req.method === 'HEAD') && opts.assets) return opts.assets(c.req.raw);
    return c.text('Not found', 404);
  });

  app.onError((err, c) => {
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    return c.json({ error: status >= 500 ? 'Noe gikk galt på serveren.' : err.message, code: err.code || 'error' }, status);
  });

  app.close = () => hub.close?.();
  return app;
}
