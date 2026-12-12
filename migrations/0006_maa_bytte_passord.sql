-- Kontoer som har fått et startpassord fra koordinatoren (masseimport eller nye startpassord) må velge eget passord
-- ved første innlogging. 1 = må bytte. Kjøres én gang (schema_migrations). Ikke legg PRAGMA-setninger her; D1 tillater dem ikke.
ALTER TABLE users ADD COLUMN must_change INTEGER NOT NULL DEFAULT 0;
