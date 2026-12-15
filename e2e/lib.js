// Felles hjelpere for nettlesertestene (e2e). Testene kjører mot en ekte server og en ekte nettleser (Playwright/Chromium).
//
// Mål:
//   - Standard: hver testfil starter sin egen server (`node server/index.js`) med en tom SQLite-fil i en midlertidig mappe.
//   - E2E_BASE_URL=http://host:port: testene kjører mot en server som allerede går (Docker-container eller `wrangler dev`).
//     Databasen må være tom eller laget av en tidligere e2e-kjøring. Kjør da med `--test-concurrency=1`.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
/** Playwright hentes fra prosjektet eller en global installasjon (NODE_PATH). Uten Playwright hoppes testene over. */
export const playwright = (() => { try { return require('playwright'); } catch { return null; } })();
export const skip = playwright ? false : 'Playwright er ikke installert (npm i --no-save playwright && npx playwright install chromium)';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const RES = join(ROOT, 'e2e', 'resultater');
export const ADMIN = { username: 'e2e-koordinator', name: 'Kari Koordinator', password: 'E2e-koordinator-2026!' };
export const NYTT_PASSORD = 'E2e-medarbeider-2026!';

/** Sjekklisten alle testene bruker. k4 krever en annen person («to-person-regel»), k3 har instruksjon. */
export const SJEKKLISTE = [
  { id: 'k1', tekst: 'Bruker funnet i ny EPJ' },
  { id: 'k2', tekst: 'Personalia kontrollert' },
  { id: 'k3', tekst: 'Legemiddelliste samstemt', info: 'Åpne Legemidler og sammenlign med gammel liste.' },
  { id: 'k4', tekst: 'Legemiddelliste kontrollert av annen', annen: true },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitUp(base, proc) {
  for (let i = 0; i < 200; i++) {
    if (proc && proc.exitCode != null) throw new Error('Serveren stoppet under oppstart');
    try { const r = await fetch(base + '/api/me'); if (r.ok) return; } catch { /* ikke klar ennå */ }
    await sleep(100);
  }
  throw new Error('Serveren svarte ikke på ' + base);
}

/** Starter (eller kobler til) en server. Returnerer { base, close }. */
export async function startServer(env = {}) {
  if (process.env.E2E_BASE_URL) {
    const base = process.env.E2E_BASE_URL.replace(/\/$/, '');
    await waitUp(base);
    return { base, external: true, close: async () => {} };
  }
  const dir = mkdtempSync(join(tmpdir(), 'epj-e2e-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DB_FILE: join(dir, 'db.sqlite'), DATA_KEY: 'ab'.repeat(32), TZ: 'Europe/Oslo', LOGIN_IP_MAX: '10000', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  proc.stdout.on('data', (d) => { log += d; });
  proc.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${port}`;
  try { await waitUp(base, proc); } catch (e) { proc.kill(); throw new Error(e.message + '\n' + log); }
  return {
    base, log: () => log,
    close: async () => { proc.kill('SIGTERM'); await new Promise((r) => (proc.exitCode != null ? r() : proc.once('exit', r))); rmSync(dir, { recursive: true, force: true }); },
  };
}

/** Enkel API-klient med egen informasjonskapsel (som en egen nettleser). */
export function apiClient(base) {
  let cookie = '';
  const call = async (method, path, body) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', origin: base, cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(`${method} ${path} ${r.status} ${JSON.stringify(j)}`); e.status = r.status; throw e; }
    return j;
  };
  call.cookie = () => cookie;
  return call;
}

/**
 * Gjør databasen klar: første koordinator, sjekkliste, en avdeling med brukere og medarbeiderkontoer.
 * `tag` gjør avdelingsnavn, EPJ-ID-er og brukernavn unike per testfil, så filene kan dele server.
 */
export async function seed(base, tag, { brukere = 6, kontoer = ['Ola Nordmann'], roller = {} } = {}) {
  // Mot en delt server (E2E_BASE_URL) får hver kjøring sitt eget merke, så testene kan kjøres flere ganger mot samme database.
  if (process.env.E2E_BASE_URL) tag += Date.now().toString(36).slice(-5);
  const admin = apiClient(base);
  const me = await fetch(base + '/api/me').then((r) => r.json());
  if (me.setupNeeded) {
    try { await admin('POST', '/api/setup', ADMIN); } catch (e) { if (e.status !== 403) throw e; await admin('POST', '/api/login', ADMIN); }
  } else await admin('POST', '/api/login', ADMIN);
  await admin('PUT', '/api/config', { tittel: 'Migrering til ny EPJ (test)', sjekkliste: SJEKKLISTE });
  const avd = `Avd ${tag}`;
  const ids = Array.from({ length: brukere }, (_, i) => `${tag.toUpperCase()}-${String(1001 + i)}`);
  await admin('POST', '/api/import', { rows: ids.map((id) => ({ id, avd })) });
  const users = kontoer.map((name, i) => ({ name, username: `${tag}-${i + 1}`, role: roller[name] || 'medarbeider' }));
  const { created, errors } = await admin('POST', '/api/users/bulk', { users });
  if (errors.length) throw new Error('Kunne ikke lage kontoer: ' + JSON.stringify(errors));
  return { admin, avd, ids, tag, kontoer: created };
}

/** Logger inn via API og bytter startpassordet, så kontoen er klar til bruk i nettleseren. */
export async function aktiver(base, konto) {
  const c = apiClient(base);
  await c('POST', '/api/login', { username: konto.username, password: konto.password });
  await c('POST', '/api/me/password', { current: konto.password, password: NYTT_PASSORD });
  konto.password = NYTT_PASSORD;
  return c;
}

let browser;
export async function nettleser() { browser ??= await playwright.chromium.launch(); return browser; }
export async function lukkNettleser() { await browser?.close(); browser = null; }

/**
 * Ny side (egen kontekst = egen innlogging). `mobil` gir iPhone-størrelse.
 * Feil i nettleserkonsollen og ubehandlede unntak samles i `page.feil`, så testene kan kreve at det ikke finnes noen.
 */
export async function nySide(base, { mobil = true, ...opts } = {}) {
  const b = await nettleser();
  const ctx = await b.newContext({
    ...(mobil ? playwright.devices['iPhone 13'] : { viewport: { width: 1400, height: 900 } }),
    locale: 'nb-NO', timezoneId: 'Europe/Oslo', baseURL: base, ...opts,
  });
  const page = await ctx.newPage();
  page.feil = [];
  page.on('pageerror', (e) => page.feil.push('pageerror: ' + e.message));
  // 4xx-svar er forventet i flere tester (feil passord, låst punkt, konflikt); de vises uansett som feilmelding i appen.
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource: the server responded with a status of 4\d\d/.test(m.text())) page.feil.push('console: ' + m.text()); });
  page.on('response', (r) => { if (r.status() >= 500) page.feil.push(`HTTP ${r.status()} ${r.request().method()} ${r.url()}`); });
  page.setDefaultTimeout(8000);
  return page;
}

/** Logger inn gjennom innloggingsskjemaet. */
export async function loggInn(page, konto, hash = '#migrer') {
  await page.goto('/' + hash);
  await page.fill('input[name=username]', konto.username);
  await page.fill('input[type=password]', konto.password);
  await page.click('form button[type=submit]');
}

/** Lukker alle åpne sider og tar skjermbilde av dem først hvis testen feilet (lagres i e2e/resultater/). */
const sider = new Set();
export async function medSider(t, fn) {
  const open = async (...a) => { const p = await nySide(...a); sider.add(p); return p; };
  try { await fn(open); }
  catch (e) {
    mkdirSync(RES, { recursive: true });
    let i = 0;
    for (const p of sider) await p.screenshot({ path: join(RES, `${t.name.replace(/[^\wæøåÆØÅ-]+/g, '_').slice(0, 60)}-${++i}.png`) }).catch(() => {});
    throw e;
  } finally { for (const p of sider) await p.context().close().catch(() => {}); sider.clear(); }
}

/** Teksten i den siste toast-meldingen. */
export const toast = (page) => page.locator('#toastMsg');
