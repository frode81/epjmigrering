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

/**
 * Innloggingsbegrensning: maks 10 feil per IP/brukernavn per 15 min. Telleren ligger i databasen (tabellen rate_limits),
 * slik at den virker på tvers av prosesser, containere og Cloudflare-isolater. Nøkkelen er en SHA-256 av «ip|bruker»,
 * så hverken IP-adresser eller brukernavn lagres i klartekst.
 */
export class LoginLimiter {
  constructor(db, max = 10, windowMs = 15 * 60e3) { this.db = db; this.max = max; this.windowMs = windowMs; }
  key(ip, user) { return tokenHash(ip + '|' + String(user || '').toLowerCase()); }
  async blocked(ip, user) {
    const e = await this.db.get('SELECT n, until FROM rate_limits WHERE key = ?', [this.key(ip, user)]);
    return !!e && Date.now() <= e.until && e.n >= this.max;
  }
  async fail(ip, user) {
    const now = Date.now();
    await this.db.run(
      `INSERT INTO rate_limits(key, n, until) VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET n = CASE WHEN until < ? THEN 1 ELSE n + 1 END, until = CASE WHEN until < ? THEN excluded.until ELSE until END`,
      [this.key(ip, user), now + this.windowMs, now, now]);
    // Rydd utløpte oppføringer av og til, så tabellen holder seg liten selv om noen prøver tusenvis av brukernavn.
    if (Math.random() < 0.02) await this.db.run('DELETE FROM rate_limits WHERE until < ?', [now]);
  }
  /** Teller et forsøk atomisk FØR det trege passordsjekket, slik at parallelle forsøk ikke slipper forbi grensen. Returnerer false når grensen er nådd. Kall ok() ved vellykket innlogging. */
  async take(ip, user) {
    const now = Date.now();
    const [r] = await this.db.all(
      `INSERT INTO rate_limits(key, n, until) VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET n = CASE WHEN until < ? THEN 1 ELSE n + 1 END, until = CASE WHEN until < ? THEN excluded.until ELSE until END
       RETURNING n`,
      [this.key(ip, user), now + this.windowMs, now, now]);
    if (Math.random() < 0.02) await this.db.run('DELETE FROM rate_limits WHERE until < ?', [now]);
    return r.n <= this.max;
  }
  async ok(ip, user) { await this.db.run('DELETE FROM rate_limits WHERE key = ?', [this.key(ip, user)]); }
}
