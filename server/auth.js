import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { isIP } from 'node:net';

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

/** Startpassord som er lett å lese og skrive av fra en lapp: 12 tegn uten tegn som ligner hverandre (0/o, 1/l/i), f.eks. «k7mq-x2pt-9hcd». */
export function startPassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789'; // 31 tegn
  let out = '';
  while (out.length < 12) for (const b of randomBytes(16)) if (b < 248 && out.length < 12) out += abc[b % 31]; // 248 = 8·31: ingen skjevhet
  return out.match(/.{4}/g).join('-');
}

/** Brukernavn laget av et fullt navn: «Kari Ånes Nordmann» → «kari.nordmann». Kun a–z, 0–9 og punktum. */
export function usernameFrom(name) {
  const words = String(name || '').toLowerCase().replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'aa')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  if (!words.length) return '';
  return (words.length > 1 ? words[0] + '.' + words[words.length - 1] : words[0]).slice(0, 55);
}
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
 * Hvilken «avsender» en IP-adresse regnes som i begrensningen per IP. IPv4 telles per adresse. IPv6 telles per /64,
 * siden én tilkobling ofte disponerer et helt /64-nett og ellers kunne bytte adresse for hvert forsøk.
 */
export function ipScope(ip) {
  const s = String(ip || '');
  if (isIP(s) !== 6) return s;
  const groups = (part) => (part ? part.split(':').flatMap((g) => (g.includes('.') ? ['0', '0'] : [g])) : []);
  const [head, tail] = s.includes('::') ? s.split('::') : [s, null];
  const h = groups(head), t = tail == null ? [] : groups(tail);
  const full = tail == null ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
  return full.slice(0, 4).map((g) => Number.parseInt(g, 16).toString(16)).join(':') + '::/64';
}

/**
 * Innloggingsbegrensning med to tellere, begge i databasen (tabellen rate_limits), slik at de virker på tvers av prosesser,
 * containere og Cloudflare-isolater. Nøklene er SHA-256, så hverken IP-adresser eller brukernavn lagres i klartekst.
 *   * per IP og brukernavn: maks `max` feil per `windowMs` (beskytter én konto)
 *   * per IP (IPv6: per /64): maks `ipMax` feil per `windowMs`, uansett brukernavn. Stopper passordspraying mot mange
 *     kontoer og at én avsender kan sende ubegrenset mange forsøk (hvert forsøk koster en scrypt-beregning).
 * Vellykkede forsøk teller ikke: ok() sletter telleren for IP og brukernavn og trekker forsøket fra IP-telleren.
 */
export class LoginLimiter {
  constructor(db, max = 10, windowMs = 15 * 60e3, maxRows = 20000, ipMax = 100) {
    this.db = db; this.max = max; this.windowMs = windowMs; this.maxRows = maxRows; this.ipMax = ipMax; this.full = false;
  }
  key(ip, user) { return tokenHash(ip + '|' + String(user || '').toLowerCase()); }
  ipKey(ip) { return tokenHash('ip|' + ipScope(ip)); }
  /** Øker telleren for nøkkelen atomisk (ny periode hvis den gamle er utløpt) og returnerer den nye verdien. */
  async #bump(key, now) {
    const [r] = await this.db.all(
      `INSERT INTO rate_limits(key, n, until) VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET n = CASE WHEN rate_limits.until < ? THEN 1 ELSE rate_limits.n + 1 END,
         until = CASE WHEN rate_limits.until < ? THEN excluded.until ELSE rate_limits.until END
       RETURNING n`,
      [key, now + this.windowMs, now, now]);
    return r.n;
  }
  async #cleanup(now) {
    await this.db.run('DELETE FROM rate_limits WHERE until < ?', [now]);
    this.full = (await this.db.get('SELECT COUNT(*) n FROM rate_limits')).n >= this.maxRows;
  }
  /** Teller et forsøk atomisk FØR det trege passordsjekket, slik at parallelle forsøk ikke slipper forbi grensen. Returnerer false når en grense er nådd. Kall ok() ved vellykket forsøk. */
  async take(ip, user) {
    const now = Date.now();
    // Grensen per IP gjelder alltid. Den gir én rad per avsender, så den kan ikke brukes til å fylle tabellen.
    // Et forsøk som avvises, telles ikke: det koster ingen passordsjekk, og ellers ville avviste forsøk holdt telleren oppe
    // til perioden var ute. Da kunne en topp med mange innlogginger samtidig fra én IP (NAT) stenge alle ute i 15 minutter.
    const ipKey = this.ipKey(ip);
    const undo = () => this.db.run('UPDATE rate_limits SET n = n - 1 WHERE key = ? AND n > 0', [ipKey]).then(() => false);
    if ((await this.#bump(ipKey, now)) > this.ipMax) return undo();
    const key = this.key(ip, user);
    if (this.full && !(await this.db.get('SELECT 1 FROM rate_limits WHERE key = ?', [key]))) {
      // Tabellen har et tak, så en angriper med tilfeldige brukernavn ikke kan vokse den i det uendelige. Når den er full,
      // lages ingen nye rader per brukernavn, men forsøket slippes gjennom og begrenses bare av telleren per IP.
      // Tidligere ble slike forsøk avvist, og da kunne én avsender stenge alle andre ute fra innloggingen.
      await this.#cleanup(now);
      if (this.full) return true;
    }
    const n = await this.#bump(key, now);
    if (Math.random() < 0.02) await this.#cleanup(now); // NOSONAR: bare tilfeldig opprydding, ingen hemmelighet
    return n <= this.max || undo();
  }
  async ok(ip, user) {
    await this.db.batch([
      ['DELETE FROM rate_limits WHERE key = ?', [this.key(ip, user)]],
      ['UPDATE rate_limits SET n = n - 1 WHERE key = ? AND n > 0', [this.ipKey(ip)]],
    ]);
  }
}
