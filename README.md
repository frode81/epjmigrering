# EPJ-migrering

Verktøy for manuell migrering av brukere fra gammel til ny EPJ. Koordinator laster
opp en Excel-liste med gamle EPJ-ID-er og avdeling; medarbeiderne henter én og én
bruker på mobil, huker av sjekklisten og markerer **Ferdig** eller **Avvik**. Et
dashboard viser fremdrift live – fint på storskjerm.

Opprinnelig en claude.ai-artefakt; nå en selvstendig app med egen server,
SQLite-database og innlogging.

## Kom i gang

Krever **Node.js 22.13 eller nyere** (bruker den innebygde `node:sqlite` – ingen
native avhengigheter).

```bash
cd epj-migrering
npm install
npm start
```

Åpne <http://localhost:3000>. Første gang blir du bedt om å opprette
koordinator-kontoen. Deretter:

1. **Admin → Last opp Excel**: velg kolonne for EPJ-ID og avdeling. Bare disse to
   kolonnene sendes til serveren – navn, fødselsnummer o.l. forlater aldri nettleseren.
2. **Admin → Medarbeidere og tilgang**: opprett en konto per person og gi dem
   brukernavn + midlertidig passord. De kan bytte passord selv under **Konto**.
3. Del adressen: `…/#migrer` på mobil, `…/#dashboard` på storskjerm.

## Roller

| Rolle | Kan |
|---|---|
| **Koordinator** (`admin`) | Alt: importere, endre tittel/sjekkliste, administrere kontoer, eksportere, slette |
| **Medarbeider** | Hente, reservere, krysse av, ferdigstille, registrere avvik, gjenåpne |
| **Kun lesing** (`leser`) | Se migrering og dashboard (f.eks. storskjerm) |

Det må alltid finnes minst én aktiv koordinator. Glemt passord: en koordinator
setter nytt under Admin, eller fra serveren:

```bash
npm run create-admin -- brukernavn "Fullt navn" nyttPassord123
```

## Slik fungerer det

- **Reservasjon**: «Hent neste bruker» reserverer atomisk på serveren i 20 minutter,
  så to personer får aldri samme bruker. Én aktiv reservasjon per person – tar du en
  ny, slippes den forrige. Reservasjonen forlenges hver gang du krysser av.
- **Live**: endringer pushes til alle åpne nettlesere med Server-Sent Events.
- **Historikk**: alle handlinger (reservert, overtatt, ferdig, avvik, gjenåpnet …)
  logges i tabellen `logg` og kan ses per bruker via «⋯ → Vis historikk».
- **Eksport**: «Last ned status som CSV» (semikolon, UTF-8 med BOM – åpnes rett i Excel).

## Konfigurasjon (miljøvariabler)

| Variabel | Standard | Beskrivelse |
|---|---|---|
| `PORT` | `3000` | Port serveren lytter på |
| `HOST` | `0.0.0.0` | Adresse serveren binder til |
| `DB_FILE` | `./data/epj-migrering.sqlite` | Sti til SQLite-fila |
| `COOKIE_SECURE` | – | Sett til `1` når appen kjøres bak HTTPS |
| `TRUST_PROXY` | – | F.eks. `1` bak nginx/Caddy, så innloggingsbegrensning bruker riktig IP |
| `TZ` | systemets | Tidssone for tidspunkt i CSV-eksporten (f.eks. `Europe/Oslo`) |

## Drift

**Docker:**

```bash
docker build -t epj-migrering .
docker run -d -p 3000:3000 -v epj-data:/data -e COOKIE_SECURE=1 -e TRUST_PROXY=1 epj-migrering
```

Kjør alltid bak HTTPS (f.eks. Caddy eller nginx) i produksjon – appen inneholder
EPJ-ID-er og notater om brukere.

**Backup:** databasen er én fil. Ta sikker kopi mens appen kjører med

```bash
sqlite3 data/epj-migrering.sqlite ".backup backup-$(date +%F).sqlite"
```

## Sikkerhet

- Passord hashes med scrypt; sesjoner er tilfeldige tokens i en `HttpOnly`,
  `SameSite=Lax`-cookie (bare SHA-256 av tokenet lagres i databasen), 14 dagers
  glidende utløp.
- Alle endrende API-kall må være JSON og komme fra samme opprinnelse (CSRF-vern).
- Maks 10 feilede innlogginger per IP/brukernavn per 15 minutter.
- Deaktivering eller nytt passord logger personen ut av alle enheter umiddelbart.
- CSV-eksporten nøytraliserer celler som starter med `=`, `+`, `-`, `@` (formel-injeksjon).

**Excel-leseren:** appen serverer SheetJS (`xlsx@0.18.5` fra npm) lokalt, så den
ikke er avhengig av CDN. Denne versjonen har kjente sårbarheter ved parsing av
ondsinnede filer (bare koordinatorens egen nettleser påvirkes). Nyere, fiksede
versjoner publiseres kun på SheetJS sitt eget CDN – oppgrader med:

```bash
npm install https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz
```

## Utvikling

```bash
npm run dev     # restarter ved filendringer
npm test        # API-tester (node:test) mot en database i minnet
```

```
server/
  index.js   oppstart
  app.js     Express-app: auth, API, live-oppdateringer
  db.js      SQLite-skjema
  auth.js    passord-hashing, sesjoner, innloggingsbegrensning
  cli.js     opprett/tilbakestill koordinator
public/
  index.html, styles.css, app.js   klienten (ingen byggesteg)
test/api.test.js
```
