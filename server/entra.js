// Innlogging med Microsoft Entra ID (OpenID Connect, «authorization code»-flyt med PKCE og klienthemmelighet).
// Brukes av app.js både i Docker/Node og på Cloudflare Workers (jose bruker WebCrypto, som finnes begge steder).
//
// Innstillinger (miljøvariabler):
//   INNLOGGING            passord | entra | begge. Tom: «begge» når Entra er satt opp, ellers «passord».
//   ENTRA_TENANT_ID       katalog-ID (GUID) til kommunens Entra ID
//   ENTRA_CLIENT_ID       program-ID (GUID) til app-registreringen
//   ENTRA_CLIENT_SECRET   klienthemmelighet (hemmelighet: Workers secret / fil i Docker)
//   ENTRA_OKT_TIMER       hvor lenge en Microsoft-innlogging varer, i timer (standard 12)
//   PUBLIC_URL            appens adresse, f.eks. https://migrering.kommune.no (valgfri; ellers brukes adressen i forespørselen)
//   ENTRA_AUTHORITY       standard https://login.microsoftonline.com (endres bare for testing eller nasjonale skyer)
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { randomBytes, createHash } from 'node:crypto';

export const LOGIN_MODES = ['passord', 'entra', 'begge'];
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v) => (v == null ? '' : String(v).trim());
/** Fjerner skråstreker på slutten av en adresse (uten regex, så lange strenger ikke gir treg backtracking). */
const utenSkraastrek = (s) => { let n = s.length; while (n > 0 && s[n - 1] === '/') n--; return s.slice(0, n); };

/**
 * Leser innstillingene for innlogging. Ugyldige eller ufullstendige verdier stopper oppstarten, så appen aldri
 * kjører med en innloggingsmåte som ikke virker. Returnerer { passord: bool, entra: null | {...} }.
 */
export function parseLoginConfig(env = {}) {
  const tenant = str(env.ENTRA_TENANT_ID), clientId = str(env.ENTRA_CLIENT_ID), secret = str(env.ENTRA_CLIENT_SECRET);
  const any = !!(tenant || clientId || secret);
  let mode = str(env.INNLOGGING).toLowerCase();
  if (!mode) mode = any ? 'begge' : 'passord';
  if (!LOGIN_MODES.includes(mode)) throw new Error('INNLOGGING må være «passord», «entra» eller «begge».');
  if (mode === 'passord') return { mode, passord: true, entra: null };

  const missing = [!tenant && 'ENTRA_TENANT_ID', !clientId && 'ENTRA_CLIENT_ID', !secret && 'ENTRA_CLIENT_SECRET'].filter(Boolean);
  if (missing.length) throw new Error(`INNLOGGING=${mode} krever ${missing.join(', ')}.`);
  if (!GUID.test(tenant)) throw new Error('ENTRA_TENANT_ID må være katalog-ID-en (en GUID), ikke domenenavnet.');
  if (!GUID.test(clientId)) throw new Error('ENTRA_CLIENT_ID må være program-ID-en (en GUID).');

  const hours = str(env.ENTRA_OKT_TIMER) === '' ? 12 : Number(str(env.ENTRA_OKT_TIMER));
  if (!Number.isInteger(hours) || hours < 1 || hours > 336) throw new Error('ENTRA_OKT_TIMER må være et heltall mellom 1 og 336.');

  let publicUrl = utenSkraastrek(str(env.PUBLIC_URL));
  if (publicUrl) {
    let u; try { u = new URL(publicUrl); } catch { u = null; }
    const local = u && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
    if (!u || u.pathname !== '/' || u.search || u.hash || !(u.protocol === 'https:' || (local && u.protocol === 'http:'))) {
      throw new Error('PUBLIC_URL må være en https-adresse uten sti, f.eks. https://migrering.kommune.no');
    }
    publicUrl = u.origin;
  }
  const authority = utenSkraastrek(str(env.ENTRA_AUTHORITY) || 'https://login.microsoftonline.com');
  return {
    mode, passord: mode === 'begge',
    entra: { tenant: tenant.toLowerCase(), clientId: clientId.toLowerCase(), secret, sessionMs: hours * 3600e3, publicUrl, authority },
  };
}

/**
 * App-roller fra Entra (claimet «roles») → rolle i appen. Har personen flere roller, gjelder den med mest tilgang.
 * Verdiene som defineres i app-registreringen: Koordinator, Medarbeider og Leser (store/små bokstaver spiller ingen rolle).
 */
export function roleFromClaims(roles) {
  const set = new Set((Array.isArray(roles) ? roles : []).map((r) => String(r).trim().toLowerCase()));
  if (set.has('koordinator') || set.has('admin')) return 'admin';
  if (set.has('medarbeider')) return 'medarbeider';
  if (set.has('leser')) return 'leser';
  return null;
}

const b64url = (buf) => Buffer.from(buf).toString('base64url');

export class EntraClient {
  constructor(cfg, fetchImpl = (...a) => fetch(...a)) {
    this.cfg = cfg;
    this.fetch = fetchImpl;
    this.base = `${cfg.authority}/${cfg.tenant}`;
    this.issuer = `${this.base}/v2.0`;
    this.jwks = createRemoteJWKSet(new URL(`${this.base}/discovery/v2.0/keys`), { timeoutDuration: 10000 });
  }

  /** Adressen innloggingen starter på, og verdien som lagres i en kortlivd cookie (state, nonce og PKCE-nøkkel). */
  start(redirectUri) {
    const state = b64url(randomBytes(24)), nonce = b64url(randomBytes(24)), verifier = b64url(randomBytes(32));
    const challenge = b64url(createHash('sha256').update(verifier).digest());
    const q = new URLSearchParams({
      client_id: this.cfg.clientId, response_type: 'code', redirect_uri: redirectUri, response_mode: 'query',
      scope: 'openid profile email', state, nonce, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account',
    });
    return { url: `${this.base}/oauth2/v2.0/authorize?${q}`, cookie: `${state}.${nonce}.${verifier}` };
  }

  /**
   * Fullfører innloggingen: sjekker state mot cookien, henter ID-tokenet med koden og kontrollerer signatur, utsteder,
   * mottaker, utløp, nonce og katalog. Returnerer { oid, name, upn, email, roles }. Kaster ved enhver feil.
   */
  async finish({ code, state, cookie, redirectUri }) {
    const [cState, nonce, verifier] = String(cookie || '').split('.');
    if (!cState || !nonce || !verifier || typeof state !== 'string' || state !== cState) throw new Error('state stemmer ikke (utløpt eller startet i en annen fane)');
    if (typeof code !== 'string' || !code || code.length > 4000) throw new Error('mangler kode');
    const res = await this.fetch(`${this.base}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.cfg.clientId, client_secret: this.cfg.secret, grant_type: 'authorization_code',
        code, redirect_uri: redirectUri, code_verifier: verifier, scope: 'openid profile email',
      }),
      signal: AbortSignal.timeout(10000),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || typeof body.id_token !== 'string') throw new Error(`token-endepunktet svarte ${res.status}: ${body.error || ''} ${String(body.error_description || '').split('\n')[0]}`);
    const { payload: p } = await jwtVerify(body.id_token, this.jwks, {
      issuer: this.issuer, audience: this.cfg.clientId, algorithms: ['RS256'], clockTolerance: 120,
    });
    if (p.nonce !== nonce) throw new Error('nonce stemmer ikke');
    if (String(p.tid || '').toLowerCase() !== this.cfg.tenant) throw new Error('feil katalog (tid)');
    if (typeof p.oid !== 'string' || !GUID.test(p.oid)) throw new Error('mangler oid');
    return {
      oid: p.oid.toLowerCase(),
      name: str(p.name),
      upn: str(p.preferred_username).toLowerCase(),
      email: str(p.email).toLowerCase(),
      roles: Array.isArray(p.roles) ? p.roles : [],
    };
  }
}
