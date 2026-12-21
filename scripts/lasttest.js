// Lasttest: mange medarbeidere logger inn samtidig og migrerer brukere til køen er tom.
// Starter server/index.js (som i Docker) i en egen prosess mot en ny SQLite-fil, med live-forbindelser (SSE) åpne for alle.
// Lasten lages fra denne prosessen, så serveren får hele sin egen CPU-kjerne, slik den har i drift.
//
//   npm run lasttest                                # 200 medarbeidere, 2000 brukere
//   npm run lasttest -- --medarbeidere 300 --brukere 5000 --ip-max 1000
//
// Alle kommer fra samme IP (127.0.0.1), slik det blir når hele kommunen går gjennom én NAT eller proxy.
// Runde 1: logg inn → «Hent neste» → kryss av punktene ett og ett → Delvis ferdig (to-person-punktet må tas av en annen)
// → hent neste, til køen er tom. Runde 2: alle henter delvis ferdige og kvitterer to-person-punktet → Ferdig.
// Til slutt sjekkes at ingen bruker ble behandlet av to samtidig, at ingen avkrysning gikk tapt, og at ingen hadde
// mer enn én reservasjon.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const { values: a } = parseArgs({ options: {
  medarbeidere: { type: 'string', default: '200' },
  brukere: { type: 'string', default: '2000' },
  'ip-max': { type: 'string', default: '' },
} });
const N = Number(a.medarbeidere), M = Number(a.brukere);

const dir = mkdtempSync(join(tmpdir(), 'epj-last-'));
const file = join(dir, 'last.sqlite');
const port = 20000 + Math.floor(Math.random() * 20000); // NOSONAR: bare en tilfeldig port
const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', fileURLToPath(new URL('../server/index.js', import.meta.url))], {
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DB_FILE: file, LOGIN_IP_MAX: a['ip-max'], DATA_KEY: '', DATA_KEY_FILE: '' },
  stdio: ['ignore', 'ignore', 'inherit'],
});
const t = { base: `http://127.0.0.1:${port}` };
for (let i = 0; ; i++) {
  if (srv.exitCode != null) process.exit(1);
  if (await fetch(t.base + '/healthz').then((r) => r.ok, () => false)) break;
  if (i > 100) throw new Error('Serveren startet ikke.');
  await new Promise((r) => setTimeout(r, 100));
}
let db; // åpnes skrivebeskyttet når serveren har laget skjemaet

const stats = {}; // endepunkt → [ms, …]
const statuses = {}; // endepunkt → { status: antall }
async function call(name, method, path, cookie, body) {
  const t0 = performance.now();
  const h = { 'content-type': 'application/json' };
  if (cookie) h.cookie = cookie;
  const r = await fetch(t.base + path, { method, headers: h, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
  const data = await r.json().catch(() => null);
  (stats[name] ??= []).push(performance.now() - t0);
  (statuses[name] ??= {})[r.status] = (statuses[name][r.status] || 0) + 1;
  const sc = r.headers.get('set-cookie');
  return { status: r.status, data, cookie: sc ? sc.split(';')[0] : null };
}
const pct = (xs, p) => { const s = [...xs].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0; };
const ms = (x) => `${Math.round(x)} ms`;

// ---- oppsett: koordinator, kontoer og brukerliste ----
const admin = (await call('oppsett', 'POST', '/api/setup', null, { username: 'koordinator', name: 'Koordinator', password: 'lasttest-passord' })).cookie;
const pw = 'lasttest-passord';
for (let i = 0; i < N; i++) await call('oppsett', 'POST', '/api/users', admin, { username: 'm' + i, name: 'Medarbeider ' + i, role: 'medarbeider', password: pw });
for (let i = 0; i < M; i += 1000) {
  const rows = Array.from({ length: Math.min(1000, M - i) }, (_, j) => ({ id: 'P-' + (i + j + 1), avd: 'Avdeling ' + ((i + j) % 12 + 1) }));
  await call('oppsett', 'POST', '/api/import', admin, { rows });
}
db = new DatabaseSync(file, { readOnly: true });
const q = (sql, args = []) => db.prepare(sql).get(...args);
const qa = (sql, args = []) => db.prepare(sql).all(...args);
const punkter = (await call('oppsett', 'GET', '/api/state', admin)).data?.config?.sjekkliste?.map((p) => p.id)
  ?? ['k1', 'k2', 'k3', 'k4', 'k7', 'k5', 'k6'];
console.log(`Oppsett: ${N} medarbeidere, ${M} brukere, ${punkter.length} sjekkpunkter. Grense per IP: ${a['ip-max'] || '100 (standard)'}.\n`);

// ---- 1: alle logger inn samtidig ----
let t0 = performance.now();
const logins = await Promise.all(Array.from({ length: N }, (_, i) => call('login', 'POST', '/api/login', null, { username: 'm' + i, password: pw })));
const loginTid = performance.now() - t0;
const cookies = logins.map((r) => r.cookie);
const inne = cookies.filter(Boolean).length;
console.log(`Innlogging, alle samtidig: ${inne} av ${N} kom inn på ${ms(loginTid)}` + (inne < N ? ` (${N - inne} fikk ${Object.keys(statuses.login).filter((s) => s !== '200').join('/')}; prøver igjen etter tur)` : ''));
// De som ble stoppet, prøver igjen én og én, slik folk ville gjort
for (let i = 0; i < N; i++) if (!cookies[i]) cookies[i] = (await call('login-igjen', 'POST', '/api/login', null, { username: 'm' + i, password: pw })).cookie;
const ute = cookies.filter((c) => !c).length;
if (statuses['login-igjen']) console.log(`Ny innlogging, én og én: ${statuses['login-igjen'][200] || 0} av ${stats['login-igjen'].length} kom inn.` + (ute ? ` ${ute} er stengt ute og deltar ikke.` : ''));

// ---- 2: live-forbindelser (SSE) for alle ----
let liveMeldinger = 0;
const ctrl = new AbortController();
await Promise.all(cookies.filter(Boolean).map(async (ck) => {
  const r = await fetch(t.base + '/api/events', { headers: { cookie: ck }, signal: ctrl.signal });
  void (async () => { try { for await (const chunk of r.body) liveMeldinger += (String(Buffer.from(chunk)).match(/^data:/gm) || []).length; } catch {} })();
}));

// ---- 3: migrering til køen er tom ----
const toPerson = (await call('oppsett', 'GET', '/api/state', admin)).data?.config?.sjekkliste?.filter((p) => p.annen).map((p) => p.id) ?? [];
let konflikter = 0, feil = 0, regel = 0;
async function medarbeider(ck, runde) {
  if (!ck) return;
  let exclude;
  for (;;) {
    const n = await call(runde === 1 ? 'hent neste' : 'hent delvis', 'POST', '/api/next', ck, runde === 1 ? {} : { status: 'delvis', exclude });
    const b = n.data?.bruker;
    if (n.status !== 200) { feil++; return; }
    if (!b) return; // køen er tom
    let sjekk = b.sjekk || {}, avvist = false;
    for (const p of punkter) {
      if (sjekk[p] || (runde === 1 && toPerson.includes(p))) continue;
      const r = await call('lagre punkt', 'PATCH', `/api/brukere/${b.id}`, ck, { sjekk: { [p]: true } });
      if (r.status === 400 && toPerson.includes(p)) { regel++; avvist = true; } // samme person tok punktet over: riktig avvist
      else if (r.status === 409) konflikter++; else if (r.status !== 200) feil++;
      if (r.data?.bruker) sjekk = r.data.bruker.sjekk;
    }
    const alle = punkter.every((p) => sjekk[p]);
    const f = await call('ferdig', 'POST', `/api/brukere/${b.id}/finish`, ck, { status: alle ? 'ferdig' : 'delvis', notat: alle ? '' : 'Mangler kontroll av en annen' });
    if (f.status === 409) konflikter++; else if (f.status !== 200) feil++;
    exclude = avvist ? b.id : undefined; // ikke få den samme tilbake med en gang
    if (avvist && runde === 2) return; // la en annen ta den
  }
}
t0 = performance.now();
const reservasjoner = setInterval(() => {
  const r = q("SELECT MAX(n) maks FROM (SELECT COUNT(*) n FROM brukere WHERE status = 'ny' AND claim_until > ? GROUP BY claim_by)", [Date.now()]);
  stats.maksReservasjoner = Math.max(stats.maksReservasjoner || 0, r?.maks || 0);
}, 200);
await Promise.all(cookies.map((ck) => medarbeider(ck, 1)));
for (let i = 0; i < 5 && q("SELECT COUNT(*) n FROM brukere WHERE status = 'delvis'").n; i++) await Promise.all(cookies.map((ck) => medarbeider(ck, 2)));
clearInterval(reservasjoner);
const migTid = performance.now() - t0;

// ---- resultat og kontroller ----
const s = Object.fromEntries((qa('SELECT status, COUNT(*) n FROM brukere GROUP BY status')).map((r) => [r.status, r.n]));
const dobbel = q("SELECT COUNT(*) n FROM (SELECT bruker_id FROM logg WHERE handling = 'ferdig' GROUP BY bruker_id HAVING COUNT(*) > 1)");
const tapt = (qa("SELECT sjekk FROM brukere WHERE status = 'ferdig'")).filter((r) => Object.keys(JSON.parse(r.sjekk)).length < punkter.length).length;
const kall = Object.entries(stats).filter(([k]) => Array.isArray(stats[k]) && !['oppsett'].includes(k));
const totalKall = kall.filter(([k]) => k !== 'login' && k !== 'login-igjen').reduce((n, [, v]) => n + v.length, 0);

console.log(`Migrering: ${M} brukere på ${(migTid / 1000).toFixed(1)} s. ${totalKall} API-kall, ${Math.round(totalKall / (migTid / 1000))} kall/s.`);
console.log(`Status: ferdig ${s.ferdig || 0}, delvis ${s.delvis || 0}, gjenstår ${s.ny || 0}. Live-meldinger mottatt: ${liveMeldinger}.\n`);
console.log('Svartid per kall           antall   median      p95      p99     maks');
for (const [k, v] of kall) console.log(`  ${k.padEnd(22)} ${String(v.length).padStart(7)} ${ms(pct(v, 0.5)).padStart(8)} ${ms(pct(v, 0.95)).padStart(8)} ${ms(pct(v, 0.99)).padStart(8)} ${ms(Math.max(...v)).padStart(8)}`);
console.log('\nKontroller');
const ok = (b, txt) => { console.log(`  ${b ? '✓' : '✗'} ${txt}`); return b; };
const alt = [
  ok(!dobbel.n, `ingen bruker ferdigstilt to ganger (${dobbel.n})`),
  ok(!tapt, `ingen tapte avkrysninger på ferdige brukere (${tapt})`),
  ok((stats.maksReservasjoner || 0) <= 1, `ingen hadde mer enn én reservasjon samtidig (maks ${stats.maksReservasjoner || 0})`),
  ok(!s.ny && !s.delvis, `alle brukere ferdige (${s.ny || 0} ikke startet, ${s.delvis || 0} delvis)`),
  ok(!ute, `alle medarbeidere kom inn (${N - ute} av ${N})`),
  ok(!feil, `ingen uventede feil (${feil}). Konflikter meldt pent: ${konflikter}. To-person-regelen avviste ${regel} forsøk`),
].every(Boolean);

ctrl.abort();
db.close(); srv.kill();
await new Promise((r) => srv.once('exit', r));
rmSync(dir, { recursive: true, force: true });
process.exit(alt ? 0 : 1);
