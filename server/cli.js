// Opprett eller tilbakestill en koordinator-konto fra kommandolinjen (Docker/Node).
//   npm run create-admin -- <brukernavn> "<Fullt navn>" <passord>
// Bruker samme database som appen: PostgreSQL når DATABASE_URL er satt, ellers SQLite (DB_FILE).
// For Cloudflare D1: opprett første koordinator via siden (se README).
import { openDatabase } from './open.js';
import { hashPassword, validatePassword, validateUsername } from './auth.js';

const [username, name, password] = process.argv.slice(2);
if (!username || !name || !password) {
  console.error('Bruk: npm run create-admin -- <brukernavn> "<Fullt navn>" <passord>');
  process.exit(1);
}
const err = validateUsername(username) || validatePassword(password);
if (err) { console.error(err); process.exit(1); }

const { db } = await openDatabase();
const pw = await hashPassword(password);
const existing = await db.get('SELECT id FROM users WHERE username = ?', [username]);
if (existing) {
  await db.batch([
    [`UPDATE users SET name = ?, pw = ?, role = 'admin', active = 1 WHERE id = ?`, [name, pw, existing.id]],
    ['DELETE FROM sessions WHERE user_id = ?', [existing.id]],
  ]);
  console.log(`Oppdaterte ${username} – nå aktiv koordinator med nytt passord.`);
} else {
  await db.run(`INSERT INTO users(username, name, pw, role, active, created_at) VALUES (?, ?, ?, 'admin', 1, ?)`, [username, name, pw, Date.now()]);
  console.log(`Opprettet koordinator ${username}.`);
}
await db.close();
