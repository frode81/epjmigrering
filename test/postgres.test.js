// PostgreSQL-støtten (server/pg.js). Oversettelsen og migreringsmappene testes alltid. Med TEST_DATABASE_URL
// sammenlignes også skjemaet med SQLite, og resten av testene kjøres mot PostgreSQL (se helpers.js testDb).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { toPg, describeUrl } from '../server/pg.js';
import { openDb } from '../server/db.js';
import { databaseUrl } from '../server/open.js';
import { isPg, testDb } from './helpers.js';

test('toPg: ?-parametre nummereres, tekst og kommentarer røres ikke, IS ? blir IS NOT DISTINCT FROM', () => {
  assert.equal(toPg('SELECT * FROM t WHERE a = ? AND b = ?'), 'SELECT * FROM t WHERE a = $1 AND b = $2');
  assert.equal(toPg("SELECT '?', \"x?\" FROM t WHERE a = ? -- hva?\n AND b = ?"), "SELECT '?', \"x?\" FROM t WHERE a = $1 -- hva?\n AND b = $2");
  assert.equal(toPg("SELECT 'it''s ?' WHERE a = ?"), "SELECT 'it''s ?' WHERE a = $1");
  assert.equal(toPg("WHERE x LIKE ? ESCAPE '\\' AND y = ?"), "WHERE x LIKE $1 ESCAPE '\\' AND y = $2");
  assert.equal(toPg('WHERE claim_by IS ? AND x IS NOT ? AND y IS NULL'), 'WHERE claim_by IS NOT DISTINCT FROM $1 AND x IS DISTINCT FROM $2 AND y IS NULL');
});

test('describeUrl viser aldri brukernavn eller passord', () => {
  const s = describeUrl('postgres://epj:Hemmelig!@srv.postgres.database.azure.com:5432/epj?sslmode=require');
  assert.equal(s, 'PostgreSQL srv.postgres.database.azure.com:5432/epj');
  assert.doesNotMatch(s, /Hemmelig|epj:/);
});

test('DATABASE_URL velger PostgreSQL; tom gir SQLite', () => {
  assert.equal(databaseUrl({}), '');
  assert.equal(databaseUrl({ DATABASE_URL: '  ' }), '');
  assert.equal(databaseUrl({ DATABASE_URL: 'postgres://x/y' }), 'postgres://x/y');
});

test('migreringer: PostgreSQL-mappa er på samme nummer som SQLite (husk begge ved nye migreringer)', () => {
  const nr = (dir) => readdirSync(fileURLToPath(new URL(dir, import.meta.url))).filter((f) => /^\d{4}_.*\.sql$/.test(f)).map((f) => f.slice(0, 4)).sort().at(-1);
  assert.equal(nr('../migrations/postgres/'), nr('../migrations/'));
});

test('skjema: PostgreSQL har de samme tabellene og kolonnene som SQLite', { skip: !isPg() && 'krever TEST_DATABASE_URL' }, async () => {
  const lite = openDb(':memory:');
  const pg = await testDb();
  try {
    const liteCols = {};
    for (const { name } of lite.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all()) {
      liteCols[name] = lite.raw.prepare(`SELECT name FROM pragma_table_info('${name}')`).all().map((c) => c.name).sort();
    }
    const pgCols = {};
    for (const r of await pg.all('SELECT table_name t, column_name c FROM information_schema.columns WHERE table_schema = current_schema() ORDER BY 1, 2')) {
      (pgCols[r.t] ||= []).push(r.c);
    }
    for (const t in pgCols) pgCols[t].sort();
    assert.deepEqual(pgCols, liteCols);
  } finally { lite.close(); await pg.close(); }
});

test('PostgreSQL: brukernavn og EPJ-ID er uavhengige av store/små bokstaver, og MAX(a, b) virker', { skip: !isPg() && 'krever TEST_DATABASE_URL' }, async () => {
  const db = await testDb();
  try {
    await db.run("INSERT INTO users(username, name, pw, role, created_at) VALUES ('Kari', 'K', 'x', 'leser', ?)", [Date.now()]);
    assert.equal((await db.get('SELECT name FROM users WHERE username = ?', ['KARI'])).name, 'K');
    await assert.rejects(db.run("INSERT INTO users(username, name, pw, role, created_at) VALUES ('kari', 'K2', 'x', 'leser', 1)"), (e) => e.code === '23505');
    assert.equal((await db.get('SELECT MAX(5, ?) m', [9])).m, 9);
    // tidsstempler i millisekunder kommer tilbake som tall
    assert.equal(typeof (await db.get('SELECT created_at FROM users')).created_at, 'number');
    // batch er atomisk
    await assert.rejects(db.batch([["INSERT INTO avdelinger(navn) VALUES ('A')", []], ["INSERT INTO avdelinger(navn) VALUES ('A')", []]]));
    assert.equal((await db.get('SELECT COUNT(*) n FROM avdelinger')).n, 0);
  } finally { await db.close(); }
});
