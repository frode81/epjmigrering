// Automatisk sikkerhetskopi for Docker/Node (SQLite). Slås på med BACKUP_DIR; Cloudflare D1 har Time Travel og bruker ikke dette.
// Kopien tas med VACUUM INTO mens appen kjører (konsistent, uten å stoppe noe), skrives først til en .tmp-fil og
// gis riktig navn når den er ferdig. Gamle kopier ryddes: de nyeste BACKUP_KEEP beholdes, pluss den nyeste kopien
// fra hver av de siste BACKUP_KEEP_DAILY dagene.
import { accessSync, constants, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const NAME = /^epj-backup-(\d{8})-(\d{6})\.sqlite$/;
const pad = (n) => String(n).padStart(2, '0');

/** Filnavn med UTC-tid, så navnene sorteres riktig også over sommertid/vintertid. */
export function backupName(ms) {
  const d = new Date(ms);
  return `epj-backup-${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}.sqlite`;
}

function int(v, def, min, max, name) {
  if (v === undefined || v === '') return def;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${name} må være et heltall fra ${min} til ${max}`);
  return n;
}

/** Leser innstillingene fra miljøvariabler. Gir null når backup er av (BACKUP_DIR ikke satt). Ugyldige verdier stopper oppstart. */
export function backupConfig(env = process.env) {
  const dir = (env.BACKUP_DIR || '').trim();
  if (!dir) return null;
  return {
    dir,
    intervalMin: int(env.BACKUP_INTERVAL_MIN, 60, 5, 10080, 'BACKUP_INTERVAL_MIN'),
    keep: int(env.BACKUP_KEEP, 48, 1, 10000, 'BACKUP_KEEP'),
    keepDaily: int(env.BACKUP_KEEP_DAILY, 30, 0, 3650, 'BACKUP_KEEP_DAILY'),
  };
}

/** Navnene som skal slettes: alt utenom de `keep` nyeste og den nyeste per dag for de `keepDaily` nyeste dagene. */
export function toDelete(names, keep, keepDaily) {
  const sorted = names.filter((n) => NAME.test(n)).sort().reverse();
  const save = new Set(sorted.slice(0, keep));
  const days = new Set();
  for (const n of sorted) {
    if (days.size >= keepDaily) break;
    const day = NAME.exec(n)[1];
    if (!days.has(day)) { days.add(day); save.add(n); }
  }
  return sorted.filter((n) => !save.has(n));
}

/** Forklaring når mappa ikke kan skrives til: oftest feil eier på vertsmappa, eller SELinux. */
function skrivefeil(dir) {
  let eier = '';
  try { const st = statSync(dir); eier = ` Mappa eies av ${st.uid}:${st.gid}.`; } catch { /* ignorer */ }
  const uid = process.getuid?.() ?? '?';
  return `Mappa ${dir} kan ikke skrives til av appen (bruker ${uid}).${eier} Kjør «sudo chown ${uid}:${uid} <mappa på serveren>».` +
    ' På servere med SELinux (Red Hat, Rocky, Alma …) legg i tillegg :z bak volumet, f.eks. -v /srv/epj-backup:/backup:z.';
}

/** Tar én kopi og rydder. Returnerer filnavnet. Kastes en feil, ligger ingen halvferdig kopi igjen. */
export function runBackup(db, { dir, keep, keepDaily }, now = Date.now()) {
  mkdirSync(dir, { recursive: true });
  try { accessSync(dir, constants.W_OK); } catch { throw new Error(skrivefeil(dir)); }
  const name = backupName(now);
  const tmp = join(dir, name + '.tmp');
  rmSync(tmp, { force: true });
  try {
    db.backupTo(tmp);
    renameSync(tmp, join(dir, name));
  } catch (e) {
    rmSync(tmp, { force: true });
    if (/unable to open|readonly|permission|EACCES|EPERM/i.test(e.message)) throw new Error(`${e.message}. ${skrivefeil(dir)}`);
    throw e;
  }
  for (const old of toDelete(readdirSync(dir), keep, keepDaily)) rmSync(join(dir, old), { force: true });
  return name;
}

/**
 * Starter automatisk backup: én kopi ved oppstart og deretter hvert `intervalMin` minutt.
 * Feiler den første kopien (f.eks. mappa finnes ikke eller er skrivebeskyttet), kastes feilen, så oppstarten stopper
 * og feilen synes med en gang. Senere feil logges, men stopper ikke appen. Returnerer en funksjon som stopper timeren.
 */
export function startAutoBackup(db, cfg, log = console) {
  const tick = () => {
    try { runBackup(db, cfg); } catch (e) { log.error('Automatisk backup feilet: ' + e.message); }
  };
  try { runBackup(db, cfg); } catch (e) { throw new Error(`automatisk backup til ${cfg.dir} feilet: ${e.message}`); }
  const timer = setInterval(tick, cfg.intervalMin * 60_000);
  timer.unref();
  log.log(`Automatisk backup til ${cfg.dir} hvert ${cfg.intervalMin}. minutt (beholder ${cfg.keep} siste + ${cfg.keepDaily} dagskopier)`);
  return () => clearInterval(timer);
}
