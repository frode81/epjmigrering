-- Kunngjøringer fra koordinator som vises som banner øverst på migreringssiden (f.eks. «Ny EPJ er nede 12–13»).
-- niva: 'info' eller 'viktig'. aktiv: 0/1 (av/på uten å slette). til: valgfritt utløp (ms), NULL = til den slås av.
-- updated_at øker ved hver endring, så en kunngjøring som er lukket av en medarbeider vises igjen når den endres.
-- Kjøres én gang (schema_migrations). Ikke legg PRAGMA-setninger her.
CREATE TABLE IF NOT EXISTS kunngjoringer (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  tekst      TEXT NOT NULL,
  niva       TEXT NOT NULL DEFAULT 'info',
  aktiv      INTEGER NOT NULL DEFAULT 1,
  til        INTEGER,
  created_at INTEGER NOT NULL,
  created_by INTEGER,
  updated_at INTEGER NOT NULL
);
