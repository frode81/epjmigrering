// IP-hjelpere som fungerer likt i Node og Cloudflare Workers (node:net støttes med nodejs_compat).
import { BlockList, isIP } from 'node:net';
import { bad } from './errors.js';

// Azure App Service sender X-Forwarded-For med port («203.0.113.5:54321», «[2001:db8::1]:54321»); porten fjernes.
export const normIp = (ip) => {
  ip = String(ip || '').trim();
  const p = /^(\d+\.\d+\.\d+\.\d+):\d+$/.exec(ip) || /^\[([^\]]+)\](?::\d+)?$/.exec(ip);
  if (p) ip = p[1];
  ip = ip.split('%')[0];
  const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  return m ? m[1] : ip;
};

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
export function ipAllowed(allow, ip) {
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

/**
 * TRUST_PROXY: «1» (antall proxyer foran appen), «true» (stol på alle ledd) eller en liste med IP-er/nettverk
 * og nøkkelordene loopback / linklocal / uniquelocal, f.eks. «10.0.0.0/8, loopback». Tom = ingen proxy.
 * Returnerer null, et tall, true eller en liste som kan gis til clientIp().
 */
export function parseTrustProxy(v) {
  if (v === undefined || v === null || v === false) return null;
  if (v === true || typeof v === 'number') return v || null;
  const s = String(v).trim();
  if (!s || s === '0' || s === 'false') return null;
  if (s === 'true') return true;
  if (/^\d+$/.test(s)) return Number(s);
  const kw = { loopback: ['127.0.0.0/8', '::1/128'], linklocal: ['169.254.0.0/16', 'fe80::/10'], uniquelocal: ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', 'fc00::/7'] }; // NOSONAR: faste nett er nettopp det som skal kjennes igjen
  return parseAllow(s.split(/[\s,;]+/).filter(Boolean).flatMap((p) => kw[p] || [p]).join(','));
}

/** Klientens IP: socket-adressen, eller X-Forwarded-For lest fra høyre så langt proxyene er betrodde. */
export function clientIp(socketIp, xff, trust) {
  const sock = normIp(socketIp);
  if (!trust || !xff) return sock;
  const chain = [sock, ...String(xff).split(',').map((s) => normIp(s)).filter(Boolean).reverse()];
  const trusted = (addr, i) => (trust === true ? true : typeof trust === 'number' ? i < trust : ipAllowed(trust.join(','), addr));
  for (let i = 0; i < chain.length; i++) if (!trusted(chain[i], i)) return chain[i];
  return chain[chain.length - 1];
}
