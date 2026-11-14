// Opprett eller tilbakestill en koordinator-konto fra kommandolinjen.
//   npm run create-admin -- <brukernavn> "<Fullt navn>" <passord>
import { openDb } from './db.js';
import { hashPassword, validatePassword, validateUsername } from './auth.js';

const [username, name, password] = process.argv.slice(2);
if (!username || !name || !password) {
  console.error('Bruk: npm run create-admin -- <brukernavn> "<Fullt navn>" <passord>');
  process.exit(1);
}
const err = validateUsername(username) || validatePassword(password);
if (err) { console.error(err); process.exit(1); }

const db = openDb(process.env.DB_FILE || './data/epj-migrering.sqlite');
const pw = await hashPassword(password);
const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
if (existing) {
  db.prepare(`UPDATE users SET name = ?, pw = ?, role = 'admin', active = 1 WHERE id = ?`).run(name, pw, existing.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(existing.id);
  console.log(`Oppdaterte ${username} – nå aktiv koordinator med nytt passord.`);
} else {
  db.prepare(`INSERT INTO users(username, name, pw, role, active, created_at) VALUES (?, ?, ?, 'admin', 1, ?)`).run(username, name, pw, Date.now());
  console.log(`Opprettet koordinator ${username}.`);
}
db.close();
