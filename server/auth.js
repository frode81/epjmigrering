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
  constructor(db, max = 10, windowMs = 15 * 60e3, maxRows = 20000) { this.db = db; this.max = max; this.windowMs = windowMs; this.maxRows = maxRows; this.full = false; }
  key(ip, user) { return tokenHash(ip + '|' + String(user || '').toLowerCase()); }
  /** Teller et forsøk atomisk FØR det trege passordsjekket, slik at parallelle forsøk ikke slipper forbi grensen. Returnerer false når grensen er nådd. Kall ok() ved vellykket innlogging. */
  async take(ip, user) {
    const now = Date.now();
    const key = this.key(ip, user);
    // Tabellen har et tak: når den er full, får bare nøkler som allerede finnes telle videre. Nye nøkler avvises (fail closed),
    // så en angriper med tilfeldige brukernavn ikke kan vokse tabellen i det uendelige. Flagget oppdateres ved opprydding.
    const known = !!(await this.db.get('SELECT 1 FROM rate_limits WHERE key = ?', [key]));
    if (this.full && !known) {
      // Ryd utløpte rader før vi avviser en ny nøkkel, ellers kan tabellen stå full av utløpte rader og låse ute alle.
      await this.db.run('DELETE FROM rate_limits WHERE until < ?', [now]);
      this.full = (await this.db.get('SELECT COUNT(*) n FROM rate_limits')).n >= this.maxRows;
      if (this.full) return false;
    }
    const [r] = await this.db.all(
      `INSERT INTO rate_limits(key, n, until) VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET n = CASE WHEN until < ? THEN 1 ELSE n + 1 END, until = CASE WHEN until < ? THEN excluded.until ELSE until END
       RETURNING n`,
      [key, now + this.windowMs, now, now]);
    if (Math.random() < 0.02) {
      await this.db.run('DELETE FROM rate_limits WHERE until < ?', [now]);
      this.full = (await this.db.get('SELECT COUNT(*) n FROM rate_limits')).n >= this.maxRows;
    }
    return r.n <= this.max;
  }
  async ok(ip, user) { await this.db.run('DELETE FROM rate_limits WHERE key = ?', [this.key(ip, user)]); }
}
