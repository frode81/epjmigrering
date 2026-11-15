-- Indeks for køen: «neste ledige bruker» er status = 'ny' sortert på rad, uten avdelingsfilter.
-- Idempotent, som 0001. Ikke endre 0001_init.sql; nye endringer legges som nye filer.
CREATE INDEX IF NOT EXISTS brukere_ny_rad ON brukere(status, rad);
