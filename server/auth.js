import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const KEYLEN = 64;
const N = 16384, R = 8, P = 1;

export const ROLES = ['admin', 'medarbeider', 'leser'];
export const SESSION_MS = 14 * 24 * 3600e3;
export const LOGIN_LINK_MS = 24 * 3600e3;
export const COOKIE = 'epjmig_sid';

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = await scryptAsync(pw, salt, KEYLEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(pw, stored) {
  try {
    const [alg, n, r, p, salt, hash] = String(stored).split('$');
    if (alg !== 'scrypt') return false;
    const expected = Buffer.from(hash, 'base64');
    const key = await scryptAsync(pw, Buffer.from(salt, 'base64'), expected.length, { N: +n, r: +r, p: +p });
    return timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

export function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Passordet må ha minst 8 tegn.';
  if (pw.length > 200) return 'Passordet er for langt.';
  return null;
}

export function validateUsername(u) {
  if (typeof u !== 'string' || !/^[A-Za-z0-9._@-]{2,60}$/.test(u)) return 'Brukernavn kan bare inneholde bokstaver (a–z), tall og . _ - @ (2–60 tegn).';
  return null;
}

export const newToken = () => randomBytes(32).toString('base64url');
export const tokenHash = (t) => createHash('sha256').update(String(t)).digest('hex');

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (!k) continue;
    const raw = part.slice(i + 1).trim();
    try { out[k] = decodeURIComponent(raw); } catch { out[k] = raw; } // ugyldig %-koding skal ikke gi 500
  }
  return out;
}

/** Enkel innloggingsbegrensning i minnet: maks 10 feil per IP/brukernavn per 15 min. */
export class LoginLimiter {
  constructor(max = 10, windowMs = 15 * 60e3) { this.max = max; this.windowMs = windowMs; this.m = new Map(); }
  key(ip, user) { return ip + '|' + String(user || '').toLowerCase(); }
  blocked(ip, user) {
    const e = this.m.get(this.key(ip, user));
    if (!e) return false;
    if (Date.now() > e.until) { this.m.delete(this.key(ip, user)); return false; }
    return e.n >= this.max;
  }
  /** Rydd utløpte oppføringer og hold minnebruken begrenset, selv om noen prøver tusenvis av ulike brukernavn. */
  sweep() {
    const now = Date.now();
    for (const [k, e] of this.m) if (now > e.until) this.m.delete(k);
    while (this.m.size > 20000) this.m.delete(this.m.keys().next().value);
  }
  fail(ip, user) {
    if (this.m.size > 10000) this.sweep();
    const k = this.key(ip, user);
    const e = this.m.get(k);
    if (!e || Date.now() > e.until) this.m.set(k, { n: 1, until: Date.now() + this.windowMs });
    else e.n++;
  }
  ok(ip, user) { this.m.delete(this.key(ip, user)); }
}
