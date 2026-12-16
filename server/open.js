// Velger database for Docker/Node: PostgreSQL når DATABASE_URL (eller DATABASE_URL_FILE) er satt, ellers SQLite-fila DB_FILE.
// Cloudflare Workers bruker D1 og går ikke via denne fila.
import { readFileSync } from 'node:fs';
import { openDb } from './db.js';

export const DEFAULT_DB_FILE = './data/epj-migrering.sqlite';

/** Tilkoblingsadressen til PostgreSQL, eller '' når SQLite skal brukes. */
export function databaseUrl(env = process.env) {
  if (env.DATABASE_URL_FILE) return readFileSync(env.DATABASE_URL_FILE, 'utf8').trim();
  return (env.DATABASE_URL || '').trim();
}

/** Åpner databasen. Returnerer { db, beskrivelse } der beskrivelsen (uten passord) kan skrives i loggen. */
export async function openDatabase(env = process.env) {
  const url = databaseUrl(env);
  if (url) {
    const { openPg, describeUrl } = await import('./pg.js'); // lastes bare når PostgreSQL brukes
    return { db: await openPg(url), beskrivelse: describeUrl(url) };
  }
  const file = env.DB_FILE || DEFAULT_DB_FILE;
  return { db: openDb(file), beskrivelse: `SQLite ${file}` };
}
