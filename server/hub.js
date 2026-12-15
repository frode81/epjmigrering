// Live-oppdateringer (Server-Sent Events). HubCore holder de åpne forbindelsene i minnet:
//   * Docker/Node: én HubCore i prosessen.
//   * Cloudflare:  én HubCore inne i en Durable Object, siden Worker-isolater ikke deler minne (se worker.js).
// Grensesnittet er det samme begge steder, og alle metoder kan awaites.
import { ipAllowed } from './ip.js';

/* Skjermlenke (uten innlogging) får bare anonymiserte data: ingen EPJ-ID, notat eller sjekkliste,
   og medarbeidere vises bare med initialer («KN»). */
export const shortName = (n) => { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length ? [p[0], p.length > 1 ? p[p.length - 1] : ''].map((w) => (w ? Array.from(w)[0].toUpperCase() : '')).join('') : ''; };
export const screenRow = (r) => (r.deleted ? r : { id: r.id, avd: r.avd, status: r.status, claimBy: r.claimBy, claimUntil: r.claimUntil, doneBy: r.doneBy, doneAt: r.doneAt, tid: r.tid, kvittert: r.kvittert ? true : null, v: r.v }); // kvittert: bare om avviket er kvittert ut, ikke hvem eller kommentaren
export const screenUsers = (users) => users.map((u) => ({ id: u.id, name: shortName(u.name) }));

function toScreen(msg) {
  switch (msg.t) {
    case 'rows': return { t: 'rows', rows: msg.rows.map(screenRow) };
    case 'config': return { t: 'config', config: { tittel: msg.config.tittel } };
    case 'users': return { t: 'users', users: screenUsers(msg.users) };
    case 'reload': return msg;
    default: return null; // alt annet er ikke for skjermen
  }
}

// Første treff vinner, så rekkefølgen betyr noe: Edge og Opera sier også «Chrome», Chrome sier også «Safari», og iOS sier også «Mac OS X».
const BROWSERS = [[/Edg\//, 'Edge'], [/OPR\/|Opera/, 'Opera'], [/Firefox\//, 'Firefox'], [/Chrome\/|CriOS/, 'Chrome'], [/Safari\//, 'Safari']];
const SYSTEMS = [[/iPhone|iPad|iPod/, 'iOS'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS X|Macintosh/, 'macOS'], [/CrOS/, 'ChromeOS'], [/Linux/, 'Linux']];
const firstMatch = (table, ua) => table.find(([re]) => re.test(ua))?.[1] || '';

export const deviceOf = (ua) => {
  ua = String(ua || '');
  return [firstMatch(BROWSERS, ua), firstMatch(SYSTEMS, ua)].filter(Boolean).join(' · ') || 'Ukjent enhet';
};

const enc = new TextEncoder();
const frame = (msg) => `data: ${JSON.stringify(msg)}\n\n`;

export class HubCore {
  /** @param {{ onScreenClose?: (sid:number) => any }} hooks  kalles når en skjermforbindelse lukkes (til «sist sett») */
  constructor(hooks = {}) {
    this.hooks = hooks;
    this.clients = new Set();
    this.timer = null;
  }

  /* IP og enhet for åpne forbindelser vises kun for koordinator, og lagres bare i minnet. */
  /* sess = hash av innloggingsøkten, slik at utlogging og passordbytte kan koble fra akkurat den økten.
     until = når økten utløper. Forbindelsen lukkes da, og klienten kobler til på nytt og får 401 hvis økten er borte. */
  connect({ uid = null, screen = false, sid = null, ip = '', device = 'Ukjent enhet', sess = null, until = null }) {
    const c = { uid, screen: !!screen, sid, ip: String(ip || '').replace(/^::ffff:/, ''), device, since: Date.now(), ctrl: null, sess, until: until == null ? null : Number(until) };
    const stream = new ReadableStream({
      start: (ctrl) => {
        c.ctrl = ctrl;
        ctrl.enqueue(enc.encode(`retry: 3000\n${frame({ t: 'hello', serverNow: Date.now() })}`));
        this.clients.add(c);
        this.#beat();
      },
      cancel: () => this.#drop(c),
    });
    return new Response(stream, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' },
    });
  }

  #write(c, text) {
    try { c.ctrl.enqueue(enc.encode(text)); return true; } catch { this.#drop(c); return false; }
  }
  #drop(c) {
    if (!this.clients.delete(c)) return;
    if (c.screen && this.hooks.onScreenClose) Promise.resolve().then(() => this.hooks.onScreenClose(c.sid)).catch(() => {});
    this.#beat();
  }
  #end(c) {
    this.#drop(c);
    try { c.ctrl.close(); } catch { /* allerede lukket */ }
  }
  /** Ping hvert 25. sekund holder forbindelsene åpne gjennom proxyer. Timeren går bare mens noen er koblet til. */
  #beat() {
    if (this.clients.size && !this.timer) {
      this.timer = setInterval(() => {
        const now = Date.now();
        for (const c of [...this.clients]) {
          if (c.until != null && c.until < now) this.#end(c); // økten har utløpt
          else this.#write(c, `: ping ${now}\n\n`);
        }
      }, 25000);
      this.timer.unref?.();
    } else if (!this.clients.size && this.timer) { clearInterval(this.timer); this.timer = null; }
  }

  broadcast(msg) {
    const data = frame(msg);
    let sdata;
    for (const c of [...this.clients]) {
      if (c.screen) {
        if (sdata === undefined) { const m = toScreen(msg); sdata = m ? frame(m) : null; }
        if (sdata) this.#write(c, sdata);
      } else this.#write(c, data);
    }
  }
  /** Logg ut alle forbindelser for en bruker (konto deaktivert eller passord byttet). */
  /** except: hashen av økten som skal beholde forbindelsen (brukes ved passordbytte fra den økten selv). */
  kick(uid, except = null) { for (const c of [...this.clients]) if (c.uid === uid && (except == null || c.sess !== except)) { this.#write(c, frame({ t: 'logout' })); this.#end(c); } }
  /** Koble fra forbindelsene til én bestemt økt (utlogging). */
  kickSession(sess) { if (sess == null) return; for (const c of [...this.clients]) if (c.sess === sess) { this.#write(c, frame({ t: 'logout' })); this.#end(c); } }
  /** Be en brukers åpne klienter hente /api/me på nytt (rolle endret). */
  me(uid) { for (const c of [...this.clients]) if (c.uid === uid) this.#write(c, frame({ t: 'me' })); }
  closeScreens(sid = null) { for (const c of [...this.clients]) if (c.screen && (sid == null || c.sid === sid)) this.#end(c); }
  refresh(sid = null) {
    let n = 0;
    for (const c of [...this.clients]) if (c.screen && (sid == null || c.sid === sid) && this.#write(c, frame({ t: 'refresh' }))) n++;
    return n;
  }
  /** Skjermer som nå står utenfor IP-listen mister tilgangen med en gang. */
  dropDisallowed(sid, allow) { for (const c of [...this.clients]) if (c.screen && c.sid === sid && !ipAllowed(allow, c.ip)) this.#end(c); }
  /** Hvem som har appen åpen nå: { users: {uid: [conn]}, screens: {sid: [conn]} } (kun koordinator får se dette). */
  presence() {
    const users = {}, screens = {};
    for (const c of this.clients) {
      const info = { ip: c.ip, device: c.device, since: c.since };
      const [map, key] = c.screen ? [screens, c.sid] : c.uid != null ? [users, c.uid] : [null, null];
      if (map) (map[key] ||= []).push(info);
    }
    return { users, screens };
  }
  close() {
    for (const c of [...this.clients]) this.#end(c);
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  }
}
