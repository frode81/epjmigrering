-- Innlogging med Microsoft Entra ID. entra_oid er personens objekt-ID (oid) i kommunens Entra ID. NULL = vanlig konto med
-- passord. En konto med entra_oid logger bare inn med Microsoft; rollen og navnet hentes derfra ved hver innlogging.
-- Kjøres én gang (schema_migrations). Ikke legg PRAGMA-setninger her; D1 tillater dem ikke.
ALTER TABLE users ADD COLUMN entra_oid TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_entra_oid ON users(entra_oid) WHERE entra_oid IS NOT NULL;
