-- Kvittering av avvik: koordinatoren ser på avviket i Admin → Avvik og kvitterer det ut når det er fulgt opp.
-- kvittert_by/kvittert_at: hvem og når (0 = ikke kvittert). kvittert_notat: valgfri kommentar om hva som ble gjort,
-- kryptert med DATA_KEY som notatene. Nullstilles når brukeren får ny status (nytt avvik må kvitteres på nytt).
-- Kjøres én gang (schema_migrations). Ikke legg PRAGMA-setninger her.
ALTER TABLE brukere ADD COLUMN kvittert_by INTEGER;
ALTER TABLE brukere ADD COLUMN kvittert_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE brukere ADD COLUMN kvittert_notat TEXT;
