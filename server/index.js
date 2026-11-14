import { openDb } from './db.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DB_FILE = process.env.DB_FILE || './data/epj-migrering.sqlite';

const db = openDb(DB_FILE);
let app;
try { app = createApp(db); }
catch (e) { console.error('Kan ikke starte: ' + e.message); process.exit(1); }
const server = app.listen(PORT, HOST, () => {
  console.log(`EPJ-migrering kjører på http://localhost:${PORT}  (database: ${DB_FILE})`);
  if (process.env.ALLOW_IPS) console.log(`IP-begrensning aktiv: ${process.env.ALLOW_IPS}`);
});

function shutdown() {
  app.close();
  server.close(() => { db.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
