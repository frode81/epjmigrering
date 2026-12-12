-- Bilder i instruksjonene til sjekkpunktene (f.eks. skjermbilder fra ny EPJ). Lagres i databasen som base64, så det virker
-- likt i Docker (SQLite) og Cloudflare (D1). Nettleseren skalerer ned bildet før opplasting; serveren godtar bare PNG,
-- JPEG og WebP opptil 600 kB. id er tilfeldig. Kjøres én gang (schema_migrations). Ikke legg PRAGMA-setninger her.
CREATE TABLE IF NOT EXISTS bilder (
  id         TEXT PRIMARY KEY,
  type       TEXT NOT NULL,
  data       TEXT NOT NULL,
  size       INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  created_by INTEGER
);
