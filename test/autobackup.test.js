import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../server/db.js';
import { backupConfig, backupName, runBackup, startAutoBackup, toDelete } from '../server/autobackup.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'epj-autobackup-'));
const H = 3600_000;

test('automatisk backup: av som standard, innstillinger fra miljøvariabler', () => {
  assert.equal(backupConfig({}), null);
  assert.equal(backupConfig({ BACKUP_DIR: '  ' }), null);
  assert.deepEqual(backupConfig({ BACKUP_DIR: '/backup' }), { dir: '/backup', intervalMin: 60, keep: 48, keepDaily: 30 });
  assert.deepEqual(backupConfig({ BACKUP_DIR: '/b', BACKUP_INTERVAL_MIN: '15', BACKUP_KEEP: '10', BACKUP_KEEP_DAILY: '0' }),
    { dir: '/b', intervalMin: 15, keep: 10, keepDaily: 0 });
  for (const [k, v] of [['BACKUP_INTERVAL_MIN', '1'], ['BACKUP_INTERVAL_MIN', 'abc'], ['BACKUP_KEEP', '0'], ['BACKUP_KEEP_DAILY', '-1'], ['BACKUP_KEEP', '2.5']]) {
    assert.throws(() => backupConfig({ BACKUP_DIR: '/b', [k]: v }), new RegExp(k));
  }
});

test('automatisk backup: filnavn i UTC som sorteres i tidsrekkefølge', () => {
  assert.equal(backupName(Date.UTC(2026, 11, 15, 20, 5, 9)), 'epj-backup-20261215-200509.sqlite');
});

test('automatisk backup: rydding beholder de nyeste og én per dag', () => {
  // 4 dager à 3 kopier, eldst først
  const names = [];
  for (let d = 0; d < 4; d++) for (let h = 0; h < 3; h++) names.push(backupName(Date.UTC(2026, 11, 10 + d, 8 + h)));
  const del = toDelete([...names, 'annen-fil.txt', 'epj-backup-x.sqlite.tmp'], 2, 3);
  const kept = names.filter((n) => !del.includes(n));
  // 2 nyeste (dag 13 kl 10 og 9) + nyeste fra dag 12 og 11 (dag 13 er allerede med)
  assert.deepEqual(kept.sort(), [names[11], names[10], names[8], names[5]].sort());
  assert.ok(!del.includes('annen-fil.txt'), 'rører ikke andre filer');
  assert.deepEqual(toDelete(names, 100, 0), []);
  assert.equal(toDelete(names, 1, 0).length, 11);
});

test('automatisk backup: kopien er en komplett database uten økter og lenker, gamle ryddes', async () => {
  const dir = tmp();
  const db = openDb(join(dir, 'db.sqlite'));
  try {
    await db.run("INSERT INTO settings(key, value) VALUES ('test_backup', '\"hei\"')");
    await db.run("INSERT INTO users(id, username, name, pw, role, created_at) VALUES (1, 'a', 'A', 'x', 'admin', 0)");
    await db.run("INSERT INTO sessions(token, user_id, created_at, expires_at) VALUES ('hemmelig', 1, 0, 0)");
    const bdir = join(dir, 'backup');
    const t0 = Date.UTC(2026, 11, 15, 12);
    for (let i = 0; i < 5; i++) runBackup(db, { dir: bdir, keep: 3, keepDaily: 0 }, t0 + i * H);
    writeFileSync(join(bdir, 'notat.txt'), 'x');
    runBackup(db, { dir: bdir, keep: 3, keepDaily: 0 }, t0 + 5 * H);
    const files = readdirSync(bdir).sort();
    assert.deepEqual(files, [backupName(t0 + 3 * H), backupName(t0 + 4 * H), backupName(t0 + 5 * H), 'notat.txt']);
    const copy = new DatabaseSync(join(bdir, files[2]), { readOnly: true });
    try {
      assert.equal(copy.prepare("SELECT value FROM settings WHERE key = 'test_backup'").get().value, '"hei"');
      assert.equal(copy.prepare('SELECT COUNT(*) n FROM sessions').get().n, 0);
      assert.equal(copy.prepare('SELECT COUNT(*) n FROM users').get().n, 1);
      assert.ok(copy.prepare("SELECT 1 FROM schema_migrations WHERE version LIKE '0001%'").get());
    } finally { copy.close(); }
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('automatisk backup: feil ved oppstart stopper oppstarten, ingen .tmp blir liggende', () => {
  const dir = tmp();
  const db = openDb(join(dir, 'db.sqlite'));
  try {
    const fil = join(dir, 'ikke-en-mappe');
    writeFileSync(fil, 'x');
    assert.throws(() => startAutoBackup(db, { dir: fil, intervalMin: 60, keep: 1, keepDaily: 0 }, { log() {}, error() {} }), /automatisk backup/);
    const bdir = join(dir, 'b');
    const logs = [];
    const stop = startAutoBackup(db, { dir: bdir, intervalMin: 60, keep: 1, keepDaily: 0 }, { log: (m) => logs.push(m), error: (m) => logs.push(m) });
    stop();
    assert.equal(readdirSync(bdir).length, 1, 'én kopi tatt ved oppstart');
    assert.ok(!readdirSync(bdir).some((f) => f.endsWith('.tmp')));
    assert.match(logs[0], /hvert 60\. minutt/);
    assert.ok(existsSync(join(bdir, readdirSync(bdir)[0])));
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('automatisk backup: mappe uten skrivetilgang gir forklaring med chown og SELinux', () => {
  const dir = tmp();
  try {
    const db = { backupTo() { throw new Error('unable to open database: x.tmp'); } };
    assert.throws(() => runBackup(db, { dir, keep: 1, keepDaily: 0 }), (e) => /unable to open/.test(e.message) && /chown/.test(e.message) && /:z/.test(e.message));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
