// Oppstart for Cloudflare Workers med D1. Docker/Node bruker index.js; selve appen (app.js) er den samme.
//   env.DB      D1-database (migrations/ kjøres med `wrangler d1 migrations apply`)
//   env.HUB     Durable Object som holder live-forbindelsene (Worker-isolater deler ikke minne)
//   env.ASSETS  statiske filer (public/ + vendor/, bygd av scripts/build-assets.js)
//   env.DATA_KEY (secret), env.ALLOW_IPS, env.COOKIE_SECURE, env.TZ
//   env.INNLOGGING, env.ENTRA_TENANT_ID, env.ENTRA_CLIENT_ID, env.ENTRA_CLIENT_SECRET (secret), env.ENTRA_OKT_TIMER, env.PUBLIC_URL
import { DurableObject } from 'cloudflare:workers';
import { createApp } from './app.js';
import { d1Db } from './d1.js';
import { HubCore } from './hub.js';

/** Durable Object med alle åpne SSE-forbindelser. Det finnes én, med navnet «main». */
export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.core = new HubCore({ onScreenClose: (sid) => env.DB.prepare('UPDATE screens SET last_seen = ? WHERE id = ?').bind(Date.now(), sid).run() });
  }
  fetch(req) {
    const q = new URL(req.url).searchParams;
    const num = (k) => (q.has(k) ? Number(q.get(k)) : null);
    return this.core.connect({ uid: num('uid'), screen: q.get('screen') === '1', sid: num('sid'), ip: q.get('ip') || '', device: q.get('device') || undefined, sess: q.get('sess') || null, until: num('until') });
  }
  broadcast(msg) { this.core.broadcast(msg); }
  kick(uid, except) { this.core.kick(uid, except ?? null); }
  kickSession(sess) { this.core.kickSession(sess); }
  me(uid) { this.core.me(uid); }
  closeScreens(sid) { this.core.closeScreens(sid); }
  refresh(sid) { return this.core.refresh(sid); }
  dropDisallowed(sid, allow) { this.core.dropDisallowed(sid, allow); }
  presence() { return this.core.presence(); }
}

/** Samme grensesnitt som HubCore, men kallene går til Durable Objecten. En feil der skal ikke velte en forespørsel som allerede er lagret. */
function hubClient(env) {
  const stub = () => env.HUB.get(env.HUB.idFromName('main'));
  const safe = (fallback, fn) => async (...a) => { try { return await fn(stub(), ...a); } catch (e) { console.error('hub:', e); return fallback; } };
  return {
    connect: ({ uid, screen, sid, ip, device, sess, until }) => {
      const q = new URLSearchParams({ ip: ip || '', device: device || '' });
      if (uid != null) q.set('uid', uid);
      if (screen) q.set('screen', '1');
      if (sid != null) q.set('sid', sid);
      if (sess != null) q.set('sess', sess); // hash av økten, ikke selve tokenet
      if (until != null) q.set('until', until);
      return stub().fetch('https://hub/connect?' + q);
    },
    broadcast: safe(undefined, (s, m) => s.broadcast(m)),
    kick: safe(undefined, (s, uid, except) => s.kick(uid, except)),
    kickSession: safe(undefined, (s, sess) => s.kickSession(sess)),
    me: safe(undefined, (s, uid) => s.me(uid)),
    closeScreens: safe(undefined, (s, sid) => s.closeScreens(sid)),
    refresh: safe(0, (s, sid) => s.refresh(sid)),
    dropDisallowed: safe(undefined, (s, sid, allow) => s.dropDisallowed(sid, allow)),
    presence: safe({ users: {}, screens: {} }, (s) => s.presence()),
  };
}

let appPromise = null;
const getApp = (env) => {
  if (!appPromise) {
    // Uten DATA_KEY lagres notater og skjermlenker i klartekst. Oppstarten stoppes ikke, men det skal synes i Workers-loggen.
    if (!env.DATA_KEY) console.warn('DATA_KEY mangler: notater og skjermlenker lagres i klartekst. Legg inn nøkkelen med «npx wrangler secret put DATA_KEY».');
    appPromise = createApp(d1Db(env.DB), {
      hub: hubClient(env),
      assets: (req) => env.ASSETS.fetch(req),
      socketIp: (c) => c.req.header('cf-connecting-ip') ?? '', // satt av Cloudflare, kan ikke forfalskes av klienten
      dataKey: env.DATA_KEY,
      secureCookie: env.COOKIE_SECURE !== '0',
      allowIps: env.ALLOW_IPS,
      loginIpMax: env.LOGIN_IP_MAX,
      login: env, // INNLOGGING, ENTRA_* og PUBLIC_URL (se entra.js)
      tz: env.TZ || 'Europe/Oslo',
    });
  }
  return appPromise.catch((e) => { appPromise = null; throw e; });
};

export default {
  async fetch(request, env, ctx) {
    let app;
    try { app = await getApp(env); }
    catch (e) {
      // Feil nøkkel, ugyldig ALLOW_IPS eller migreringer som ikke er kjørt: appen skal ikke starte halvveis.
      console.error('Kan ikke starte: ' + e.message);
      return new Response('Tjenesten er ikke riktig satt opp. Se loggen i Cloudflare.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    return app.fetch(request, env, ctx);
  },
};
