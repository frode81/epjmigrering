-- Koordinator kan bytte rolle i én økt («Bytt rolle» under Konto) for å se og bruke appen som medarbeider eller kun lesing.
-- rolle er NULL for vanlige økter. Serveren gir bare denne økten den valgte rollen, og bare når kontoen faktisk er koordinator;
-- koordinatoren kan alltid bytte tilbake. Kjøres én gang (schema_migrations). Ikke legg PRAGMA-setninger her.
ALTER TABLE sessions ADD COLUMN rolle TEXT;
