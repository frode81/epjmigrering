-- Ny status «delvis» (delvis ferdig) på brukere. SQLite kan ikke endre en CHECK-regel, så tabellen bygges om.
-- Ingen andre tabeller har fremmednøkkel til brukere. Kjøres én gang (schema_migrations), og hele filen er én transaksjon.
-- Ikke legg PRAGMA-setninger her; D1 tillater dem ikke.
CREATE TABLE brukere_ny (
  id           INTEGER PRIMARY KEY,
  epj_id       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  avd_id       INTEGER NOT NULL REFERENCES avdelinger(id),
  status       TEXT NOT NULL DEFAULT 'ny' CHECK (status IN ('ny','ferdig','avvik','delvis')),
  sjekk        TEXT NOT NULL DEFAULT '{}',
  notat        TEXT NOT NULL DEFAULT '',
  claim_by     INTEGER REFERENCES users(id),
  claim_until  INTEGER NOT NULL DEFAULT 0,
  done_by      INTEGER REFERENCES users(id),
  done_at      INTEGER NOT NULL DEFAULT 0,
  rad          INTEGER NOT NULL,
  import_at    INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
INSERT INTO brukere_ny (id, epj_id, avd_id, status, sjekk, notat, claim_by, claim_until, done_by, done_at, rad, import_at, updated_at)
  SELECT id, epj_id, avd_id, status, sjekk, notat, claim_by, claim_until, done_by, done_at, rad, import_at, updated_at FROM brukere;
DROP TABLE brukere;
ALTER TABLE brukere_ny RENAME TO brukere;
CREATE INDEX brukere_queue ON brukere(status, avd_id, rad);
CREATE INDEX brukere_claim ON brukere(claim_by);
CREATE INDEX brukere_ny_rad ON brukere(status, rad);
