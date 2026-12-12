-- Tidsbruk: når den nåværende reservasjonen startet (claim_at) og hvor lang tid behandlingen tok (tid_ms, i millisekunder).
-- tid_ms er tiden fra reservasjon til brukeren ble markert ferdig, delvis ferdig eller avvik. Behandles brukeren flere
-- ganger (f.eks. delvis ferdig og senere ferdig), legges øktene sammen. NULL = ukjent (behandlet før denne migreringen).
-- Kjøres én gang (schema_migrations). Ikke legg PRAGMA-setninger her; D1 tillater dem ikke.
ALTER TABLE brukere ADD COLUMN claim_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE brukere ADD COLUMN tid_ms INTEGER;
-- Pågående reservasjoner: beste anslag på start er utløpstiden minus én reservasjonsperiode (60 min).
UPDATE brukere SET claim_at = claim_until - 3600000 WHERE claim_by IS NOT NULL AND claim_until > 0;
