import express from 'express';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { BlockList, isIP } from 'node:net';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { tx, DEFAULT_CHECKS } from './db.js';
import { openVault, keyFromEnv, parseKey } from './vault.js';
import {
  ROLES, SESSION_MS, LOGIN_LINK_MS, COOKIE, hashPassword, verifyPassword, validatePassword, validateUsername,
  newToken, tokenHash, parseCookies, LoginLimiter,
} from './auth.js';

export const CLAIM_MS = 20 * 60 * 1000; // reservasjon av en bruker: 20 min
const MAX_BRUKERE = 50000;
const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

class HttpError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}
const bad = (msg) => new HttpError(400, msg, 'bad_request');
const conflict = (msg) => new HttpError(409, msg, 'conflict');

/* ---- IP-begrensning (for infoskjermer) ---- */
const normIp = (ip) => { ip = String(ip || '').trim().replace(/%.*$/, ''); const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip); return m ? m[1] : ip; };
/** «192.168.2.0/24, 10.0.0.5» → ['192.168.2.0/24','10.0.0.5'] (kaster 400 ved ugyldig). */
export function parseAllow(text) {
  const parts = String(text ?? '').split(/[\s,;]+/).filter(Boolean);
  if (parts.length > 20) throw bad('Maks 20 adresser eller nettverk.');
  return [...new Set(parts.map((p) => {
    const [a, pre, extra] = p.split('/');
    const ip = normIp(a); const fam = isIP(ip);
    const max = fam === 4 ? 32 : 128;
    if (!fam || extra !== undefined || (pre !== undefined && (!/^\d{1,3}$/.test(pre) || +pre > max))) throw bad(`«${p}» er ikke en gyldig IP-adresse eller nettverk (eksempel: 192.168.2.0/24).`);
    return pre === undefined ? ip : `${ip}/${+pre}`;
  }))];
}
const _bl = new Map();
function ipAllowed(allow, ip) {
  if (!allow) return true;
  let bl = _bl.get(allow);
  if (!bl) {
    bl = new BlockList();
    for (const e of allow.split(',')) { const [a, pre] = e.split('/'); const f = isIP(a) === 4 ? 'ipv4' : 'ipv6'; if (pre === undefined) bl.addAddress(a, f); else bl.addSubnet(a, +pre, f); }
    _bl.set(allow, bl);
  }
  const x = normIp(ip); const fam = isIP(x);
  return fam ? bl.check(x, fam === 4 ? 'ipv4' : 'ipv6') : false;
}

export function createApp(db, opts = {}) {
  const secureCookie = opts.secureCookie ?? process.env.COOKIE_SECURE === '1';
  const limiter = new LoginLimiter();
  // Notater og loggdetaljer krypteres i databasen når DATA_KEY er satt. Feil/manglende nøkkel stopper oppstart.
  const vault = openVault(db, opts.dataKey !== undefined ? parseKey(opts.dataKey) : keyFromEnv());
  const app = express();
  app.disable('x-powered-by');
  // Sikkerhetsheadere. CSP tillater kun egne skript (appen har ingen inline-skript eller eval) og Google Fonts.
  app.use((req, res, next) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self';img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    if (secureCookie) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
  if (opts.trustProxy ?? process.env.TRUST_PROXY) app.set('trust proxy', opts.trustProxy ?? process.env.TRUST_PROXY);
  // Helsesjekk for Docker/overvåking: svarer bare «ok», uten data, og bare til forbindelser fra serveren selv.
  app.get('/healthz', (req, res, next) => {
    const a = String(req.socket.remoteAddress || '');
    return (a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1') && !req.headers['x-forwarded-for'] ? res.type('text/plain').send('ok') : next();
  });
  // Global IP-begrensning (ALLOW_IPS). Settes på serveren, ikke i appen, så en feil ikke kan låse alle ute for godt.
  // Ugyldig verdi stopper oppstarten. Utestengte får et nøytralt 404 uten å avsløre at appen finnes.
  const allowIps = parseAllow(opts.allowIps ?? process.env.ALLOW_IPS ?? '').join(',');
  if (allowIps) app.use((req, res, next) => (ipAllowed(allowIps, req.ip) ? next() : res.status(404).type('text/plain').send('Not found')));

  /* ---------------- prepared statements ---------------- */
  const q = {
    countUsers: db.prepare('SELECT COUNT(*) n FROM users'),
    userById: db.prepare('SELECT * FROM users WHERE id = ?'),
    userByName: db.prepare('SELECT * FROM users WHERE username = ?'),
    insUser: db.prepare('INSERT INTO users(username, name, pw, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?)'),
    allUsers: db.prepare('SELECT id, username, name, role, active, created_at, last_login FROM users ORDER BY name COLLATE NOCASE'),
    userNames: db.prepare('SELECT id, name, active FROM users'),
    sessGet: db.prepare('SELECT s.expires_at, s.created_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?'),
    sessIns: db.prepare('INSERT INTO sessions(token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'),
    sessDel: db.prepare('DELETE FROM sessions WHERE token = ?'),
    sessDelUser: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
    sessDelUserExcept: db.prepare('DELETE FROM sessions WHERE user_id = ? AND token <> ?'),
    sessTouch: db.prepare('UPDATE sessions SET expires_at = ? WHERE token = ?'),
    tokIns: db.prepare('INSERT INTO login_tokens(token, user_id, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?)'),
    tokDelUser: db.prepare('DELETE FROM login_tokens WHERE user_id = ?'),
    tokPurge: db.prepare('DELETE FROM login_tokens WHERE expires_at < ?'),
    // engangs: DELETE ... RETURNING gjør at to samtidige forsøk aldri begge lykkes
    tokTake: db.prepare('DELETE FROM login_tokens WHERE token = ? RETURNING user_id, expires_at'),
    sessPurge: db.prepare('DELETE FROM sessions WHERE expires_at < ?'),
    setting: db.prepare('SELECT value FROM settings WHERE key = ?'),
    delSetting: db.prepare('DELETE FROM settings WHERE key = ?'),
    screensAll: db.prepare('SELECT * FROM screens ORDER BY id'),
    screenGet: db.prepare('SELECT * FROM screens WHERE id = ?'),
    screenAdd: db.prepare('INSERT INTO screens(name, token, created_at) VALUES (?, ?, ?)'),
    screenRename: db.prepare('UPDATE screens SET name = ? WHERE id = ?'),
    screenToken: db.prepare('UPDATE screens SET token = ? WHERE id = ?'),
    screenAllow: db.prepare('UPDATE screens SET allow = ? WHERE id = ?'),
    screenSeen: db.prepare('UPDATE screens SET last_seen = ? WHERE id = ?'),
    screenDel: db.prepare('DELETE FROM screens WHERE id = ?'),
    setSetting: db.prepare('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
    avdAll: db.prepare('SELECT id, navn FROM avdelinger'),
    avdByName: db.prepare('SELECT id FROM avdelinger WHERE navn = ?'),
    avdIns: db.prepare('INSERT INTO avdelinger(navn) VALUES (?)'),
    bAll: db.prepare('SELECT * FROM brukere'),
    bGet: db.prepare('SELECT * FROM brukere WHERE id = ?'),
    bExists: db.prepare('SELECT 1 FROM brukere WHERE epj_id = ?'),
    bCount: db.prepare('SELECT COUNT(*) n FROM brukere'),
    bMaxRad: db.prepare('SELECT COALESCE(MAX(rad), 0) m FROM brukere'),
    bIns: db.prepare(`INSERT INTO brukere(epj_id, avd_id, status, rad, import_at, updated_at) VALUES (?, ?, 'ny', ?, ?, ?)`),
    bMyClaims: db.prepare(`SELECT id FROM brukere WHERE claim_by = ? AND status = 'ny' AND claim_until > ?`),
    bRelease: db.prepare(`UPDATE brukere SET claim_by = NULL, claim_until = 0, updated_at = ? WHERE id = ?`),
    log: db.prepare('INSERT INTO logg(at, user_id, bruker_id, handling, detaljer, epj_id) VALUES (?, ?, ?, ?, ?, ?)'),
    bEpj: db.prepare('SELECT epj_id FROM brukere WHERE id = ?'),
  };

  const getSetting = (k, d) => { const r = q.setting.get(k); try { return r ? JSON.parse(r.value) : d; } catch { return d; } };
  const config = () => ({ tittel: getSetting('tittel', ''), sjekkliste: getSetting('sjekkliste', DEFAULT_CHECKS) });
  const avdMap = () => Object.fromEntries(q.avdAll.all().map((a) => [a.id, { navn: a.navn }]));
  const userNames = () => q.userNames.all().map((u) => ({ id: u.id, name: u.name, active: !!u.active }));
  const publicUser = (u) => u && ({ id: u.id, username: u.username, name: u.name, role: u.role });
  const logEvent = (uid, bid, handling, detaljer) => q.log.run(
    Date.now(), uid ?? null, bid ?? null, handling, detaljer == null ? null : vault.enc(JSON.stringify(detaljer)),
    bid == null ? null : (q.bEpj.get(bid)?.epj_id ?? null));

  function rowOut(r) {
    let sjekk = {};
    try { sjekk = JSON.parse(r.sjekk || '{}'); } catch { /* ignore */ }
    return {
      id: r.id, epjId: r.epj_id, avd: r.avd_id, status: r.status, sjekk, notat: vault.dec(r.notat),
      claimBy: r.claim_by, claimUntil: r.claim_until, doneBy: r.done_by, doneAt: r.done_at, rad: r.rad,
    };
  }

  /* ---------------- live-oppdateringer (Server-Sent Events) ---------------- */
  const clients = new Set();
  /* IP og enhet for åpne forbindelser vises kun for koordinator, og lagres bare i minnet. */
  const deviceOf = (ua) => {
    ua = String(ua || '');
    const br = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\/|CriOS/.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
    const os = /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '';
    return [br, os].filter(Boolean).join(' · ') || 'Ukjent enhet';
  };
  const connInfo = (req) => ({ ip: String(req.ip || '').replace(/^::ffff:/, ''), device: deviceOf(req.headers['user-agent']), since: Date.now(), cid: randomBytes(6).toString('hex') });
  /* Skjermlenke (uten innlogging) får bare anonymiserte data: ingen EPJ-ID, notat eller sjekkliste,
     og medarbeidere vises bare med initialer («KN»). */
  const shortName = (n) => { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length ? [p[0], p.length > 1 ? p[p.length - 1] : ''].map((w) => (w ? Array.from(w)[0].toUpperCase() : '')).join('') : ''; };
  const screenRow = (r) => (r.deleted ? r : { id: r.id, avd: r.avd, status: r.status, claimBy: r.claimBy, claimUntil: r.claimUntil, doneBy: r.doneBy, doneAt: r.doneAt });
  const screenUsers = () => userNames().map((u) => ({ id: u.id, name: shortName(u.name) }));
  const screenConfig = () => ({ tittel: config().tittel });
  function toScreen(msg) {
    switch (msg.t) {
      case 'rows': return { t: 'rows', rows: msg.rows.map(screenRow) };
      case 'config': return { t: 'config', config: screenConfig() };
      case 'users': return { t: 'users', users: screenUsers() };
      case 'reload': return msg;
      default: return null; // alt annet er ikke for skjermen
    }
  }
  function broadcast(msg) {
    const data = `data: ${JSON.stringify(msg)}\n\n`;
    let sdata;
    for (const c of clients) {
      try {
        if (c.screen) { if (sdata === undefined) { const m = toScreen(msg); sdata = m ? `data: ${JSON.stringify(m)}\n\n` : null; } if (sdata) c.res.write(sdata); }
        else c.res.write(data);
      } catch { /* ignore */ }
    }
  }
  function closeScreenClients(sid) {
    for (const c of clients) if (c.screen && (sid == null || c.sid === sid)) { try { c.res.end(); } catch { /* ignore */ } clients.delete(c); }
  }
  const pushRows = (ids) => {
    const rows = [];
    for (const id of new Set(ids)) { const r = q.bGet.get(id); rows.push(r ? rowOut(r) : { id, deleted: true }); }
    if (rows.length) broadcast({ t: 'rows', rows });
  };
  function kickUser(uid) {
    for (const c of clients) if (c.uid === uid) { try { c.res.write(`data: {"t":"logout"}\n\n`); c.res.end(); } catch { /* ignore */ } clients.delete(c); }
  }
  const heartbeat = setInterval(() => {
    for (const c of clients) { try { c.res.write(`: ping ${Date.now()}\n\n`); } catch { /* ignore */ } }
    q.sessPurge.run(Date.now());
  }, 25000);
  heartbeat.unref?.();

  /* ---------------- middleware ---------------- */
  app.use(express.json({ limit: '1mb' }));

  // CSRF-vern: alle endrende kall må være JSON fra samme opprinnelse.
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store'); // API-svar skal aldri mellomlagres (kan inneholde notater og lenker)
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    if (!req.is('application/json')) return next(new HttpError(415, 'Forventet JSON.', 'bad_request'));
    const origin = req.get('origin');
    if (origin) {
      try { if (new URL(origin).host !== req.get('host')) return next(new HttpError(403, 'Ugyldig opprinnelse.', 'forbidden')); }
      catch { return next(new HttpError(403, 'Ugyldig opprinnelse.', 'forbidden')); }
    }
    next();
  });

  // Sesjon
  app.use('/api', (req, res, next) => {
    const tok = parseCookies(req.headers.cookie)[COOKIE];
    req.user = null;
    if (tok) {
      const h = tokenHash(tok);
      const s = q.sessGet.get(h);
      const now = Date.now();
      if (s && s.expires_at > now && s.active) {
        req.user = s; req.sessToken = h;
        // glidende utløp: forny når det er under halve levetiden igjen
        if (s.expires_at - now < SESSION_MS / 2) { q.sessTouch.run(now + SESSION_MS, h); setCookie(res, tok); }
      } else if (s) q.sessDel.run(h);
    }
    next();
  });

  function setCookie(res, tok) {
    res.append('Set-Cookie', `${COOKIE}=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MS / 1000}${secureCookie ? '; Secure' : ''}`);
  }
  function clearCookie(res) {
    res.append('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureCookie ? '; Secure' : ''}`);
  }
  function startSession(res, uid) {
    const tok = newToken(), now = Date.now();
    q.sessIns.run(tokenHash(tok), uid, now, now + SESSION_MS);
    db.prepare('UPDATE users SET last_login = ? WHERE id = ?').run(now, uid);
    setCookie(res, tok);
  }

  const auth = (req, res, next) => (req.user ? next() : next(new HttpError(401, 'Du må logge inn.', 'unauthenticated')));
  const canWrite = (req, res, next) => (req.user?.role === 'leser'
    ? next(new HttpError(403, 'Du har bare lesetilgang.', 'forbidden')) : next());
  const admin = (req, res, next) => (req.user?.role === 'admin'
    ? next() : next(new HttpError(403, 'Kun for koordinator.', 'forbidden')));

  /* ---------------- autentisering ---------------- */
  app.get('/api/me', (req, res) => {
    res.json({ user: publicUser(req.user), setupNeeded: q.countUsers.get().n === 0, serverNow: Date.now() });
  });

  // Første oppstart: opprett første koordinator (kun når det ikke finnes noen brukere).
  app.post('/api/setup', async (req, res) => {
    const { username, name, password } = req.body || {};
    const err = validateUsername(username) || validatePassword(password) || (!String(name || '').trim() ? 'Skriv inn navn.' : null);
    if (err) throw bad(err);
    const pw = await hashPassword(password);
    const id = tx(db, () => {
      if (q.countUsers.get().n > 0) throw new HttpError(403, 'Oppsettet er allerede gjort.', 'forbidden');
      return Number(q.insUser.run(username.trim(), String(name).trim().slice(0, 100), pw, 'admin', Date.now()).lastInsertRowid);
    });
    logEvent(id, null, 'oppsett');
    startSession(res, id);
    res.json({ user: publicUser(q.userById.get(id)) });
  });

  app.post('/api/login', async (req, res) => {
    const { username, password } = req.body || {};
    const ip = req.ip || '';
    if (limiter.blocked(ip, username)) throw new HttpError(429, 'For mange forsøk. Vent 15 minutter og prøv igjen.', 'rate_limited');
    const u = typeof username === 'string' ? q.userByName.get(username.trim()) : null;
    const ok = u ? await verifyPassword(String(password || ''), u.pw) : (await hashPassword('dummy-timing'), false);
    if (!ok || !u.active) {
      limiter.fail(ip, username);
      throw new HttpError(401, u && ok && !u.active ? 'Kontoen er deaktivert.' : 'Feil brukernavn eller passord.', 'bad_login');
    }
    limiter.ok(ip, username);
    startSession(res, u.id);
    res.json({ user: publicUser(u) });
  });

  // Innlogging med engangslenke/QR-kode (laget av koordinator). Tokenet brukes én gang.
  app.post('/api/login-link', (req, res) => {
    const { token } = req.body || {};
    const ip = req.ip || '';
    if (limiter.blocked(ip, 'lenke')) throw new HttpError(429, 'For mange forsøk. Vent 15 minutter og prøv igjen.', 'rate_limited');
    const bad_ = () => { limiter.fail(ip, 'lenke'); return new HttpError(401, 'Lenken er ugyldig, brukt eller utløpt. Be koordinatoren om en ny.', 'bad_link'); };
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) throw bad_();
    const t = q.tokTake.get(tokenHash(token));
    if (!t || t.expires_at < Date.now()) throw bad_();
    const u = q.userById.get(t.user_id);
    if (!u || !u.active) throw new HttpError(401, 'Kontoen er deaktivert.', 'bad_link');
    limiter.ok(ip, 'lenke');
    startSession(res, u.id);
    logEvent(u.id, null, 'innlogging med lenke');
    res.json({ user: publicUser(u) });
  });

  app.post('/api/logout', (req, res) => {
    if (req.sessToken) q.sessDel.run(req.sessToken);
    clearCookie(res);
    res.json({ ok: true });
  });

  app.post('/api/me/password', auth, async (req, res) => {
    const { current, password } = req.body || {};
    const lk = 'passord' + req.user.id;
    if (limiter.blocked(req.ip || '', lk)) throw new HttpError(429, 'For mange forsøk. Vent 15 minutter og prøv igjen.', 'rate_limited');
    if (!(await verifyPassword(String(current || ''), req.user.pw))) { limiter.fail(req.ip || '', lk); throw bad('Nåværende passord er feil.'); }
    limiter.ok(req.ip || '', lk);
    const err = validatePassword(password); if (err) throw bad(err);
    db.prepare('UPDATE users SET pw = ? WHERE id = ?').run(await hashPassword(password), req.user.id);
    q.sessDelUserExcept.run(req.user.id, req.sessToken); // logg ut andre enheter
    res.json({ ok: true });
  });

  /* ---------------- tilstand + live ---------------- */
  app.get('/api/state', auth, (req, res) => {
    res.json({
      serverNow: Date.now(),
      me: publicUser(req.user),
      config: config(),
      avdelinger: avdMap(),
      users: userNames(),
      brukere: q.bAll.all().map(rowOut),
    });
  });

  app.get('/api/events', auth, (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(`retry: 3000\ndata: ${JSON.stringify({ t: 'hello', serverNow: Date.now() })}\n\n`);
    const c = { res, uid: req.user.id, ...connInfo(req) };
    clients.add(c);
    req.on('close', () => clients.delete(c));
  });

  /* ---------------- infoskjermer (egen lenke per skjerm, uten innlogging) ---------------- */
  const hashEq = (a, b) => { const x = Buffer.from(tokenHash(a), 'hex'), y = Buffer.from(tokenHash(b), 'hex'); return x.length === y.length && timingSafeEqual(x, y); };
  const screenOnline = (sid) => [...clients].filter((c) => c.screen && c.sid === sid);
  function screenGuard(req, res) {
    const ip = req.ip || '';
    if (limiter.blocked(ip, 'skjerm')) throw new HttpError(429, 'For mange forsøk. Vent litt og prøv igjen.', 'rate_limited');
    const got = String(req.params.token || '');
    const scr = got.length >= 20 && got.length <= 100 ? q.screensAll.all().find((r) => hashEq(got, r.token)) : null;
    if (!scr) {
      limiter.fail(ip, 'skjerm');
      throw new HttpError(404, 'Skjermlenken er ugyldig eller slått av.', 'not_found');
    }
    // Feil IP gir samme svar som feil lenke, så ingen får bekreftet at lenken finnes.
    if (!ipAllowed(scr.allow, req.ip)) {
      limiter.fail(ip, 'skjerm');
      throw new HttpError(404, 'Skjermlenken er ugyldig eller slått av.', 'not_found');
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    return scr;
  }
  app.get('/api/screen/:token', (req, res) => {
    const scr = screenGuard(req, res);
    q.screenSeen.run(Date.now(), scr.id);
    res.json({
      serverNow: Date.now(),
      config: screenConfig(),
      avdelinger: avdMap(),
      users: screenUsers(),
      brukere: q.bAll.all().map(rowOut).map(screenRow),
    });
  });
  app.get('/api/screen/:token/events', (req, res) => {
    const scr = screenGuard(req, res);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(`retry: 3000\ndata: ${JSON.stringify({ t: 'hello', serverNow: Date.now() })}\n\n`);
    const c = { res, uid: null, screen: true, sid: scr.id, ...connInfo(req) };
    clients.add(c);
    q.screenSeen.run(Date.now(), scr.id);
    req.on('close', () => { clients.delete(c); q.screenSeen.run(Date.now(), scr.id); });
  });

  // Administrasjon (kun koordinator)
  const screenOut = (r) => {
    const conns = screenOnline(r.id).map((c) => ({ ip: c.ip, device: c.device, since: c.since }));
    return { id: r.id, name: r.name, token: r.token, allow: r.allow ? r.allow.split(',') : [], created_at: r.created_at, last_seen: conns.length ? Date.now() : r.last_seen, online: conns.length > 0, conns };
  };
  const screenName = (v) => {
    const n = String(v ?? '').trim().replace(/\s+/g, ' ');
    if (!n) throw new HttpError(400, 'Skriv inn et navn på skjermen.', 'bad_request');
    if (n.length > 40) throw new HttpError(400, 'Navnet kan være maks 40 tegn.', 'bad_request');
    return n;
  };
  const screenById = (id) => { const r = q.screenGet.get(Number(id)); if (!r) throw new HttpError(404, 'Fant ikke skjermen.', 'not_found'); return r; };
  const pushRefresh = (sid) => {
    let n = 0;
    for (const c of clients) if (c.screen && (sid == null || c.sid === sid)) { try { c.res.write(`data: ${JSON.stringify({ t: 'refresh' })}\n\n`); n++; } catch { /* ignore */ } }
    return n;
  };
  app.get('/api/screens', auth, admin, (req, res) => res.json({ screens: q.screensAll.all().map(screenOut) }));
  app.post('/api/screens', auth, admin, (req, res) => {
    const name = screenName(req.body?.name);
    if (q.screensAll.all().length >= 30) throw new HttpError(409, 'Maks 30 skjermer.', 'conflict');
    const id = Number(q.screenAdd.run(name, newToken(), Date.now()).lastInsertRowid);
    logEvent(req.user.id, null, 'infoskjerm opprettet', { id, name });
    res.json({ screen: screenOut(screenById(id)) });
  });
  // Må ligge før /:id
  app.post('/api/screens/refresh', auth, admin, (req, res) => res.json({ sent: pushRefresh(null) }));
  app.patch('/api/screens/:id', auth, admin, (req, res) => {
    const r = screenById(req.params.id);
    const body = req.body || {};
    if (body.name === undefined && body.allow === undefined) throw bad('Ingenting å endre.');
    if (body.name !== undefined) q.screenRename.run(screenName(body.name), r.id);
    if (body.allow !== undefined) {
      const list = parseAllow(Array.isArray(body.allow) ? body.allow.join(',') : body.allow).join(',');
      q.screenAllow.run(list, r.id);
      // Skjermer som nå står utenfor listen mister tilgangen med en gang
      for (const c of [...clients]) if (c.screen && c.sid === r.id && !ipAllowed(list, c.ip)) { try { c.res.end(); } catch { /* ignore */ } clients.delete(c); }
      logEvent(req.user.id, null, 'infoskjerm IP-begrensning endret', { id: r.id, name: r.name, allow: list });
    }
    res.json({ screen: screenOut(screenById(r.id)) });
  });
  app.post('/api/screens/:id/refresh', auth, admin, (req, res) => res.json({ sent: pushRefresh(screenById(req.params.id).id) }));
  app.post('/api/screens/:id/rotate', auth, admin, (req, res) => {
    const r = screenById(req.params.id);
    q.screenToken.run(newToken(), r.id);
    closeScreenClients(r.id); // gammel lenke slutter å virke med en gang
    logEvent(req.user.id, null, 'infoskjerm fikk ny lenke', { id: r.id, name: r.name });
    res.json({ screen: screenOut(screenById(r.id)) });
  });
  app.delete('/api/screens/:id', auth, admin, (req, res) => {
    const r = screenById(req.params.id);
    q.screenDel.run(r.id);
    closeScreenClients(r.id);
    logEvent(req.user.id, null, 'infoskjerm slettet', { id: r.id, name: r.name });
    res.json({ ok: true });
  });

  /* ---------------- migrering ---------------- */
  const loadRow = (id) => {
    const r = q.bGet.get(Number(id));
    if (!r) throw new HttpError(404, 'Fant ikke brukeren.', 'not_found');
    return r;
  };
  const claimedByOther = (r, uid, now) => r.claim_by && r.claim_by !== uid && r.claim_until > now;

  /** Slipp alle andre aktive reservasjoner brukeren har (én bruker om gangen). */
  function releaseOthers(uid, keepId, now, changed) {
    for (const { id } of q.bMyClaims.all(uid, now)) if (id !== keepId) { q.bRelease.run(now, id); changed.push(id); }
  }

  app.post('/api/next', auth, canWrite, (req, res) => {
    const uid = req.user.id;
    const avd = req.body?.avd == null || req.body.avd === '*' ? null : Number(req.body.avd);
    const exclude = req.body?.exclude == null ? null : Number(req.body.exclude);
    const changed = [];
    const result = tx(db, () => {
      const now = Date.now();
      const scope = avd == null ? '' : ' AND avd_id = ?';
      const args = avd == null ? [] : [avd];
      // Har jeg allerede en aktiv reservasjon i utvalget? Fortsett på den.
      const mine = db.prepare(`SELECT * FROM brukere WHERE status = 'ny' AND claim_by = ? AND claim_until > ?${scope}${exclude != null ? ' AND id <> ?' : ''} ORDER BY rad LIMIT 1`)
        .get(uid, now, ...args, ...(exclude != null ? [exclude] : []));
      if (mine) return { row: mine };
      const free = db.prepare(`SELECT * FROM brukere WHERE status = 'ny' AND (claim_by IS NULL OR claim_until <= ?)${scope} ORDER BY rad LIMIT 1`).get(now, ...args);
      if (!free) {
        const any = db.prepare(`SELECT COUNT(*) n FROM brukere WHERE status = 'ny'${scope}`).get(...args).n;
        return { row: null, busy: any > 0 };
      }
      releaseOthers(uid, free.id, now, changed);
      db.prepare('UPDATE brukere SET claim_by = ?, claim_until = ?, updated_at = ? WHERE id = ?').run(uid, now + CLAIM_MS, now, free.id);
      changed.push(free.id);
      logEvent(uid, free.id, 'reservert');
      return { row: q.bGet.get(free.id) };
    });
    pushRows(changed);
    res.json({ bruker: result.row ? rowOut(result.row) : null, busy: !!result.busy });
  });

  app.post('/api/brukere/:id/claim', auth, canWrite, (req, res) => {
    const uid = req.user.id, force = !!req.body?.force;
    const changed = [];
    const row = tx(db, () => {
      const now = Date.now();
      const r = loadRow(req.params.id);
      if (!force) {
        if (r.status !== 'ny') throw conflict('Brukeren er allerede behandlet.');
        if (claimedByOther(r, uid, now)) throw conflict('Noen andre jobber med denne brukeren.');
      }
      releaseOthers(uid, r.id, now, changed);
      if (r.status !== 'ny') {
        db.prepare(`UPDATE brukere SET status = 'ny', done_by = NULL, done_at = 0, claim_by = ?, claim_until = ?, updated_at = ? WHERE id = ?`).run(uid, now + CLAIM_MS, now, r.id);
        logEvent(uid, r.id, 'gjenåpnet', { fra: r.status });
      } else {
        db.prepare('UPDATE brukere SET claim_by = ?, claim_until = ?, updated_at = ? WHERE id = ?').run(uid, now + CLAIM_MS, now, r.id);
        logEvent(uid, r.id, claimedByOther(r, uid, now) ? 'overtatt' : 'reservert', claimedByOther(r, uid, now) ? { fra: r.claim_by } : null);
      }
      changed.push(r.id);
      return q.bGet.get(r.id);
    });
    pushRows(changed);
    res.json({ bruker: rowOut(row) });
  });

  // Lagre avkrysninger / notat underveis
  app.patch('/api/brukere/:id', auth, canWrite, (req, res) => {
    const uid = req.user.id, body = req.body || {};
    const row = tx(db, () => {
      const now = Date.now();
      const r = loadRow(req.params.id);
      if (claimedByOther(r, uid, now)) throw conflict('Noen andre har overtatt denne brukeren.');
      if (r.status !== 'ny' && req.user.role !== 'admin') throw conflict('Brukeren er allerede markert som behandlet.');
      let sjekk = {};
      try { sjekk = JSON.parse(r.sjekk || '{}'); } catch { /* ignore */ }
      if (body.sjekk && typeof body.sjekk === 'object') {
        for (const [k, v] of Object.entries(body.sjekk)) if (/^[\w-]{1,40}$/.test(k)) sjekk[k] = !!v;
      }
      const notat = typeof body.notat === 'string' ? vault.enc(body.notat.slice(0, 5000)) : r.notat;
      const ext = r.status === 'ny' ? { by: uid, until: now + CLAIM_MS } : { by: r.claim_by, until: r.claim_until };
      db.prepare('UPDATE brukere SET sjekk = ?, notat = ?, claim_by = ?, claim_until = ?, updated_at = ? WHERE id = ?')
        .run(JSON.stringify(sjekk), notat, ext.by, ext.until, now, r.id);
      // Revisjonslogg: hvem endret hva. Notatets innhold logges ikke her, bare at det ble endret.
      let before = {};
      try { before = JSON.parse(r.sjekk || '{}'); } catch { /* ignore */ }
      for (const k of Object.keys(sjekk)) if (!!before[k] !== sjekk[k]) logEvent(uid, r.id, 'sjekkliste endret', { punkt: k, på: sjekk[k] });
      if (typeof body.notat === 'string' && vault.dec(r.notat) !== body.notat.slice(0, 5000)) {
        // Notatet lagres mens man skriver. Slå sammen rask etterfølgende endringer fra samme person til én linje.
        const last = db.prepare('SELECT id, user_id, handling, at FROM logg WHERE bruker_id = ? ORDER BY id DESC LIMIT 1').get(r.id);
        if (last && last.handling === 'notat endret' && last.user_id === uid && now - last.at < 5 * 60 * 1000) db.prepare('UPDATE logg SET at = ? WHERE id = ?').run(now, last.id);
        else logEvent(uid, r.id, 'notat endret');
      }
      return q.bGet.get(r.id);
    });
    pushRows([row.id]);
    res.json({ bruker: rowOut(row) });
  });

  app.post('/api/brukere/:id/finish', auth, canWrite, (req, res) => {
    const uid = req.user.id, body = req.body || {};
    const status = body.status;
    if (status !== 'ferdig' && status !== 'avvik') throw bad('Ugyldig status.');
    const notat = typeof body.notat === 'string' ? body.notat.slice(0, 5000) : '';
    if (status === 'avvik' && !notat.trim()) throw bad('Skriv et notat om hva avviket gjelder.');
    const row = tx(db, () => {
      const now = Date.now();
      const r = loadRow(req.params.id);
      if (claimedByOther(r, uid, now)) throw conflict('Noen andre har overtatt denne brukeren.');
      if (r.status !== 'ny') throw conflict('Brukeren er allerede markert som behandlet.');
      const sjekk = {};
      if (body.sjekk && typeof body.sjekk === 'object') for (const [k, v] of Object.entries(body.sjekk)) if (/^[\w-]{1,40}$/.test(k)) sjekk[k] = !!v;
      db.prepare('UPDATE brukere SET status = ?, sjekk = ?, notat = ?, done_by = ?, done_at = ?, claim_by = NULL, claim_until = 0, updated_at = ? WHERE id = ?')
        .run(status, JSON.stringify(sjekk), vault.enc(notat), uid, now, now, r.id);
      logEvent(uid, r.id, status, status === 'avvik' ? { notat } : null);
      return q.bGet.get(r.id);
    });
    pushRows([row.id]);
    res.json({ bruker: rowOut(row) });
  });

  app.post('/api/brukere/:id/release', auth, canWrite, (req, res) => {
    const uid = req.user.id;
    const row = tx(db, () => {
      const r = loadRow(req.params.id);
      if (r.claim_by && r.claim_by !== uid && r.claim_until > Date.now()) throw conflict('Reservasjonen tilhører en annen.');
      q.bRelease.run(Date.now(), r.id);
      logEvent(uid, r.id, 'lagt tilbake');
      return q.bGet.get(r.id);
    });
    pushRows([row.id]);
    res.json({ bruker: rowOut(row) });
  });

  app.post('/api/brukere/:id/extend', auth, canWrite, (req, res) => {
    const uid = req.user.id;
    const row = tx(db, () => {
      const now = Date.now();
      const r = loadRow(req.params.id);
      if (r.status !== 'ny') throw conflict('Brukeren er allerede behandlet.');
      if (claimedByOther(r, uid, now)) throw conflict('Noen andre har overtatt denne brukeren.');
      db.prepare('UPDATE brukere SET claim_by = ?, claim_until = ?, updated_at = ? WHERE id = ?').run(uid, now + CLAIM_MS, now, r.id);
      return q.bGet.get(r.id);
    });
    pushRows([row.id]);
    res.json({ bruker: rowOut(row) });
  });

  // Gjenåpne (fra avviksliste) – legges tilbake i køen
  app.post('/api/brukere/:id/reopen', auth, canWrite, (req, res) => {
    const uid = req.user.id;
    const row = tx(db, () => {
      const r = loadRow(req.params.id);
      db.prepare(`UPDATE brukere SET status = 'ny', done_by = NULL, done_at = 0, claim_by = NULL, claim_until = 0, updated_at = ? WHERE id = ?`).run(Date.now(), r.id);
      logEvent(uid, r.id, 'gjenåpnet', { fra: r.status });
      return q.bGet.get(r.id);
    });
    pushRows([row.id]);
    res.json({ bruker: rowOut(row) });
  });

  app.get('/api/brukere/:id/logg', auth, (req, res) => {
    const rows = db.prepare('SELECT at, user_id, handling, detaljer FROM logg WHERE epj_id = (SELECT epj_id FROM brukere WHERE id = ?) ORDER BY at DESC, id DESC LIMIT 100').all(Number(req.params.id));
    res.json({ logg: rows.map((r) => ({ at: r.at, userId: r.user_id, handling: r.handling, detaljer: r.detaljer ? JSON.parse(vault.dec(r.detaljer)) : null })) });
  });

  // Logg med sidetall. where/args bygges av kallerne; EPJ-ID søkes som prefiks, og % og _ er ikke jokertegn.
  const LOGG_SIDE = 25;
  function loggSide(req, where, args) {
    const epj = String(req.query.epj ?? '').trim().slice(0, 60);
    if (epj) { where.push("l.epj_id LIKE ? ESCAPE '\\'"); args.push(epj.replace(/[\\%_]/g, (c) => '\\' + c) + '%'); }
    const side = req.query.side === undefined ? 1 : Number(req.query.side);
    if (!Number.isInteger(side) || side < 1 || side > 1e6) throw bad('Ugyldig side.');
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = db.prepare(`SELECT COUNT(*) n FROM logg l ${w}`).get(...args).n;
    const sider = Math.max(1, Math.ceil(total / LOGG_SIDE));
    const rows = db.prepare(`SELECT l.id, l.at, l.user_id, l.epj_id, l.handling, l.detaljer FROM logg l ${w} ORDER BY l.id DESC LIMIT ? OFFSET ?`).all(...args, LOGG_SIDE, (Math.min(side, sider) - 1) * LOGG_SIDE);
    const dec = (v) => { try { return v ? JSON.parse(vault.dec(v)) : null; } catch { return { feil: 'Kunne ikke dekrypteres' }; } };
    return { total, side: Math.min(side, sider), sider, logg: rows.map((r) => ({ id: r.id, at: r.at, userId: r.user_id, epjId: r.epj_id, handling: r.handling, detaljer: dec(r.detaljer) })) };
  }

  // Min egen historikk: hva jeg selv har gjort med hvilke EPJ-ID-er. Nyeste først.
  app.get('/api/me/logg', auth, (req, res) => res.json(loggSide(req, ['l.user_id = ?', 'l.epj_id IS NOT NULL'], [req.user.id])));

  // Revisjonslogg for koordinator: hvem har gjort hva med en gammel EPJ-ID. Nyeste først.
  app.get('/api/logg', auth, admin, (req, res) => {
    const where = [], args = [];
    if (req.query.alle !== '1') where.push('(l.epj_id IS NOT NULL OR l.bruker_id IS NOT NULL)');
    if (req.query.user) { const u = Number(req.query.user); if (!Number.isInteger(u)) throw bad('Ugyldig medarbeider.'); where.push('l.user_id = ?'); args.push(u); }
    res.json(loggSide(req, where, args));
  });

  /* ---------------- admin: oppsett, import, eksport ---------------- */
  app.put('/api/config', auth, admin, (req, res) => {
    const { tittel, sjekkliste } = req.body || {};
    if (typeof tittel !== 'string' || tittel.length > 200) throw bad('Ugyldig tittel.');
    if (!Array.isArray(sjekkliste) || sjekkliste.length > 50) throw bad('Ugyldig sjekkliste.');
    const list = [];
    const seen = new Set();
    for (const it of sjekkliste) {
      const id = String(it?.id || ''), tekst = String(it?.tekst || '').trim().slice(0, 300);
      if (!/^[\w-]{1,40}$/.test(id) || seen.has(id)) throw bad('Ugyldig sjekkpunkt-ID.');
      if (!tekst) continue;
      seen.add(id); list.push({ id, tekst });
    }
    tx(db, () => { q.setSetting.run('tittel', JSON.stringify(tittel.trim())); q.setSetting.run('sjekkliste', JSON.stringify(list)); });
    logEvent(req.user.id, null, 'oppsett endret');
    broadcast({ t: 'config', config: config() });
    res.json({ config: config() });
  });

  app.post('/api/import', auth, admin, (req, res) => {
    const input = req.body?.rows;
    if (!Array.isArray(input)) throw bad('Mangler rader.');
    const result = tx(db, () => {
      const total = q.bCount.get().n;
      let rad = q.bMaxRad.get().m;
      const now = Date.now();
      const avdCache = new Map();
      let inserted = 0, skipped = 0, empty = 0;
      const perAvd = {}; const nyeAvd = [];
      for (const x of input) {
        const id = String(x?.id ?? '').trim().slice(0, 100);
        if (!id) { empty++; continue; }
        if (q.bExists.get(id)) { skipped++; continue; }
        if (total + inserted >= MAX_BRUKERE) throw bad(`For mange brukere – maks ${MAX_BRUKERE} totalt.`);
        const navn = String(x?.avd ?? '').trim().slice(0, 150) || 'Uten avdeling';
        let avdId = avdCache.get(navn);
        if (avdId == null) {
          const ex = q.avdByName.get(navn);
          if (!ex) nyeAvd.push(navn);
          avdId = ex?.id ?? Number(q.avdIns.run(navn).lastInsertRowid);
          avdCache.set(navn, avdId);
        }
        q.bIns.run(id, avdId, ++rad, now, now);
        inserted++; perAvd[navn] = (perAvd[navn] || 0) + 1;
      }
      logEvent(req.user.id, null, 'import', { inserted, skipped });
      return { inserted, skipped, empty, perAvd, nyeAvd };
    });
    broadcast({ t: 'reload' });
    res.json(result);
  });

  app.post('/api/wipe', auth, admin, (req, res) => {
    if (req.body?.confirm !== 'SLETT') throw bad('Skriv SLETT for å bekrefte.');
    const n = tx(db, () => {
      const c = q.bCount.get().n;
      db.exec('DELETE FROM brukere; DELETE FROM avdelinger;');
      return c;
    });
    logEvent(req.user.id, null, 'slettet alle', { antall: n });
    broadcast({ t: 'reload' });
    res.json({ deleted: n });
  });

  // Full sikkerhetskopi av databasen (SQLite-fil). Kun koordinator. Inneholder passord-hasher,
  // så innloggingsøkter, ubrukte innloggingslenker og skjermlenken fjernes fra kopien.
  app.get('/api/backup', auth, admin, (req, res) => {
    const dir = mkdtempSync(join(tmpdir(), 'epj-backup-'));
    const file = join(dir, 'backup.sqlite');
    try {
      db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
      const copy = new DatabaseSync(file);
      try { copy.exec("DELETE FROM sessions; DELETE FROM login_tokens; DELETE FROM screens;"); copy.exec('VACUUM'); } finally { copy.close(); }
      const data = readFileSync(file);
      logEvent(req.user.id, null, 'sikkerhetskopi lastet ned');
      res.setHeader('Content-Type', 'application/vnd.sqlite3');
      res.setHeader('Content-Disposition', `attachment; filename="epj-migrering-backup-${new Date().toISOString().slice(0, 10)}.sqlite"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(data);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  app.get('/api/export.csv', auth, (req, res) => {
    const names = Object.fromEntries(userNames().map((u) => [u.id, u.name]));
    const avd = avdMap();
    const items = config().sjekkliste;
    const now = Date.now();
    const lbl = { ferdig: 'Ferdig', avvik: 'Avvik', pagar: 'Pågår', ny: 'Gjenstår' };
    const head = ['epj_id', 'avdeling', 'status', 'behandlet_av', 'tidspunkt', 'sjekket', 'notat'];
    const cell = (c) => { c = String(c ?? ''); if (/^[=+\-@\t\r]/.test(c)) c = "'" + c; return /[;"\n\r]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; };
    const fmtTime = (ms) => ms ? new Date(ms).toLocaleString('nb-NO', { timeZone: process.env.TZ || 'Europe/Oslo' }) : '';
    const lines = [head.join(';')];
    for (const r of db.prepare('SELECT * FROM brukere ORDER BY rad').all()) {
      const o = rowOut(r);
      const s = o.status !== 'ny' ? o.status : (o.claimBy && o.claimUntil > now ? 'pagar' : 'ny');
      const who = s === 'ferdig' || s === 'avvik' ? names[o.doneBy] : s === 'pagar' ? names[o.claimBy] : '';
      lines.push([o.epjId, avd[o.avd]?.navn, lbl[s], who, fmtTime(o.doneAt), `${items.filter((i) => o.sjekk[i.id]).length}/${items.length}`, (o.notat || '').replace(/\s+/g, ' ')].map(cell).join(';'));
    }
    logEvent(req.user.id, null, 'status eksportert (CSV)', { antall: lines.length - 1 });
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="epj-migrering-${date}.csv"`);
    res.send('﻿' + lines.join('\r\n'));
  });

  /* ---------------- admin: kontoer ---------------- */
  app.get('/api/users', auth, admin, (req, res) => {
    const counts = Object.fromEntries(db.prepare(`SELECT done_by id, COUNT(*) n FROM brukere WHERE status <> 'ny' AND done_by IS NOT NULL GROUP BY done_by`).all().map((r) => [r.id, r.n]));
    // «Online» = har appen åpen nå (aktiv live-forbindelse). Skjermlenker har uid null og teller ikke.
    const conns = new Map();
    for (const c of clients) if (c.uid != null) { if (!conns.has(c.uid)) conns.set(c.uid, []); conns.get(c.uid).push({ ip: c.ip, device: c.device, since: c.since }); }
    res.json({ users: q.allUsers.all().map((u) => ({ ...u, active: !!u.active, behandlet: counts[u.id] || 0, online: !!u.active && conns.has(u.id), conns: u.active ? conns.get(u.id) || [] : [] })) });
  });

  app.post('/api/users', auth, admin, async (req, res) => {
    const { username, name, role, password } = req.body || {};
    const err = validateUsername(username) || validatePassword(password)
      || (!String(name || '').trim() ? 'Skriv inn navn.' : null) || (!ROLES.includes(role) ? 'Ugyldig rolle.' : null);
    if (err) throw bad(err);
    if (q.userByName.get(username.trim())) throw conflict('Brukernavnet er allerede i bruk.');
    const id = Number(q.insUser.run(username.trim(), String(name).trim().slice(0, 100), await hashPassword(password), role, Date.now()).lastInsertRowid);
    logEvent(req.user.id, null, 'konto opprettet', { id, username, role });
    broadcast({ t: 'users', users: userNames() });
    res.json({ user: publicUser(q.userById.get(id)) });
  });

  // Lag en engangslenke (24 t) som logger personen inn på én enhet. Ny lenke erstatter eldre ubrukte.
  app.post('/api/users/:id/login-link', auth, admin, (req, res) => {
    const id = Number(req.params.id);
    const u = q.userById.get(id);
    if (!u) throw new HttpError(404, 'Fant ikke kontoen.', 'not_found');
    if (!u.active) throw conflict('Kontoen er deaktivert.');
    const tok = newToken(), now = Date.now();
    tx(db, () => { q.tokPurge.run(now); q.tokDelUser.run(id); q.tokIns.run(tokenHash(tok), id, req.user.id, now, now + LOGIN_LINK_MS); });
    logEvent(req.user.id, null, 'innloggingslenke laget', { id });
    res.json({ token: tok, expires_at: now + LOGIN_LINK_MS });
  });

  app.patch('/api/users/:id', auth, admin, async (req, res) => {
    const id = Number(req.params.id);
    const u = q.userById.get(id);
    if (!u) throw new HttpError(404, 'Fant ikke kontoen.', 'not_found');
    const { name, role, active, password } = req.body || {};
    const upd = {};
    if (name !== undefined) { if (!String(name).trim()) throw bad('Skriv inn navn.'); upd.name = String(name).trim().slice(0, 100); }
    if (role !== undefined) { if (!ROLES.includes(role)) throw bad('Ugyldig rolle.'); upd.role = role; }
    if (active !== undefined) upd.active = active ? 1 : 0;
    if (password !== undefined) { const e = validatePassword(password); if (e) throw bad(e); upd.pw = await hashPassword(password); }
    tx(db, () => {
      const demote = (upd.role && upd.role !== 'admin') || upd.active === 0;
      if (demote && u.role === 'admin') {
        const others = db.prepare(`SELECT COUNT(*) n FROM users WHERE role = 'admin' AND active = 1 AND id <> ?`).get(id).n;
        if (!others) throw conflict('Det må finnes minst én aktiv koordinator.');
      }
      for (const [k, v] of Object.entries(upd)) db.prepare(`UPDATE users SET ${k} = ? WHERE id = ?`).run(v, id);
      if (upd.active === 0 || upd.pw) {
        if (id === req.user.id && upd.pw) q.sessDelUserExcept.run(id, req.sessToken); else q.sessDelUser.run(id);
        q.tokDelUser.run(id); // ubrukte innloggingslenker dør sammen med sesjonene
      }
      if (upd.active === 0) {
        // slipp reservasjoner kontoen holder
        db.prepare(`UPDATE brukere SET claim_by = NULL, claim_until = 0, updated_at = ? WHERE claim_by = ? AND status = 'ny'`).run(Date.now(), id);
      }
    });
    logEvent(req.user.id, null, 'konto endret', { id, felt: Object.keys(upd).filter((k) => k !== 'pw').concat(upd.pw ? ['passord'] : []) });
    if (upd.active === 0 || (upd.pw && id !== req.user.id)) kickUser(id);
    if (upd.active === 0) broadcast({ t: 'reload' });
    broadcast({ t: 'users', users: userNames() });
    // rolleendring: be klienten til kontoen hente /api/me på nytt
    if (upd.role) for (const c of clients) if (c.uid === id) { try { c.res.write(`data: {"t":"me"}\n\n`); } catch { /* ignore */ } }
    const out = q.userById.get(id);
    res.json({ user: { ...publicUser(out), active: !!out.active } });
  });

  /* ---------------- statiske filer ---------------- */
  app.use('/api', (req, res, next) => next(new HttpError(404, 'Ukjent API-kall.', 'not_found')));
  const QR_FILE = join(dirname(fileURLToPath(import.meta.resolve('qrcode-generator'))), 'qrcode.js');
  app.get('/vendor/qrcode.js', (req, res) => res.sendFile(QR_FILE, { maxAge: '7d' }));
  // QR-leser (jsQR) til skanning av innloggings-QR på innloggingssiden. Lastes først når kameraet åpnes.
  const JSQR_FILE = fileURLToPath(import.meta.resolve('jsqr'));
  app.get('/vendor/jsQR.js', (req, res) => res.sendFile(JSQR_FILE, { maxAge: '7d' }));
  const XLSX_FILE = join(dirname(fileURLToPath(import.meta.resolve('xlsx/xlsx.mjs'))), 'dist', 'xlsx.full.min.js');
  app.get('/vendor/xlsx.full.min.js', (req, res) => res.sendFile(XLSX_FILE, { maxAge: '7d' }));
  // no-cache = nettleseren spør alltid serveren (ETag), så oppdateringer vises med en gang
  app.use(express.static(PUBLIC_DIR, { index: 'index.html', setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));
  app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(join(PUBLIC_DIR, 'index.html')) : next()));

  // feilhåndtering
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err?.type === 'entity.too.large') err = bad('Fila er for stor.');
    if (err?.type === 'entity.parse.failed') err = bad('Ugyldig JSON.');
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Noe gikk galt på serveren.' : err.message, code: err.code || 'error' });
  });

  app.close = () => { clearInterval(heartbeat); for (const c of clients) { try { c.res.end(); } catch { /* ignore */ } } clients.clear(); };
  return app;
}
