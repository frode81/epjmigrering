import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, runMigrations } from '../server/db.js';

const versions = (raw) => raw.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((r) => r.version);

test('migreringer: hver fil kjøres én gang, i navnerekkefølge, også ved ny oppstart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'epj-mig-'));
  try {
    writeFileSync(join(dir, '0001_a.sql'), 'CREATE TABLE a (x INTEGER);');
    writeFileSync(join(dir, '0002_b.sql'), 'CREATE TABLE b (x INTEGER);'); // feiler hvis den kjøres to ganger
    const raw = new DatabaseSync(':memory:');
    runMigrations(raw, dir);
    runMigrations(raw, dir);
    assert.deepEqual(versions(raw), ['0001_a', '0002_b']);
    raw.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('migreringer: en feilende fil rulles tilbake og føres ikke som kjørt', () => {
  const dir = mkdtempSync(join(tmpdir(), 'epj-mig-'));
  try {
    writeFileSync(join(dir, '0001_ok.sql'), 'CREATE TABLE ok (x INTEGER);');
    writeFileSync(join(dir, '0002_feil.sql'), 'CREATE TABLE halv (x INTEGER); SELEKT ikke_sql;');
    const raw = new DatabaseSync(':memory:');
    assert.throws(() => runMigrations(raw, dir));
    assert.deepEqual(versions(raw), ['0001_ok']);
    assert.equal(raw.prepare("SELECT 1 FROM sqlite_master WHERE name = 'halv'").get(), undefined);
    raw.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('eksisterende database uten schema_migrations: 0001 kjører trygt og føres som kjørt, 0002 legges til', () => {
  const raw = new DatabaseSync(':memory:');
  // Skjemaet slik det var før schema_migrations fantes (samme SQL som 0001).
  raw.exec(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
  raw.prepare("INSERT INTO avdelinger(id, navn) VALUES (1, 'A')").run();
  raw.prepare("INSERT INTO brukere(epj_id, avd_id, rad, import_at, updated_at) VALUES ('S-1', 1, 1, 0, 0)").run();
  runMigrations(raw);
  assert.deepEqual(versions(raw), ['0001_init', '0002_index']);
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM brukere").get().n, 1); // data er urørt
  assert.ok(raw.prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'brukere_ny_rad'").get());
  raw.close();
});

test('openDb: en fil åpnet to ganger (to oppstarter) gir samme skjema og ingen dobbeltkjøring', () => {
  const dir = mkdtempSync(join(tmpdir(), 'epj-open-'));
  const file = join(dir, 'test.sqlite');
  try {
    openDb(file).close();
    const db = openDb(file);
    assert.deepEqual(versions(db.raw), ['0001_init', '0002_index']);
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
