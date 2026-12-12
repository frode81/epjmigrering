-- Indeks for oppslag på hvem som har gjort noe i loggen (brukes når ubrukte kontoer slettes).
-- Kjøres én gang (schema_migrations). Ikke legg PRAGMA-setninger her; D1 tillater dem ikke.
CREATE INDEX IF NOT EXISTS logg_user ON logg(user_id);
