// Kryptering av fritekst (notater og loggdetaljer) i hvile: AES-256-GCM med nøkkel fra serveren.
// Nøkkelen ligger aldri i databasen, så en kopi av databasefila eller volumet er ikke nok til å lese notatene.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

const PREFIX = 'enc:v1:';
const CHECK_KEY = 'krypteringssjekk';
const CHECK_TEXT = 'epj-migrering';

/** Nøkkel = 32 byte, oppgitt som 64 hex-tegn eller base64 (f.eks. `openssl rand -base64 32`). */
export function parseKey(text) {
  const s = String(text ?? '').trim();
  if (!s) return null;
  const buf = /^[0-9a-f]{64}$/i.test(s) ? Buffer.from(s, 'hex') : Buffer.from(s, 'base64');
  if (buf.length !== 32) throw new Error('DATA_KEY må være 32 byte, som 64 hex-tegn eller base64 (lag en med: openssl rand -base64 32).');
  return buf;
}

export function keyFromEnv(env = process.env) {
  if (env.DATA_KEY_FILE) return parseKey(readFileSync(env.DATA_KEY_FILE, 'utf8'));
  return parseKey(env.DATA_KEY);
}

export function makeVault(key) {
  if (!key) return { enabled: false, enc: (v) => v, dec: (v) => v };
  return {
    enabled: true,
    enc(v) {
      if (v == null || v === '') return v;
      const iv = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', key, iv);
      const ct = Buffer.concat([c.update(String(v), 'utf8'), c.final()]);
      return PREFIX + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
    },
    dec(v) {
      if (typeof v !== 'string' || !v.startsWith(PREFIX)) return v;
      const b = Buffer.from(v.slice(PREFIX.length), 'base64');
      const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
      d.setAuthTag(b.subarray(12, 28));
      return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
    },
  };
}

/**
 * Kontrollerer nøkkelen mot databasen og krypterer eksisterende klartekst første gang nøkkelen tas i bruk.
 * Stopper oppstart hvis databasen er kryptert men nøkkelen mangler eller er feil (ellers ville notater blitt uleselige eller overskrevet).
 */
export function openVault(db, key) {
  const vault = makeVault(key);
  const marker = db.prepare('SELECT value FROM settings WHERE key = ?').get(CHECK_KEY);
  if (!vault.enabled) {
    if (marker) throw new Error('Databasen er kryptert, men DATA_KEY (eller DATA_KEY_FILE) er ikke satt. Sett nøkkelen som ble brukt, ellers kan ikke notatene leses.');
    return vault;
  }
  if (marker) {
    let ok = false;
    try { ok = vault.dec(JSON.parse(marker.value)) === CHECK_TEXT; } catch { /* feil nøkkel */ }
    if (!ok) throw new Error('DATA_KEY passer ikke til databasen. Bruk samme nøkkel som den ble kryptert med.');
    return vault;
  }
  // Første gang: kryptér alt som finnes fra før, i én transaksjon.
  db.exec('BEGIN IMMEDIATE');
  try {
    const upN = db.prepare('UPDATE brukere SET notat = ? WHERE id = ?');
    for (const r of db.prepare("SELECT id, notat FROM brukere WHERE notat <> ''").all()) upN.run(vault.enc(r.notat), r.id);
    const upL = db.prepare('UPDATE logg SET detaljer = ? WHERE id = ?');
    for (const r of db.prepare("SELECT id, detaljer FROM logg WHERE detaljer IS NOT NULL AND detaljer <> ''").all()) upL.run(vault.enc(r.detaljer), r.id);
    db.prepare('INSERT INTO settings(key, value) VALUES (?, ?)').run(CHECK_KEY, JSON.stringify(vault.enc(CHECK_TEXT)));
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  // Fjern gammel klartekst som ellers blir liggende i ubrukte sider og loggfila (WAL).
  try { db.exec('PRAGMA wal_checkpoint(TRUNCATE); VACUUM;'); } catch { /* best effort */ }
  return vault;
}
