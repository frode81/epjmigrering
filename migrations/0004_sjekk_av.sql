-- Hvem som kvitterte hvert sjekkpunkt ({"k1": brukerId, …}). Brukes til regelen «må kvitteres av en annen enn forrige punkt».
-- Eksisterende avkrysninger har ingen kjent person ('{}'), og regelen behandler dem som ukjente. Kjøres én gang (schema_migrations).
ALTER TABLE brukere ADD COLUMN sjekk_av TEXT NOT NULL DEFAULT '{}';
