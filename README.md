# EPJ-migrering

Verktøy for manuell migrering av brukere fra gammel til ny EPJ. Koordinator laster opp en
Excel-liste med gamle EPJ-ID-er og avdeling. Medarbeiderne henter én og én bruker (typisk på
mobil), huker av sjekklisten og markerer **Ferdig** eller **Avvik**. En live oversikt viser
fremdrift, også på storskjerm uten innlogging.

Appen har egen innlogging (eller Microsoft Entra ID). Vi anbefaler ett av to oppsett for drift:

- **Docker / Node.js med en SQLite-fil.** Anbefalt for drift i kommunen. Se [Docker](#docker).
- **Docker / Node.js med PostgreSQL**, f.eks. i Azure, ved å sette `DATABASE_URL`. Se [PostgreSQL og Azure](#postgresql-og-azure).
  I Azure kan alt settes opp med ett klikk: [Deploy to Azure](#ett-klikk-i-azure-deploy-to-azure).

Samme kode kan også kjøre på Cloudflare Workers. Det brukes til demo og er ikke anbefalt for drift
(se [Cloudflare Workers og D1](#cloudflare-workers-og-d1)).

**Innhold:** [Om verktøyet](#om-verktøyet) · [Kom i gang](#kom-i-gang) · [Docker](#docker) ·
[PostgreSQL og Azure](#postgresql-og-azure) · [Cloudflare Workers og D1](#cloudflare-workers-og-d1) · [Bruk](#bruk) ·
[Roller](#roller) · [Microsoft-innlogging](#innlogging-med-microsoft-entra-id) · [Infoskjermer](#infoskjermer-uten-innlogging) ·
[Konfigurasjon](#konfigurasjon) · [Mange brukere samtidig](#mange-brukere-samtidig) · [Sikkerhet](#sikkerhet) ·
[Driftssjekkliste](#driftssjekkliste) · [Før dere går live](#før-dere-går-live) · [Backup](#backup-og-gjenoppretting) ·
[Utvikling](#utvikling) · [Lisens](#lisens)

## Om verktøyet

EPJ-migrering er et lite internt verktøy som hjelper en kommune med å flytte brukere fra gammelt til
nytt journalsystem (EPJ), én bruker om gangen. Verktøyet holder oversikt over hvem som er ferdig,
hvem som jobber med hvem, og hvilke avvik som må følges opp. Det erstatter ikke journalsystemet og
flytter ikke selve journaldataene.

**Hva lagres i verktøyet:**

- **Fra importlisten:** gammel EPJ-ID og avdelingsnavn. Listen lastes opp av koordinator.
- **Underveis:** status (gjenstår / pågår / ferdig / avvik), avkryssing av sjekklisten, og
  fritekstnotater.
- **Brukerkontoer:** navn og brukernavn til de som bruker verktøyet, samt en logg over hvem som gjorde hva.

Verktøyet lagrer **ikke** pasientnavn, fødselsnummer eller journalinnhold, men notatfeltet kan
brukes feil. Derfor skal det aldri skrives personidentifiserende opplysninger i notatene.

> **Personvern: vurder selv om og hvordan verktøyet skal brukes.** Behandlingen av EPJ-ID-er er
> personopplysninger, selv om de ikke er direkte navn. Før bruk bør dere avklare behandlingsgrunnlag,
> formål, hvem som får tilgang, hvor lenge data skal lagres, og om dere trenger en
> personvernkonsekvensvurdering (DPIA) eller avtale med databehandler. Vurderingen er ansvaret til
> den enkelte virksomheten og er ikke gjort i dette prosjektet.

**Anbefalt oppsett:** Kjør verktøyet som Docker-container på en server som IKT-avdelingen
kontrollerer, i et nettverk der bare de som skal bruke verktøyet har tilgang. Brannmur og
nettverksregler, HTTPS-proxy og innloggingskrav bør settes av IKT. Se [Docker](#docker) og
[Sikkerhet](#sikkerhet).

### Slik fungerer migreringen

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Gjenstår: Import (Excel)
    Gjenstår --> Pågår: Hent neste bruker (60 min reservasjon)
    Pågår --> Gjenstår: Legg tilbake i køen / reservasjon utløper
    Pågår --> Ferdig: Ferdig
    Pågår --> Avvik: Avvik (notat påkrevd)
    Avvik --> Gjenstår: Gjenåpne
    Avvik --> Kvittert: Koordinator kvitterer ut
    Kvittert --> Avvik: Angre kvittering
    Ferdig --> [*]
    Kvittert --> [*]
```

En medarbeider reserverer én bruker av gangen. Reservasjonen varer i 60 minutter og kan forlenges.
Blir den ikke brukt, går brukeren automatisk tilbake i køen, så to personer ikke jobber med samme bruker.

### Teknisk oppbygging

Appen er én kodebase med to driftsformer. Forretningslogikken (`server/app.js`) er den samme. Det
som skiller dem, er databasen, live-oppdateringene og de statiske filene.

```mermaid
flowchart LR
    subgraph Klient["Nettleser / mobil / infoskjerm"]
        UI["public/app.js<br/>(ren JavaScript, ingen rammeverk)"]
    end

    subgraph Docker["Docker / Node.js"]
        N["server/index.js<br/>Hono + @hono/node-server"]
        SQ[("SQLite-fil /data<br/>eller PostgreSQL")]
        SSE1["SSE i prosessen<br/>(hub.js)"]
    end

    subgraph CF["Cloudflare Workers"]
        W["server/worker.js<br/>Hono"]
        D1[("D1-database")]
        DO["Durable Object Hub<br/>(SSE)"]
        AS["ASSETS<br/>dist/public"]
    end

    UI -- "HTTPS / JSON" --> N
    UI -- "HTTPS / JSON" --> W
    N --> SQ
    N --> SSE1
    SSE1 -. "sanntid" .-> UI
    W --> D1
    W --> DO
    DO -. "sanntid" .-> UI
    W --> AS
    N -. "statiske filer" .-> UI
```

| Del | Fil | Ansvar |
|---|---|---|
| Kjerne | `server/app.js` | API-ruter, roller, reservasjon, tidsbruk, import av brukere og kontoer, rapport, migreringsliste, instruksjoner og bilder, kunngjøringer, eksport, sikkerhetskopi |
| Innlogging | `server/auth.js` | Passord (scrypt), sesjoner, engangslenker, innloggingsbegrensning |
| Kryptering | `server/vault.js` | Notater og loggdetaljer krypteres med AES-256-GCM (`DATA_KEY`) |
| Database | `server/db.js` / `server/pg.js` / `server/d1.js` | Samme grensesnitt mot SQLite, PostgreSQL og D1. `server/open.js` velger SQLite eller PostgreSQL (`DATABASE_URL`) |
| Automatisk backup | `server/autobackup.js` | Kopi av SQLite-databasen hver time til `BACKUP_DIR`, med rydding (kun Docker/Node) |
| Sanntid | `server/hub.js` | Server-Sent Events til alle åpne skjermer og brukere |
| Skjema | `migrations/*.sql`, `migrations/postgres/*.sql` | Databaseskjema for SQLite/D1 og for PostgreSQL. Filene kjøres i navnerekkefølge, hver bare én gang |
| Klient | `public/app.js`, `public/styles.css` | Hele brukergrensesnittet, uten byggesteg for Docker |
| Excel | `vendor/xlsx-0.20.3.tgz` | SheetJS for import og eksport av Excel, lagret i repoet fordi den ikke publiseres på npm |
| Tester | `test/*.test.js` | node:test mot en SQLite-database i minnet, og i GitHub Actions også mot PostgreSQL. Kjøres før hver commit (`.githooks/`) og i GitHub Actions |

Datamodellen har elleve tabeller. Hver bruker i importlisten får én rad i `brukere`, og hver handling
skrives i `logg`. Resten er kontoer, innlogging, oppsett, skjermer, bilder og kunngjøringer:

```mermaid
erDiagram
    avdelinger ||--o{ brukere : "tilhører"
    users ||--o{ brukere : "reserverer / fullfører"
    users ||--o{ logg : "gjør"
    brukere ||--o{ logg : "har historikk"
    users ||--o{ sessions : "har"
    users ||--o{ login_tokens : "har"
    users ||--o{ bilder : "laster opp"
    users ||--o{ kunngjoringer : "skriver"

    avdelinger { int id string navn }
    brukere { int id string epj_id int avd_id string status string sjekk string sjekk_av string notat int claim_by int claim_at int claim_until int tid_ms int done_by int done_at int kvittert_by int kvittert_at string kvittert_notat int rad int updated_at }
    users { int id string username string name string role bool active bool must_change int last_login string entra_oid }
    logg { int id int at int user_id int bruker_id string handling string detaljer string epj_id }
    sessions { string token int user_id int expires_at string rolle }
    login_tokens { string token int user_id int created_by int expires_at }
    bilder { string id string type string data int size int created_by }
    kunngjoringer { int id string tekst string niva bool aktiv int til int created_by int updated_at }
    screens { int id string name string token string allow int last_seen }
    settings { string key string value }
    rate_limits { string key int n int until }
```

| Tabell | Innhold |
|---|---|
| `brukere` | Én rad per bruker som skal migreres. `status` er `ny`, `ferdig`, `delvis` eller `avvik`. `sjekk` og `sjekk_av` er JSON med avkrysninger (`true`, `false` eller `"na"` = ikke aktuelt) og hvem som kvitterte hvert punkt. `claim_at`/`claim_until` er reservasjonen, og `tid_ms` er samlet behandlingstid. `kvittert_by`/`kvittert_at`/`kvittert_notat` er kvitteringen av et avvik (hvem, når, kryptert kommentar); nullstilles når brukeren får ny status |
| `users` | Kontoer med rolle. `must_change` = 1 betyr at startpassordet må byttes ved neste innlogging |
| `logg` | Alle handlinger, med EPJ-ID lagret direkte så historikken overlever «Slett alle». Slettes aldri |
| `settings` | Oppsett som nøkkel/JSON-verdi, f.eks. migreringsnavn, sjekkliste og instruksjoner per punkt, og hjelpetekst per rolle (`hjelp:admin`, `hjelp:medarbeider`, `hjelp:leser`; mangler nøkkelen, gjelder standardteksten i `server/defaults.js`) |
| `bilder` | Bilder i instruksjoner og hjelp (PNG, JPEG eller WebP, base64, maks 600 kB). Slettes når verken punkter eller hjelpetekster bruker dem |
| `kunngjoringer` | Kunngjøringer som vises som banner på migreringssiden. `niva` er `info` eller `viktig`, `aktiv` slår den av/på, `til` er valgfritt utløp. Maks 50, 500 tegn |
| `screens` | Infoskjermer med egen lenke og valgfri IP-liste |
| `sessions`, `login_tokens` | Innloggingsøkter og engangslenker, lagret som SHA-256-hash. `sessions.rolle` er rollen en koordinator har byttet til i økten (NULL = vanlig) |
| `rate_limits` | Tellere for innloggingsforsøk per brukernavn og per IP |

Migreringene i `migrations/` bygger skjemaet steg for steg. Hver fil kjøres bare én gang og føres i `schema_migrations`:

| Fil | Endring |
|---|---|
| `0001` | Grunnskjema |
| `0002` | Indekser |
| `0003` | Status `delvis` |
| `0004` | `sjekk_av` (hvem som kvitterte hvert punkt) |
| `0005` | Tidsbruk (`claim_at`, `tid_ms`) |
| `0006` | `must_change` (bytte av startpassord) |
| `0007` | Indeks på `logg.user_id` |
| `0008` | Tabellen `bilder` |
| `0009` | Tabellen `kunngjoringer` |
| `0010` | Kvittering av avvik (`kvittert_by`, `kvittert_at`, `kvittert_notat`) |
| `0011` | `users.entra_oid` (kobling til Microsoft Entra ID) |
| `0012` | `sessions.rolle` (bytt rolle) |

PostgreSQL har hele skjemaet til og med `0012` i én fil (`migrations/postgres/0012_skjema.sql`). Nye migreringer får samme nummer i begge mappene.

Notater og loggdetaljer lagres kryptert. Sesjonstokener og engangslenker lagres bare som
SHA-256-hash. Infoskjermer får bare anonymiserte data, uten EPJ-ID og notater.

Et vanlig kall, for eksempel når medarbeideren henter neste bruker:

```mermaid
sequenceDiagram
    actor M as Medarbeider
    participant K as Nettleser
    participant A as API (app.js)
    participant D as Database
    participant S as Sanntid (SSE)

    M->>K: Trykker «Hent neste bruker»
    K->>A: POST /api/next
    A->>D: Reserver første ledige (60 min)
    D-->>A: Bruker
    A->>D: Skriv logg
    A-->>K: Bruker (EPJ-ID, sjekkliste)
    A->>S: Oppdater oversikt og skjermer
    S-->>K: Ny fremdrift
```

### Skjermbilder

<p align="center">
  <img src="docs/skjermbilder/migrer-mobil.png" alt="Migrer-visningen på mobil: sjekklisten for én bruker" width="340">
</p>

<p align="center">
  <img src="docs/skjermbilder/oversikt.png" alt="Statusoversikt med fremdrift per avdeling" width="900">
</p>

<p align="center">
  <img src="docs/skjermbilder/admin.png" alt="Admin: oppsett av sjekkliste" width="900">
</p>

Bildene bruker testdata. Avdelingsnavnene og EPJ-ID-ene er fiktive.

---

## Kom i gang

Krever **Node.js 22.13 eller nyere** (bruker innebygde `node:sqlite`, ingen native avhengigheter).

```bash
npm ci
npm start
```

Skal notatene krypteres i databasen, sett nøkkelen før første oppstart
(se [Kryptering av notater](#kryptering-av-notater)):

```bash
export DATA_KEY="$(openssl rand -base64 32)"   # lagre verdien trygt, du trenger den hver gang appen starter
npm start
```

Åpne <http://localhost:3000>. Første gang oppretter du koordinator-kontoen. **Gjør dette
umiddelbart etter at tjenesten er startet:** så lenge det ikke finnes noen brukere, kan den som
først åpner siden opprette koordinatoren. Du kan også opprette den fra serveren (se
[Glemt passord](#glemt-passord-og-første-koordinator)) før tjenesten gjøres tilgjengelig.

## Docker

Komplett oppskrift for en Linux-server med Docker. Alt kan kopieres rett inn.

Appen ligger som ferdig image i GitHub Container Registry: `ghcr.io/frode81/epjmigrering`. Serveren trenger
verken git eller koden, bare Docker og utgående tilgang til `ghcr.io`. Se [Versjoner og ferdig image](#versjoner-og-ferdig-image).

**1. Lag en mappe til nøkkelen**

```bash
mkdir -p ~/epj-migrering && cd ~/epj-migrering
```

**2. Lag krypteringsnøkkel (bare første gang)**

```bash
[ -f nokkel.txt ] || openssl rand -base64 32 > nokkel.txt   # lager bare ny nøkkel hvis den ikke finnes
chmod 600 nokkel.txt
```

- Ta en kopi av `nokkel.txt` et trygt sted, atskilt fra sikkerhetskopiene. Uten den kan ikke notatene leses.
- Kjør alle kommandoene under fra denne mappa. (Bygger du selv fra koden, er `nokkel.txt` i `.gitignore` og `.dockerignore`, så den havner verken i git eller i imaget.)

**3. Hent og start**

```bash
docker pull ghcr.io/frode81/epjmigrering:1

docker run -d --name epj-migrering --restart unless-stopped \
  -p 127.0.0.1:3000:3000 \
  -v epj-data:/data \
  -v /srv/epj-backup:/backup \
  -e BACKUP_DIR=/backup \
  -e COOKIE_SECURE=1 \
  -e TRUST_PROXY=1 \
  -e LOGIN_IP_MAX=1000 \
  -e DATA_KEY="$(cat nokkel.txt)" \
  ghcr.io/frode81/epjmigrering:1
```

- `ghcr.io/frode81/epjmigrering:1`: siste versjon 1.x. Vil du låse til én bestemt versjon, bruk f.eks. `:1.0.0`. Se [Versjoner og ferdig image](#versjoner-og-ferdig-image).
- `-v epj-data:/data`: SQLite-databasen ligger i Docker-volumet `epj-data`. Uten volum mister du alt når containeren fjernes.
- `-v /srv/epj-backup:/backup` og `BACKUP_DIR=/backup`: automatisk sikkerhetskopi hver time til mappa `/srv/epj-backup` på serveren. Lag mappa først med `sudo mkdir -p /srv/epj-backup && sudo chown 1000:1000 /srv/epj-backup` (containeren kjører som bruker 1000). Fjern begge linjene for å slå det av. Se [Automatisk backup (Docker)](#automatisk-backup-docker).
- `-p 127.0.0.1:3000:3000`: bare en proxy på samme maskin når appen. Sett en HTTPS-proxy (Caddy, nginx, Traefik …) foran, se [Driftssjekkliste](#driftssjekkliste).
- `COOKIE_SECURE=1`: appen nås over HTTPS. Fjern linja bare ved testing over http.
- `TRUST_PROXY=1`: **bare** når en proxy står foran og overskriver `X-Forwarded-For`. Står appen direkte på nettet, fjern linja, ellers kan hvem som helst forfalske IP-adressen sin.
- `LOGIN_IP_MAX=1000`: når alle medarbeiderne kommer fra samme kommune-IP (NAT/proxy). Har hver bruker egen IP, kan linja fjernes (standard 100). Se [Mange brukere samtidig](#mange-brukere-samtidig).
- Databasetabellene opprettes og oppgraderes automatisk ved oppstart.
- Containeren kjører som ikke-privilegert bruker (`node`) og har en helsesjekk (`/healthz`).

**4. Sjekk at den kjører**

```bash
docker inspect -f '{{.State.Health.Status}}' epj-migrering   # «healthy» etter ca. 30 sek
docker logs epj-migrering
```

**5. Opprett første koordinator (gjør dette med en gang)**

```bash
docker exec -it epj-migrering node --disable-warning=ExperimentalWarning server/cli.js brukernavn "Fullt navn" 'EtSterktPassord123'
```

- Så lenge det ikke finnes brukere, kan den som først åpner siden bli koordinator. Opprett kontoen før proxyen slippes til.
- Samme kommando tilbakestiller passordet til en koordinator som har glemt det.

**Oppdatere til ny versjon**

```bash
cd ~/epj-migrering
docker pull ghcr.io/frode81/epjmigrering:1
docker stop epj-migrering && docker rm epj-migrering
# kjør så docker run-kommandoen fra steg 3 på nytt (samme volum og samme nokkel.txt)
docker logs epj-migrering | head -1   # viser versjonen, f.eks. «EPJ-migrering 1.1.0 kjører på …»
```

- Data i volumet `epj-data` beholdes. Nye databasemigreringer kjøres automatisk ved oppstart.
- Med automatisk backup tas en kopi hver gang containeren starter. Uten: ta en sikkerhetskopi først (Admin → Eksport og sikkerhetskopi, se [Backup og gjenoppretting](#backup-og-gjenoppretting)).
- Rydd bort gamle images ved behov: `docker image prune`.
- Gå tilbake til en tidligere versjon: bytt `:1` med versjonsnummeret, f.eks. `:1.0.0`, i `docker pull` og `docker run`.
  Det går bare hvis den nye versjonen ikke har endret databasen; ellers gjenopprett sikkerhetskopien fra før oppdateringen.

**Feil: «DATA_KEY passer ikke til databasen»** (containeren restarter hele tiden)

- Volumet `epj-data` har en database fra før, kryptert med en annen nøkkel. Skjer typisk hvis `nokkel.txt` er laget på nytt, eller kommandoene kjøres fra en annen mappe.
- Har du den gamle nøkkelen: legg den i `nokkel.txt`, fjern containeren og kjør `docker run` fra steg 3 igjen.
- Er det en ny installasjon uten data du trenger (**sletter alt i databasen**):

```bash
docker rm -f epj-migrering
docker volume rm epj-data
# kjør så docker run-kommandoen fra steg 3 på nytt, og opprett koordinator (steg 5)
```

### Versjoner og ferdig image

GitHub Actions bygger imaget (`.github/workflows/docker.yml`) og legger det i GitHub Container Registry. Imaget
virker både på vanlige servere (amd64) og ARM (f.eks. Mac med Apple-brikke).

| Merkelapp | Hva | Bruk |
|---|---|---|
| `:1.2.3` | Nøyaktig denne versjonen | Når dere vil styre hver oppgradering selv |
| `:1.2`, `:1` | Siste 1.2.x / siste 1.x | Anbefalt i drift (`:1`): får rettinger, men ikke endringer som krever omlegging |
| `:latest` | Siste versjon | Enkel testing |
| `:main` | Siste kode på main, ikke en utgitt versjon | Bare til testing |

**Lage ny versjon (utvikler):** Velg versjonsnummer etter [semver](https://semver.org/lang/no/): siste tall for rettinger,
midterste for nye funksjoner, første når noe må gjøres annerledes ved oppgradering. Lag så en release på GitHub
(Releases → Draft a new release → ny tag, f.eks. `v1.1.0`), eller fra terminalen:

```bash
git checkout main && git pull
git tag v1.1.0
git push origin v1.1.0
```

Actions kjører testene, bygger og publiserer `1.1.0`, `1.1`, `1` og `latest` (tar 5–10 min, følg med under Actions).
Hver push til main gir i tillegg `:main`. Pull requests bygges bare, for å sjekke at Dockerfile virker.

**Bygge selv i stedet** (f.eks. med egne endringer, eller uten tilgang til `ghcr.io`):

```bash
git clone https://github.com/frode81/epjmigrering.git
cd epjmigrering
docker build -t epj-migrering .
# bruk så epj-migrering i stedet for ghcr.io/frode81/epjmigrering:1 i docker run
```

**Uten internett på serveren:** hent imaget på en annen maskin og flytt det som fil:

```bash
docker pull --platform linux/amd64 ghcr.io/frode81/epjmigrering:1.1.0
docker save ghcr.io/frode81/epjmigrering:1.1.0 | gzip > epj-migrering-1.1.0.tar.gz
# kopier fila til serveren, og der:
docker load < epj-migrering-1.1.0.tar.gz
```

## PostgreSQL og Azure

Docker-varianten kan bruke **PostgreSQL** i stedet for en SQLite-fil. Det er nyttig der appen skal kjøre som en
administrert tjeneste uten egen disk, f.eks. **Azure Container Apps** eller **Azure App Service** med
**Azure Database for PostgreSQL**. (SQLite på Azure Files fungerer ikke godt: det er nettverkslagring, og SQLite
får låsefeil der.)

**Slik velger du:** sett `DATABASE_URL`. Er den satt, brukes PostgreSQL, ellers SQLite (`DB_FILE`) som før. Alt annet er likt.

```bash
docker run -d --name epj-migrering -p 3000:3000 \
  -e DATABASE_URL='postgres://epj:PASSORD@server.postgres.database.azure.com:5432/epj?sslmode=verify-full' \
  -e DATA_KEY_FILE=/run/secrets/data_key -v "$PWD/nokkel.txt:/run/secrets/data_key:ro" \
  -e COOKIE_SECURE=1 -e TRUST_PROXY=1 -e LOGIN_IP_MAX=1000 \
  ghcr.io/frode81/epjmigrering:1
```

- **Tabellene lages automatisk** ved første oppstart (`migrations/postgres/`), og nye migreringer kjøres ved oppdatering.
  Brukeren i `DATABASE_URL` må få lage tabeller i databasen (eier av databasen, eller `CREATE` på skjemaet `public`).
- **PostgreSQL 13 eller nyere**, med ICU (standard i Azure og i det offisielle Docker-imaget). Brukernavn og EPJ-ID er
  uavhengige av store/små bokstaver, som i SQLite.
- **TLS:** Azure krever kryptert forbindelse. Bruk `?sslmode=verify-full` (sertifikatet sjekkes mot vanlige rotsertifikater).
- **Passordet i adressen:** spesialtegn må URL-kodes (`@` blir `%40`, `#` blir `%23` osv.). Adressen kan også ligge i en fil
  (`DATABASE_URL_FILE`), som `DATA_KEY_FILE`.
- **Første koordinator:** åpne appen og opprett den på siden (se [Kom i gang](#kom-i-gang)), eller kjør
  `node server/cli.js <brukernavn> "<Fullt navn>" <passord>` i containeren med samme `DATABASE_URL`.
- **Kjør én instans.** Live-oppdateringene (SSE) går i prosessen, så alle må være koblet til samme instans. I Azure Container
  Apps: sett min og maks replikaer til 1. Én instans tåler 200 samtidige medarbeidere (se [Mange brukere samtidig](#mange-brukere-samtidig)).
- **Backup:** `BACKUP_DIR` brukes ikke med PostgreSQL. Azure tar backup automatisk og kan gjenopprette til et tidspunkt
  (7–35 dager). «Last ned sikkerhetskopi» i appen gir en `.sql`-fil, se [Backup og gjenoppretting](#backup-og-gjenoppretting).
- **Antall tilkoblinger:** `PG_POOL_MAX` (standard 10) er nok for vanlig bruk. Den minste Azure-serveren (Burstable B1ms) tillater rundt 50.

### Ett klikk i Azure («Deploy to Azure»)

[![Deploy to Azure](https://aka.ms/deploytoazurebutton)](https://portal.azure.com/#create/Microsoft.Template/uri/https%3A%2F%2Fraw.githubusercontent.com%2Ffrode81%2Fepjmigrering%2Fmain%2Fazure%2Fazuredeploy.json)

Knappen åpner Azure-portalen med et skjema. Velg abonnement, ressursgruppe (lag gjerne en ny, f.eks. `epj-migrering`)
og region (**Norway East**), og trykk **Review + create**. Etter 5–10 minutter er dette laget:

| Ressurs | Hva | Ca. pris |
|---|---|---|
| App Service-plan (Linux, B1) og nettapp | Kjører `ghcr.io/frode81/epjmigrering:1` som én instans, bare HTTPS | ca. 13 USD/mnd |
| Azure Database for PostgreSQL – Flexible Server (Burstable B1ms, 32 GB, PostgreSQL 16) | Databasen `epj`, backup med gjenoppretting til et tidspunkt (14 dager) | ca. 15–20 USD/mnd |

Sjekk prisen for deres avtale i [priskalkulatoren](https://azure.microsoft.com/pricing/calculator/). Alt ligger i
ressursgruppen, så **sletter dere ressursgruppen, er alt borte** (også databasen og backupen).

**Dette settes opp automatisk:** `DATABASE_URL` (med `sslmode=verify-full`), en tilfeldig `DATA_KEY` og et tilfeldig
databasepassord, `COOKIE_SECURE=1`, `TRUST_PROXY=1`, `LOGIN_IP_MAX=1000`, `PUBLIC_URL` og `TZ=Europe/Oslo`.
Databasen tar bare imot tilkoblinger fra Azure-tjenester (brannmurregelen «Allow Azure services»).

**Etterpå:**

1. Åpne adressen under **Outputs** i utrullingen (`appAdresse`, `https://<navn>.azurewebsites.net`). Første oppstart
   tar et par minutter mens imaget hentes. Opprett første koordinator **med en gang**.
2. **Ta vare på `DATA_KEY`:** nettappen → *Settings → Environment variables*. Kopier verdien til et trygt sted,
   atskilt fra databasen. Uten den kan ikke notatene leses etter en gjenoppretting til en ny app.
3. **Microsoft-innlogging (valgfritt):** feltene for Entra kan stå tomme ved første utrulling. Registrer så appen i
   Entra ID (se [Oppsett i Entra ID](#oppsett-i-entra-id-kommunens-it)) med redirect-URI-en fra **Outputs**
   (`entraRedirectUri`), og legg til `INNLOGGING`, `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID` og `ENTRA_CLIENT_SECRET`
   under *Environment variables*. Appen starter på nytt av seg selv.
4. **Egen adresse (valgfritt):** nettappen → *Custom domains*. Endre da `PUBLIC_URL` og redirect-URI-en i Entra til samme adresse.

**Oppdatering:** med merkelappen `1` henter App Service ny 1.x-versjon når appen startes på nytt (*Overview → Restart*).
For å låse til en versjon: *Deployment Center* → endre merkelappen, f.eks. til `1.0.1`.

> **Ikke kjør malen på nytt** mot samme ressursgruppe for å oppdatere. Da lages en ny `DATA_KEY` og et nytt
> databasepassord (med mindre dere fyller inn de samme frøene), og appen starter ikke (de gamle notatene kan ikke leses med ny nøkkel). Skulle det skje: legg den
> gamle `DATA_KEY` tilbake under *Environment variables*.

**Feilen «The value of the 'Version' should be in: []»** betyr at Azure ikke tilbyr PostgreSQL i den valgte regionen
for abonnementet deres (gjelder ofte nye abonnementer og Norway East). Slett ressursgruppen og prøv igjen med en annen
**Database Region**, f.eks. `swedencentral` eller `northeurope` (begge i EU). Appen kan fortsatt stå i Norway East.
Vil dere ha databasen i Norge, kan dere be om tilgang under *Help + support → Quotas* i portalen.

**Teste malen uten å røre noe:** lag en egen ressursgruppe, f.eks. `epj-test`, trykk knappen og velg den. Prøv appen,
og slett ressursgruppen etterpå (*Resource groups → epj-test → Delete resource group*). Da stopper også kostnadene.
Med Azure CLI kan dere se hva som blir laget før noe opprettes:

```bash
az group create -n epj-test -l norwayeast
az deployment group what-if -g epj-test --template-file azure/main.bicep
az deployment group create -g epj-test --template-file azure/main.bicep   # selve utrullingen
az group delete -n epj-test                                                 # rydd opp
```

Malen ligger i `azure/main.bicep`. `azure/azuredeploy.json` er bygget fra den (knappen bruker JSON-fila) og bygges på
nytt med `az bicep build -f azure/main.bicep --outfile azure/azuredeploy.json` etter endringer.

### Oppsett for hånd

1. Opprett **Azure Database for PostgreSQL – Flexible Server** (f.eks. Burstable B1ms, PostgreSQL 16, region Norway East)
   og en database `epj`. Velg privat tilgang (VNet) hvis mulig, ellers brannmurregel for Azure-tjenester.
2. Bygg imaget og legg det i Azure Container Registry: `az acr build -r <register> -t epj-migrering:latest .`
3. Opprett en **Container App** fra imaget med ingress på port 3000 (HTTPS), min/maks replikaer 1, og secrets for
   `DATABASE_URL` og `DATA_KEY`. Sett også `COOKIE_SECURE=1`, `TRUST_PROXY=1` og `LOGIN_IP_MAX=1000`.
4. Åpne adressen og opprett koordinator med en gang. Lagre `DATA_KEY` trygt, atskilt fra databasen.

## Cloudflare Workers og D1

> Brukes til demo. For drift i kommunen anbefaler vi [Docker](#docker) med SQLite eller [PostgreSQL](#postgresql-og-azure).

Samme app kjører på Workers. Forskjellene er bare *hvor* databasen, live-forbindelsene og de statiske filene ligger:

| | Docker / Node | Cloudflare |
|---|---|---|
| Database | SQLite-fil (`DB_FILE`) | D1 (binding `DB`) |
| Skjema | Alle filer i `migrations/` kjøres ved oppstart, i navnerekkefølge, hver bare én gang (føres i tabellen `schema_migrations`) | Alle filer i `migrations/` med `wrangler d1 migrations apply` |
| Live-oppdateringer (SSE) | i prosessen | Durable Object `Hub` (binding `HUB`) |
| Statiske filer | `public/` + `node_modules` | `dist/public` (bygges med `npm run build`) |
| Klientens IP | socket (+ `TRUST_PROXY`) | `CF-Connecting-IP` (`TRUST_PROXY` brukes ikke) |
| Kryptering | `DATA_KEY` / `DATA_KEY_FILE` | `DATA_KEY` som Worker-secret |
| Sikkerhetskopi | SQLite-fil | SQL-fil med `INSERT`-setninger |

**Første gangs oppsett:**

```bash
npm ci
npx wrangler login
npm run cf:deploy                              # bygger, deployer (oppretter D1-databasen i EU første gang) og kjører migreringer
openssl rand -base64 32 | npx wrangler secret put DATA_KEY   # lagre nøkkelen også et trygt sted
```

D1-databasen opprettes automatisk med `jurisdiction: "eu"` i `wrangler.jsonc`, så dataene lagres bare i EU. Jurisdiksjonen kan ikke endres etterpå. Sett `DATA_KEY` rett etter første deploy, før noen legger inn data.

Åpne adressen Wrangler skriver ut og opprett koordinator-kontoen **med en gang** (se
[Kom i gang](#kom-i-gang)). `ALLOW_IPS` kan settes i `wrangler.jsonc` under `vars` for å åpne
appen bare for kontorets nett. Egne domener og Cloudflare Access settes opp i Cloudflare-panelet.

**Lokalt:** `npm run cf:dev` bygger, lager en lokal D1 og starter `wrangler dev`. Lag `.dev.vars`
med `DATA_KEY=…` og `COOKIE_SECURE=0` (lokal utvikling går over http).

**Oppdateringer:** `npm run cf:deploy` igjen. Nye migreringer legges som nye filer i `migrations/`
(f.eks. `0013_….sql`, og samme nummer i `migrations/postgres/`), aldri ved å endre en som allerede er kjørt.

**Gode å vite på Cloudflare**
- Passord hashes med scrypt, som bruker mer enn de 10 ms CPU-tid gratisplanen gir per forespørsel.
  Bruk **Workers Paid**.
- Åpne live-forbindelser holdes av én Durable Object, som regnes som aktiv så lenge noen har appen
  åpen. For et lite team er det ubetydelig, men det er ikke gratis hele døgnet.
- D1 har ingen transaksjoner på tvers av setninger. Appen bruker derfor enkeltsetninger og
  «compare-and-set», slik at to medarbeidere aldri får samme bruker. Testene, også de med samtidige kall, kjøres mot D1 lokalt (`TEST_DB=d1 npm test`) i GitHub Actions.
- `/healthz` finnes ikke på Workers. Feil oppsett (feil `DATA_KEY`, ugyldig `ALLOW_IPS` eller
  migreringer som ikke er kjørt) gir 503 med forklaringen i Workers-loggen, ikke i svaret.
- Sikkerhetskopi: «Last ned sikkerhetskopi» i appen gir en `.sql`-fil (data, uten økter og
  skjermlenker). Hele databasen kan også eksporteres med `npx wrangler d1 export DB --remote --output=backup.sql`.

## Bruk

1. **Admin → Import:** last opp Excel/CSV og velg kolonnene for gammel EPJ-ID og avdeling.
   Bare disse to kolonnene sendes til serveren. Navn, fødselsnummer og andre kolonner forlater
   aldri nettleseren. Importen kan gjøres i flere omganger, og ID-er som allerede finnes hoppes
   over. Når den er ferdig, får du en oppsummering med antall importert, hoppet over og per avdeling.
2. **Admin → Medarbeidere:** opprett en konto per person, eller lag en engangslenke/QR-kode
   for innlogging uten passord. Med **Importer mange** laster du ned Excel-malen (eller CSV-malen), fyller ut
   navn, og eventuelt brukernavn og rolle, og laster den opp igjen. Du kan også lime inn lista rett fra Excel. Lista vises
   før kontoene opprettes. Alle får et startpassord, og du kan skrive ut én lapp per person eller laste
   ned lista. Passordene vises bare der og da. Startpassordet må byttes ved første innlogging. **Nye startpassord**
   lager nye passord for alle som ikke har logget inn ennå. Kontoer som aldri har reservert eller behandlet en bruker,
   kan slettes (enkeltvis med søppelbøtta, eller alle på én gang med **Slett ubrukte**). Kontoer med registrert arbeid kan
   bare deaktiveres, så loggen alltid viser hvem som gjorde hva.
3. **Admin → Oppsett:** gi migreringen et navn og tilpass sjekklisten.
4. Medarbeiderne åpner `…/#migrer` (mobil) og trykker «Hent neste bruker». Oversikten ligger på `…/#dashboard`.
5. **Admin → Eksport og sikkerhetskopi:** last ned status som CSV (semikolon, UTF-8, åpnes rett i Excel) eller en komplett sikkerhetskopi.

Så lenge databasen er tom, vises en **Info**-fane i stedet for Migrer, med en veiledning i fire
steg. Fanene bytter seg automatisk når brukerlisten er lastet opp.

**Slik fungerer det**

- **Reservasjon:** «Hent neste bruker» reserverer atomisk på serveren i 60 minutter, så to
  personer aldri får samme bruker. Én aktiv reservasjon per person. Den forlenges når du krysser av.
- **Utløpt reservasjon:** står man stille i 60 minutter, blir brukeren ledig for andre. Fem minutter før vises en
  advarsel med «Forleng 60 min». Når den har gått ut, vises et banner. **Fortsett** tar brukeren tilbake hvis ingen andre
  har tatt den, og **Hent neste** gir en annen bruker. Avkrysningene er lagret.
- **Live:** endringer pushes til alle åpne nettlesere med Server-Sent Events.
- **Historikk:** alle handlinger (reservert, overtatt, ferdig, avvik, gjenåpnet, sjekkliste og notat endret …) logges og kan ses per bruker.
- **Logg (koordinator):** under **Admin → Logg** ser koordinatoren hvem som har gjort hva med en gammel EPJ-ID, med tidspunkt. Søk på EPJ-ID (begynner med), filtrer på medarbeider, og velg «Vis også administrative hendelser» for import, kontoendringer, eksport og lignende. Nyeste står først, 25 per side med «Forrige»/«Neste» og totalt antall.
  - Loggen viser at et notat er endret, men **ikke innholdet** (bortsett fra avviksnotatet, som er en del av avviket). Mange raske endringer i samme notat fra samme person slås sammen til én linje.
  - EPJ-ID-en lagres i selve loggen, så historikken beholdes selv om brukerlista slettes («Slett alle»). Loggen slettes aldri av appen og tas med i sikkerhetskopien. Hendelser fra før denne funksjonen får EPJ-ID fylt ut automatisk ved oppstart.
  - **Min historikk:** hver bruker ser sine egne handlinger under Konto, med samme søk på EPJ-ID og sidevisning. Andres handlinger vises ikke.
  - Å lese loggen logges ikke. Nedlasting av CSV og sikkerhetskopi logges.
- **Oversikt:** «Totalt» og «Dag» med timesgraf, avdelinger, medarbeidere og avvik. Fyrverkeri bare ved milepæler
  (en avdeling ferdig, hver 10. prosent og alt ferdig), ikke for hver enkelt bruker.
- **Pågår nå:** oversikten viser hvem som jobber med hvilken bruker og hvor lenge. Reservasjoner over 2 timer merkes.
  Koordinatoren kan **legge brukeren tilbake i køen**. Medarbeideren får beskjed, og hendelsen logges.
- **Tidsbruk:** tiden fra en bruker reserveres til den markeres ferdig eller avvik lagres (øktene legges sammen hvis
  brukeren behandles flere ganger). Snitt vises totalt og per avdeling i oversikten og i rapporten, og som
  `behandlingstid_min` i CSV-eksporten.
- **Ikke aktuelt:** et sjekkpunkt som ikke gjelder brukeren (f.eks. ingen legemidler), markeres med ⊘-knappen ved
  punktet. Det vises gråtonet og overstreket med merket «Ikke aktuelt · navn», og teller som kvittert for **Ferdig**.
  Angres med samme knapp, et trykk på punktet eller «Angre» i meldingen. To-person-regelen gjelder ikke når ett av de to
  punktene er ikke aktuelt. Lagres som `"na"` i `sjekk` (ingen databaseendring) og logges som «markert ikke aktuelt».
- **Notat og avvik:** markeres en bruker med notat som «Ferdig», spør appen om notatet gjelder et avvik. «Ferdig, ikke
  avvik» logges.
- **Avvik (koordinator):** **Admin → Avvik** samler alle brukere som er meldt med avvik, med fanene *Åpne*, *Kvittert ut*
  og *Alle*. Åpne avvik står eldst først. «Se på og kvitter» åpner avviket med avviksnotat, hvem som meldte det, sjekklisten og
  historikken. **Kvitter ut** lagrer navnet ditt og tidspunktet, og du kan skrive kort hva som ble gjort (valgfritt, maks 1000 tegn,
  kryptert med `DATA_KEY`). Brukeren står fortsatt som avvik i statistikken og rapporten, men regnes ikke lenger som åpent.
  Kvitteringen kan angres, og alt logges. Antall åpne avvik vises som et tall ved **Admin** i menyen og på fanen, og
  «Avvik til oppfølging» på oversikten viser bare de åpne. Legges brukeren tilbake i køen og meldes med avvik på nytt, må
  avviket kvitteres på nytt. Infoskjermene får bare vite om et avvik er kvittert, ikke hvem eller kommentaren.
- **Instruksjoner per sjekkpunkt:** under **Admin → Oppsett** kan hvert punkt få en instruksjonstekst og opptil fire bilder
  (PNG, JPEG eller WebP; skaleres ned i nettleseren og lagres i databasen, maks 600 kB per bilde). Når man migrerer, vises
  et **i**-ikon ved punktet som åpner instruksjonen i en dialogboks. Bilder som ingen punkter bruker, slettes når oppsettet lagres.
- **Bildeviser:** trykk på et bilde i en instruksjon eller i hjelpen, så åpnes det i fullskjerm inne i appen (ikke ny fane).
  Zoom med to fingre, dobbelttrykk, musehjul eller +/−; dra for å flytte. Sveip eller piltaster for neste bilde, sveip ned,
  Esc eller Tilbake-knappen for å lukke. På små skjermer gir det mest å beskjære skjermbildet til den delen som gjelder.
- **Kunngjøringer (koordinator):** **Admin → Kunngjøringer** legger inn korte meldinger som vises som banner øverst på
  migreringssiden for alle innloggede, med en gang (live). Type *Info* (blå) eller *Viktig* (gul), av/på uten å slette,
  og valgfritt tidspunkt da den skjules av seg selv. Hver medarbeider kan lukke en kunngjøring i sin nettleser; endres
  den, vises den igjen. Ren tekst (ingen HTML), maks 500 tegn. Vises ikke på infoskjermene. Endringer logges.
- **Hjelp («?»):** ?-knappen ved søket på Migrer-siden viser alltid hjelpen for migrering, uansett rolle. Knappen øverst
  til høyre (PC) og under Konto viser hjelpen for rollen man er logget inn med: medarbeider, kun lesing eller koordinator.
  Standardtekst i stikkordsform følger med. Koordinator endrer teksten og legger til opptil fire bilder per rolle under
  **Admin → Hjelp**, med forhåndsvisning og «Tilbakestill» til standard. Enkel formatering: `## Overskrift` og `- punkt`.
  Ren tekst (ingen HTML), maks 4000 tegn. Endringer logges.
  Ingen databasemigrering: tekstene lagres i `settings`.
- **Manuell migreringsliste (koordinator):** **Admin → Eksport** laster ned hele lista som Excel (oversikt, alle brukere
  og ett ark per avdeling) eller CSV: status, hvem, hvert sjekkpunkt (✓ med navn, «Ikke aktuelt» med navn, eller ☐), hva som mangler, notat/avvik
  og tomme kolonner for manuelt utført av og dato. Det som gjenstår står først. Brukes som reserve hvis systemet faller ut.
- **Rapport (koordinator):** **Admin → Rapport** viser status per avdeling og totalt: migrert, avvik, delvis, gjenstår,
  hvor mange ansatte som har deltatt, arbeidsdager og tidsbruk (snitt, median og samlet), med grafer for fremdrift, behandlet per dag og tid per
  avdeling, og antall «Ikke aktuelt» per sjekkpunkt (vises når noe er markert). Rapporten viser bevisst ikke tall per medarbeider, bare hvor mange som har deltatt.
  Den kan skrives ut eller lagres som PDF, og lastes ned som CSV.
- **Om appen:** **Admin → Om appen** viser hvordan andre kan sette opp appen selv (knappen «Sett opp i Azure», Docker og
  lenke til veiledningen), hva de bør gjøre når den er oppe (teste selv, liten pilot, ta vare på `DATA_KEY`, IKT, én konto
  per person, rydde etterpå), hva appen gjør, hva som lagres, hvordan den er laget, og utvikler, lisens og kildekode.

## Roller

| Rolle | Kan |
|---|---|
| **Koordinator** (`admin`) | Alt: importere, endre oppsett, administrere kontoer og skjermer, eksportere, sikkerhetskopiere, slette |
| **Medarbeider** | Hente, reservere, krysse av, ferdigstille (bare brukere de selv har reservert), registrere avvik, gjenåpne (ikke brukere andre jobber med) |
| **Kun lesing** (`leser`) | Se migrering og oversikt |

Det må alltid finnes minst én aktiv koordinator. Serveren avviser endringer som ville fjernet den siste.

**Bytt rolle (koordinator):** under **Konto → Bytt rolle** kan koordinator se og bruke appen som *Medarbeider* eller
*Kun lesing*, med den rollens hjelpetekst og tilganger. Serveren håndhever den valgte rollen (Admin og admin-API er stengt).
Gjelder bare økten på den enheten, også etter omlasting, til man bytter tilbake eller logger ut. En stripe øverst viser
«Du ser appen som …» med knappen **Tilbake til koordinator**. Kontoens rolle endres ikke, og byttene logges.
Bare en konto som faktisk er koordinator kan bytte tilbake.

### Glemt passord og første koordinator

En koordinator kan sette nytt passord under Admin → Medarbeidere. På Cloudflare finnes ingen
kommandolinje mot serveren; opprett første koordinator via siden, og bruk en annen koordinators
konto for å tilbakestille passord. Med Docker/Node kan det gjøres fra serveren:

```bash
npm run create-admin -- brukernavn "Fullt navn" nyttPassord123
```

Kommandoen oppretter kontoen, eller gjør en eksisterende konto til aktiv koordinator med nytt
passord og logger den ut overalt.

## Innlogging med Microsoft (Entra ID)

Appen kan bruke kommunens Microsoft Entra ID til innlogging (OpenID Connect med PKCE). Da får dere kommunens
tofaktor og regler for betinget tilgang, og ingen trenger eget passord til appen. Det virker likt i Docker og på Cloudflare.

**Velg innloggingsmåte** med `INNLOGGING`:

| Verdi | Innlogging |
|---|---|
| `passord` (standard uten Entra-oppsett) | Brukernavn og passord, og QR-/engangslenker, som før |
| `begge` (standard når `ENTRA_*` er satt) | «Logg inn med Microsoft» og passord. Anbefalt: behold en koordinator med passord som reserve |
| `entra` | Bare Microsoft. Passord, førstegangsoppsett og innloggingslenker er slått av |

**Roller** kommer fra *app-roller* i Entra ID (claimet `roles`), og oppdateres ved hver innlogging:

| App-rolle (verdi) i Entra | Rolle i appen |
|---|---|
| `Koordinator` | Koordinator |
| `Medarbeider` | Medarbeider |
| `Leser` | Kun lesing |

Har en person flere roller, gjelder den med mest tilgang. Uten rolle slipper personen ikke inn.

**Kontoer:** Første gang noen logger inn med Microsoft, kobles de til en eksisterende konto når brukernavnet er lik
hele e-postadressen/UPN-en deres (`kari.nordmann@kommune.no`). En konto som bare heter `kari.nordmann` kobles ikke (da
kunne hvem som helst med samme navn før @ overta den). Da følger historikken med, og det gamle passordet slutter å virke. Ellers opprettes en ny konto med UPN-en som brukernavn. For Microsoft-kontoer styres navn,
rolle og passord i Entra ID. Koordinatoren kan fortsatt deaktivere dem i appen, og da slipper de ikke inn selv om
Microsoft godtar dem. En Microsoft-innlogging varer `ENTRA_OKT_TIMER` timer (standard 12) uten forlengelse, så en som
mister tilgangen i Entra ID, er ute innen den tiden.

### Oppsett i Entra ID (kommunens IT)

1. **Microsoft Entra-administrasjonssenteret → App registrations → New registration**
   - Navn: `EPJ-migrering`
   - Supported account types: *Accounts in this organizational directory only* (single tenant)
   - Redirect URI: plattform **Web**, adresse `https://<appens adresse>/api/auth/entra/callback`.
     Legg inn én adresse per miljø (f.eks. Docker-serveren og Cloudflare-adressen).
2. Noter **Application (client) ID** og **Directory (tenant) ID** fra *Overview*.
3. **Certificates & secrets → New client secret.** Kopier *Value* med en gang. Den utløper (maks 24 måneder),
   så sett en påminnelse om å fornye den.
4. **App roles → Create app role**, tre ganger, med *Allowed member types: Users/Groups* og verdiene
   `Koordinator`, `Medarbeider` og `Leser` (visningsnavnet kan være hva som helst).
5. **Enterprise applications → EPJ-migrering → Properties:** sett *Assignment required* til **Yes**.
   Da slipper bare de som er tildelt appen inn hos Microsoft.
6. **Enterprise applications → EPJ-migrering → Users and groups → Add user/group:** tildel grupper (eller personer)
   en av rollene, f.eks. gruppa «EPJ-migrering medarbeidere» → Medarbeider. Tildeling til grupper krever Entra ID P1
   (inkludert i M365 E3/E5).

Appen trenger ingen API-tillatelser utover standard `openid`, `profile` og `email`. Serveren må nå
`login.microsoftonline.com` (utgående HTTPS) for å hente nøkler og fullføre innloggingen.

### Slå det på

**Docker:** legg til i `docker run` (se [Docker](#docker)):

```bash
  -e INNLOGGING=begge \
  -e ENTRA_TENANT_ID=<Directory (tenant) ID> \
  -e ENTRA_CLIENT_ID=<Application (client) ID> \
  -e ENTRA_CLIENT_SECRET_FILE=/run/secrets/entra \
  -v /srv/epj/entra-secret.txt:/run/secrets/entra:ro \
  -e PUBLIC_URL=https://migrering.kommune.no \
```

`PUBLIC_URL` må være nøyaktig adressen brukerne går til, og den samme som redirect-URI-en i Entra (uten `/api/...`).
`COOKIE_SECURE=1` må være satt (HTTPS).

**Cloudflare:** sett `INNLOGGING`, `ENTRA_TENANT_ID` og `ENTRA_CLIENT_ID` under `vars` i `wrangler.jsonc` (eller i
dashbordet), og hemmeligheten med `npx wrangler secret put ENTRA_CLIENT_SECRET`. `PUBLIC_URL` trengs ikke der.

Er oppsettet ufullstendig eller ugyldig (f.eks. domenenavn i stedet for tenant-ID), starter ikke appen, og feilen står i loggen.

**Hvis Microsoft-innloggingen ikke virker:** sett `INNLOGGING=begge` og logg inn med reservekoordinatoren. Med Docker
kan en koordinator med passord alltid lages med `npm run create-admin` (se over).

## Infoskjermer uten innlogging

Under **Admin → Infoskjerm** oppretter koordinatoren én skjerm per fysiske skjerm (f.eks.
«Resepsjon»). Hver skjerm får sin **egen lenke** (`…/#skjerm=<token>`) med QR-kode og viser
oversikten live uten innlogging.

- Skjermen får bare antall, status og fremdrift per avdeling, og medarbeidere som initialer
  («KN»). **Ingen EPJ-ID-er, notater, passord eller avviksdetaljer.**
- Alle som har lenken kan se oversikten. Behandle den som et passord.
- Tabellen viser online-status, IP-adresse, enhet og sist sett. Handlinger: vis lenke/QR, last
  inn på nytt, nytt navn, **IP-begrensning**, ny lenke og slett. «Ny lenke» og «Slett» gjelder
  bare den ene skjermen.
- **IP-begrensning per skjerm:** lås lenken til bestemte adresser eller nettverk, f.eks.
  `192.168.2.0/24, 10.0.0.5` (IPv4 og IPv6, maks 20). Andre adresser får samme svar som ved feil
  lenke og teller som mislykket forsøk. Tom liste betyr at alle med lenken slipper inn.
- Lenkene lagres i klartekst i databasen, slik at koordinator kan vise QR-koden igjen, men tas
  **ikke** med i sikkerhetskopien.
- **Kopier lenke:** knappen i lenke/QR-dialogen kopierer lenken. Nettleseren tillater det
  innebygde utklippstavle-API-et bare over HTTPS eller `localhost`. Over vanlig `http://` brukes
  en reserveløsning, og hvis nettleseren også blokkerer den, er lenken markert i feltet slik at du
  kan kopiere med Ctrl/⌘+C. Kjør helst appen bak HTTPS.

## Konfigurasjon

Miljøvariabler (Docker/Node; på Cloudflare settes `COOKIE_SECURE`, `ALLOW_IPS`, `LOGIN_IP_MAX`, `TZ` under `vars` i `wrangler.jsonc` og `DATA_KEY` som secret):

| Variabel | Standard | Beskrivelse |
|---|---|---|
| `PORT` | `3000` | Port serveren lytter på |
| `HOST` | `0.0.0.0` | Adresse serveren binder til |
| `DB_FILE` | `./data/epj-migrering.sqlite` (Docker: `/data/epj-migrering.sqlite`) | Sti til SQLite-fila (kun Docker/Node). Brukes ikke når `DATABASE_URL` er satt |
| `DATABASE_URL` | – (SQLite) | Bruk PostgreSQL i stedet for SQLite, f.eks. `postgres://bruker:passord@vert:5432/epj?sslmode=verify-full`. Se [PostgreSQL og Azure](#postgresql-og-azure) |
| `DATABASE_URL_FILE` | – | Som `DATABASE_URL`, men leser adressen fra en fil |
| `PG_POOL_MAX` | `10` | Maks samtidige tilkoblinger til PostgreSQL (1–500) |
| `COOKIE_SECURE` | – | `1` når appen nås over HTTPS. Setter `Secure` på cookien og slår på HSTS |
| `TRUST_PROXY` | – | Antall proxyer foran appen (f.eks. `1`). Se advarsel under |
| `ALLOW_IPS` | – | Kommaseparert liste med IP-er/nettverk (f.eks. `192.168.0.0/16,10.0.0.5`). Alle andre får 404 på hele appen |
| `DATA_KEY` | – | Nøkkel (32 byte, base64 eller 64 hex-tegn) som krypterer notater og historikk i databasen. Lag en med `openssl rand -base64 32`. Se [Kryptering av notater](#kryptering-av-notater) |
| `DATA_KEY_FILE` | – | Som `DATA_KEY`, men leser nøkkelen fra en fil (f.eks. Docker secret) |
| `LOGIN_IP_MAX` | `100` | Maks innloggingsforsøk som feiler fra én IP per 15 min, uansett brukernavn (10–100000). Øk den, f.eks. til `1000`, når alle medarbeiderne når appen gjennom samme IP (NAT eller proxy). Se [Mange brukere samtidig](#mange-brukere-samtidig) |
| `INNLOGGING` | `passord` (`begge` når Entra er satt opp) | `passord`, `entra` eller `begge`. Se [Innlogging med Microsoft](#innlogging-med-microsoft-entra-id) |
| `ENTRA_TENANT_ID` | – | Directory (tenant) ID til kommunens Entra ID (GUID) |
| `ENTRA_CLIENT_ID` | – | Application (client) ID til app-registreringen (GUID) |
| `ENTRA_CLIENT_SECRET` | – | Klienthemmeligheten. På Cloudflare som secret |
| `ENTRA_CLIENT_SECRET_FILE` | – | Som over, men fra en fil (kun Docker/Node) |
| `ENTRA_OKT_TIMER` | `12` | Hvor mange timer en Microsoft-innlogging varer (1–336) |
| `PUBLIC_URL` | adressen i forespørselen | Appens adresse, f.eks. `https://migrering.kommune.no`. Brukes i redirect-URI-en. Anbefalt i Docker |
| `TZ` | systemets (Docker: `Europe/Oslo`) | Tidssone for tidspunkt i CSV-eksporten |
| `BACKUP_DIR` | – (av) | Slår på automatisk sikkerhetskopi til denne mappa (Docker: `/backup`). Kun Docker/Node med SQLite. Se [Automatisk backup (Docker)](#automatisk-backup-docker) |
| `BACKUP_INTERVAL_MIN` | `60` | Minutter mellom hver kopi (5–10080) |
| `BACKUP_KEEP` | `48` | Antall nyeste kopier som beholdes (1–10000) |
| `BACKUP_KEEP_DAILY` | `30` | I tillegg beholdes den nyeste kopien fra hver av så mange dager bakover (0–3650) |

`ALLOW_IPS` settes på serveren og ikke i appen, så en feil rettes ved å endre variabelen og
restarte. Ugyldig verdi stopper oppstart. Helsesjekken `/healthz` virker uansett, men bare fra
serveren selv, og den svarer bare «ok».

> **`TRUST_PROXY` og `ALLOW_IPS`:** appen stoler på `X-Forwarded-For` når `TRUST_PROXY` er satt.
> Sett den bare når en proxy overskriver headeren, og la den være av når appen står åpent på nettet.
> Er den satt feil, kan angripere omgå både IP-begrensningene og innloggingsbegrensningen.
> Er den ikke satt bak en proxy, ser appen proxyens adresse, og IP-visning og begrensninger blir feil.

## Mange brukere samtidig

- **Ingen får samme bruker:** «Hent neste» reserverer med én atomisk setning i databasen. Én aktiv reservasjon per person.
- **Ingen overskriver hverandre:** hver lagring sjekker radens versjon (`updated_at`) og prøver på nytt ved samtidige
  endringer («compare-and-set»). Det virker likt i SQLite, PostgreSQL og D1, og de samme testene kjøres mot SQLite og PostgreSQL.
- **Innlogging:** hver innlogging koster en scrypt-beregning (ca. 50 ms CPU). Forsøk som pågår, teller mot grensen per IP
  til de er ferdige. Sitter alle bak samme IP og mange logger inn i samme sekund, kan noen få «For mange forsøk», men de
  kommer inn ved neste forsøk. Sett `LOGIN_IP_MAX=1000` hvis alle deler én IP.
- **Docker kjører i én prosess.** Ikke start flere kopier mot samme SQLite-fil. Med PostgreSQL: kjør også bare én instans
  (live-oppdateringene går i prosessen).

**Lasttest** (`npm run lasttest`, valg `--medarbeidere`, `--brukere` og `--ip-max`): starter `server/index.js` mot en
ny SQLite-fil, logger inn alle samtidig fra samme IP, åpner live-forbindelser for alle og lar dem migrere uten pause til
køen er tom (alle punkter, to-person-regelen og Ferdig). Den sjekker at ingen bruker ble ferdigstilt to ganger, at ingen
avkrysning gikk tapt og at ingen hadde mer enn én reservasjon. Resultat 2026-12-14 (4 kjerner, 200 medarbeidere, 2000 brukere):

| | |
|---|---|
| Innlogging, alle 200 samtidig | `LOGIN_IP_MAX=100`: 128 inn med en gang, resten ved neste forsøk. `LOGIN_IP_MAX=1000`: alle inn på 1,8 s |
| Gjennomstrømning | ca. 460 API-kall/s, 2000 brukere ferdig på 49 s |
| Svartid (median / p95) | ca. 0,4 s / 0,6 s, med 200 som klikker uten pause |
| Kontroller | ingen dobbeltbehandling, ingen tapte avkrysninger, maks én reservasjon per person |

Testen er mye hardere enn virkeligheten: en medarbeider lagrer kanskje hvert 10.–30. sekund, mens testen gjør det
hele tiden. 200 ekte medarbeidere gir rundt 10–20 kall/s. Mest CPU går med til live-oppdateringene, fordi hver endring
sendes til alle åpne nettlesere.

## Sikkerhet

Appen behandler EPJ-ID-er og fritekstnotater om brukere. **Skriv aldri personidentifiserende
opplysninger (navn, fødselsnummer, diagnoser) i notatfeltet**, og bruk appen bare i nett og på
enheter som er godkjent for dette.

### Innlogging og sesjoner
- Passord hashes med **scrypt** (salt per passord), minst 8 tegn. Passord og tokens sammenlignes i konstant tid, og ukjente brukernavn gir samme svar og omtrent samme svartid som feil passord.
- Sesjoner er tilfeldige 256-bit tokens i en `HttpOnly`, `SameSite=Lax` cookie (med `COOKIE_SECURE=1` også `Secure`, og cookien heter da `__Host-epjmig_sid`, som nettleseren bare godtar fra nøyaktig dette nettstedet; ved bytte til HTTPS må alle logge inn på nytt). Bare **SHA-256 av tokenet** lagres i databasen. De varer 14 dager med glidende utløp, og et nytt token utstedes ved hver innlogging.
- Deaktivering eller nytt passord logger kontoen ut på alle enheter umiddelbart og avslutter åpne live-forbindelser. Når du bytter eget passord, logges de andre enhetene ut.
- **Engangslenke/QR for innlogging:** 256-bit token, virker én gang, utløper etter 24 timer, erstattes av en ny lenke og slettes ved deaktivering eller nytt passord. Tokenet ligger i URL-fragmentet (`#inn=…`) som aldri sendes til serveren, fjernes fra adressefeltet med en gang, og bare SHA-256 av det lagres. QR-koden lages i nettleseren.
- **Microsoft Entra ID** (valgfritt): OpenID Connect med PKCE, `state` og `nonce` i en kortlivd `HttpOnly`-cookie (10 min). ID-tokenet hentes direkte fra Microsoft med klienthemmeligheten og kontrolleres (signatur mot Microsofts nøkler, utsteder, mottaker, utløp, nonce og tenant). Kontoer kobles på `oid`, ikke på navn eller e-post etter første kobling. Microsoft-innlogginger forlenges ikke (`ENTRA_OKT_TIMER`). Feilede forsøk telles i den samme begrensningen som passord.
- Begrensning av forsøk (lagret i databasen) for innlogging, innloggingslenker, bytte av passord og skjermlenker: maks 10 feil per IP og brukernavn (for innloggingslenker og skjermlenker: per IP og lenke, for Microsoft: per innloggingsforsøk), og maks 100 feil per IP uansett brukernavn (`LOGIN_IP_MAX`; IPv6 telles per /64), per 15 minutter. Vellykkede forsøk og forsøk som avvises av grensen, teller ikke. En Microsoft-innlogging der personen mangler rolle eller er deaktivert, teller heller ikke (Microsoft har bekreftet hvem det er). Slik stenger ikke en TV med gammel skjermlenke, en brukt lenke som åpnes igjen eller folk uten rolle i Entra ID alle andre bak samme IP ute. Brukernavnet normaliseres (mellomrom og store/små bokstaver) før det telles. Tabellen har en øvre grense på 20 000 rader. Når den er full, lages det ingen nye rader per brukernavn, men grensen per IP gjelder fortsatt, så ingen kan stenge andre ute ved å fylle tabellen.

### Kryptering av notater
Sett `DATA_KEY` (eller `DATA_KEY_FILE`) så krypteres **notater, historikkdetaljer og skjermlenkene** i databasen med
AES-256-GCM. Nøkkelen ligger bare på serveren, aldri i databasen, så en stjålet databasefil,
sikkerhetskopi eller disk/volum ikke gir tilgang til notatene uten nøkkelen.

```bash
openssl rand -base64 32          # lag nøkkelen, og lagre den et trygt sted, atskilt fra sikkerhetskopiene
docker run … -e DATA_KEY="…" …   # eller -v /sti/nokkel:/run/secrets/datakey:ro -e DATA_KEY_FILE=/run/secrets/datakey
```

- Sjekk at krypteringen er på: ved oppstart skal det **ikke** komme feilmelding, og i databasen
  starter notatene med `enc:v1:` (`sqlite3 data/epj-migrering.sqlite "select notat from brukere where notat <> '' limit 1"`; i Docker ligger databasen i volumet som `/data/epj-migrering.sqlite`).
- Bytte av nøkkel (rotasjon) støttes ikke i appen ennå. Behold nøkkelen så lenge databasen brukes.
- Slås kryptering på i en database som allerede har notater eller skjermer, krypteres de eksisterende ved oppstart, og gammel klartekst fjernes fra ubrukte sider og loggfila.
- Appen **nekter å starte** hvis databasen er kryptert og nøkkelen mangler eller er feil, så notater ikke blir uleselige eller overskrevet ved en inkurie.
- **Mister du nøkkelen, er notatene borte for godt.** Oppbevar den i en passordbehandler eller hemmelighetslager, og bruk samme nøkkel ved gjenoppretting av en sikkerhetskopi.
- Ikke kryptert: EPJ-ID-er, avdelinger, status og tidspunkter (trengs for oppslag, sortering og oversikt), og passord-hasher (er allerede hashet). EPJ-ID-er alene er ikke knyttet til navn i appen.
- Dekker ikke en angriper som allerede har kontroll over den kjørende serveren, siden nøkkelen da ligger i minnet. Diskkryptering anbefales fortsatt.

### Tilgangsstyring
- Alle API-kall krever innlogging, bortsett fra `/api/me`, innlogging, førstegangsoppsett (bare når det ikke finnes brukere), skjermlenker og `/healthz`.
- Roller håndheves på serveren for hvert kall. Klienten er bare presentasjon.
- Alle endrende kall må være `application/json` og komme fra samme opprinnelse (CSRF-vern, i tillegg til `SameSite`). Proxyen må sende `Host`-headeren uendret videre.
- Skjermlenker har en egen, anonymisert datavisning, sammenlignes i konstant tid, kan låses til IP, og kan slås av eller byttes enkeltvis.
- **Global IP-begrensning** med `ALLOW_IPS` (se Konfigurasjon).
- Viktige handlinger (import, kontoendringer, nye lenker, CSV-eksport, sikkerhetskopi …) og alt som skjer med en EPJ-ID logges med hvem som gjorde dem. Koordinator leser loggen under Admin → Logg (`GET /api/logg`, kun admin).

### Nettleser og data
- Alle svar får `Content-Security-Policy` (kun egne skript, ingen inline-skript eller `eval`, ingen innramming), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` og, med `COOKIE_SECURE=1`, HSTS.
- API-svar sendes med `Cache-Control: no-store`.
- Klienten escaper alle verdier fra brukere og database før de vises. Alle SQL-kall bruker parametere.
- CSV-eksporten nøytraliserer celler som starter med `=`, `+`, `-` eller `@` (formelinjeksjon).
- Forespørsler er begrenset til 1 MB. Importer sendes i små bolker.
- IP-adresse og enhet for åpne forbindelser holdes bare i minnet, vises bare for koordinator, og lagres ikke eller tas med i sikkerhetskopi.

### Avhengigheter
Direkte avhengigheter: `hono` (og `@hono/node-server` for Docker/Node), `qrcode-generator`, `jsqr` og `xlsx` (SheetJS 0.20.3). SheetJS publiseres ikke til npm, så en kopi ligger i `vendor/xlsx-0.20.3.tgz`
(lastet ned fra SheetJS sitt CDN; `package-lock.json` har sha512-summen). Bygget trenger derfor ikke CDN-et, og fila serveres lokalt fra appen.
`npm audit --omit=dev` gir 0 kjente sårbarheter. Kjør den regelmessig, og bygg imaget på nytt
for å få sikkerhetsoppdateringer i Node og basisimaget.

### Automatisk sikkerhetsskanning
Tre uavhengige verktøy sjekker koden og appen. Alle er gratis for åpne repoer som dette.

- **CodeQL** (`.github/workflows/codeql.yml`) leter etter sikkerhetsfeil i koden på hver PR, ved push til `main` og hver mandag. Funn vises under *Security → Code scanning* og kommenteres på PR-en.
- **SonarQube Cloud** vurderer feil, sikkerhet og vedlikeholdbarhet ved hver push og PR, med karakter A–E. Innstillinger og vurderte falske alarmer står i `.sonarcloud.properties`. Rapport: <https://sonarcloud.io/project/overview?id=frode81_epjmigrering>.
- **OWASP ZAP** (`.github/workflows/zap.yml`) starter appen med en tom testdatabase og angriper den slik en inntrenger ville gjort: grunnskann av nettsiden og aktivt angrep på API-et som innlogget koordinator (`scripts/zap-openapi.js` lister rutene). Kjører hver mandag og på PR-er som endrer `server/` eller `public/`, og feiler ved funn med risiko Middels eller Høy. Rapportene ligger som vedlegg (`zap-rapporter`) på kjøringen. Under *Actions → OWASP ZAP → Run workflow* kan du også grunnskanne en kjørende installasjon.

Dependabot-varsler og secret scanning slås på under *Settings → Advanced Security*.

### Kjente begrensninger
- Ingen tofaktorinnlogging med passord. Bruk Microsoft-innlogging (`INNLOGGING=entra` eller `begge`) for å få kommunens tofaktor, og beskytt ellers appen med nettverkstilgang (`ALLOW_IPS`, VPN eller brannmur) hvis den skal nås utenfor interne nett.
- Innloggingsbegrensningen (10 feil per IP/brukernavn og 100 per IP per 15 min) ligger i databasen, så den gjelder også etter omstart og på tvers av Cloudflare-instanser. Deler mange en offentlig IP (NAT), deler de også grensen per IP. Øk da `LOGIN_IP_MAX`.
- Notater lagres i klartekst hvis `DATA_KEY` ikke er satt (se Kryptering av notater). EPJ-ID-er og status lagres alltid i klartekst. Bruk diskkryptering på serveren/volumet.
- En sikkerhetskopi inneholder passord-hasher og notater (krypterte hvis `DATA_KEY` er satt). Behandle den som sensitiv.
- Førstegangsoppsettet er åpent til første koordinator er opprettet.

## Driftssjekkliste

- [ ] Kjør bak **HTTPS** (Caddy, nginx, Traefik …) og sett `COOKIE_SECURE=1`.
- [ ] Sett `TRUST_PROXY=1` hvis (og bare hvis) en proxy som overskriver `X-Forwarded-For` står foran. Publiser appens port kun mot proxyen.
- [ ] Vurder `ALLOW_IPS` med kontorets nettverk, eller begrens i brannmur/proxy.
- [ ] Opprett koordinator med en gang, og bruk et langt, unikt passord.
- [ ] Sett `DATA_KEY` og lagre nøkkelen trygt, atskilt fra sikkerhetskopiene.
- [ ] Monter et persistent volum for databasen og krypter disken.
- [ ] Slå på automatisk backup (`BACKUP_DIR`), sørg for at mappa tas med i vanlig filbackup, og test at en kopi kan gjenopprettes.
- [ ] Opprett én konto per person. Deaktiver kontoer når noen slutter.
- [ ] Når migreringen er ferdig: eksporter CSV, ta en siste sikkerhetskopi, bruk **Admin → Eksport → Slett alle brukere**, og slett deretter databasen/volumet.

Eksempel på proxy med Caddy:

```
migrering.example.no {
  reverse_proxy 127.0.0.1:3000
}
```

Live-forbindelsene (SSE) må ikke bufres av proxyen. Caddy gjør dette riktig som standard.
For nginx: `proxy_buffering off;` og `proxy_read_timeout 1h;`.

## Før dere går live

Koden er testet og skannet (se [Automatisk sikkerhetsskanning](#automatisk-sikkerhetsskanning)). Det som gjenstår før
produksjon, er drift og organisering, og det må kommunen gjøre selv:

- [ ] **Test en gjenoppretting** fra sikkerhetskopi på serveren appen skal kjøre på (se [Backup og gjenoppretting](#backup-og-gjenoppretting)).
- [ ] **Sett `LOGIN_IP_MAX` høyt (rundt 1000)** når alle medarbeiderne kommer fra samme kommune-IP (se [Mange brukere samtidig](#mange-brukere-samtidig)).
- [ ] **Gjør en ROS-vurdering og avklar personvern** med kommunen (behandlingsgrunnlag, tilgang, lagringstid, eventuelt DPIA), siden appen brukes i pasientrelatert arbeid.
- [ ] **Ta en pentest utført av mennesker** hvis kommunen har en avtale for det. De automatiske skanningene erstatter ikke det.
- [ ] **Kjør en kort pilot med noen få medarbeidere før hele migreringen.** Bruk en liten avdeling eller et utvalg brukere,
  og sjekk at innlogging, sjekklisten, instruksjonene og avviksflyten fungerer i praksis. Juster sjekklisten og hjelpeteksten
  før alle slippes til.

## Backup og gjenoppretting

- **I appen:** Admin → Eksport og sikkerhetskopi → «Last ned sikkerhetskopi». Gir en SQLite-fil (med PostgreSQL og D1: en `.sql`-fil) uten innloggingsøkter, ubrukte innloggingslenker og skjermlenker.
- **Automatisk (Docker/Node):** se under.
- **Manuelt fra serveren** (mens appen kjører):

```bash
sqlite3 data/epj-migrering.sqlite ".backup backup-$(date +%F).sqlite"
```

- **Cloudflare D1:** «Last ned sikkerhetskopi» gir en `.sql`-fil. Gjenopprett i en tom database der migreringene er kjørt: `npx wrangler d1 execute DB --remote --file=backup.sql`, med samme `DATA_KEY`. D1 har også Time Travel (`npx wrangler d1 time-travel info DB`).
- **PostgreSQL (f.eks. Azure):** databasetjenesten tar backup (Azure: automatisk, gjenoppretting til et tidspunkt i 7–35 dager).
  Fila fra «Last ned sikkerhetskopi» gjenopprettes i en tom database der appen har startet én gang (da finnes tabellene):
  `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backup.sql`, og start appen med samme `DATA_KEY`. Hele fila kjøres i én transaksjon.
- **Gjenoppretting (Docker):** stopp appen, legg sikkerhetskopien på stedet for `DB_FILE` (i Docker: i volumet som `/data/epj-migrering.sqlite`), og start igjen med samme `DATA_KEY` hvis kryptering er brukt. Skjermlenker må lages på nytt, og brukerne må logge inn på nytt.

### Automatisk backup (Docker)

Slås på ved å sette `BACKUP_DIR` (se [Docker](#docker), steg 3). Av som standard.

- **Hvordan:** appen tar en kopi med SQLite-kommandoen `VACUUM INTO` ved oppstart og deretter hver time (`BACKUP_INTERVAL_MIN`).
  Kopien er komplett og konsistent, og appen stopper ikke. Den tar typisk under ett sekund.
- **Filer:** `epj-backup-ÅÅÅÅMMDD-TTMMSS.sqlite` med UTC-tid (norsk tid minus 1 eller 2 timer). Kopien skrives først til en
  `.tmp`-fil, så en halvferdig kopi aldri ser gyldig ut.
- **Innhold:** som «Last ned sikkerhetskopi»: alt unntatt innloggingsøkter, ubrukte innloggingslenker, skjermlenker og
  innloggingsbegrensninger. Notatene er kryptert med `DATA_KEY` hvis den er satt.
- **Rydding:** de 48 nyeste kopiene (`BACKUP_KEEP`) og den nyeste fra hver av de siste 30 dagene (`BACKUP_KEEP_DAILY`) beholdes.
  Andre filer i mappa røres ikke.
- **Feil:** kan ikke mappa skrives til ved oppstart, starter ikke appen (`docker logs epj-migrering` viser feilen).
  Feilen «unable to open database: /backup/….tmp» betyr at bruker 1000 i containeren ikke kan skrive til mappa:
  kjør `sudo chown 1000:1000 /srv/epj-backup`. På servere med SELinux (Red Hat, Rocky, Alma …) må volumet i tillegg ha `:z`:
  `-v /srv/epj-backup:/backup:z`. Sjekk med `ls -ldn /srv/epj-backup` og `getenforce`.
  Feiler en senere kopi (f.eks. full disk), logges det, og appen fortsetter.
- **Viktig:** ligger mappa på samme disk som Docker-volumet, beskytter kopiene mot feil i appen og sletting, men ikke mot at
  serveren går tapt. La kommunens vanlige filbackup ta med mappa, eller bruk en nettverksdisk. Oppbevar `nokkel.txt`
  (`DATA_KEY`) et annet sted, f.eks. i et passordhvelv.
- **Cloudflare:** brukes ikke. D1 har Time Travel (30 dager).

**Gjenopprette fra automatisk backup:**

```bash
ls -l /srv/epj-backup                     # finn kopien du vil tilbake til (UTC-tid i navnet)
docker stop epj-migrering
FIL=epj-backup-20261215-200000.sqlite      # bytt med kopien du valgte
docker run --rm -v epj-data:/data -v /srv/epj-backup:/backup:ro --entrypoint node ghcr.io/frode81/epjmigrering:1 -e "
  const fs = require('fs'), d = '/data/epj-migrering.sqlite';
  for (const x of ['', '-wal']) if (fs.existsSync(d + x)) fs.renameSync(d + x, d + '.erstattet' + x);
  fs.rmSync(d + '-shm', { force: true });
  fs.copyFileSync('/backup/' + process.argv[1], d);
  console.log('Gjenopprettet fra', process.argv[1]);" "$FIL"
docker start epj-migrering                # samme DATA_KEY som før
```

- Databasen som ble erstattet, ligger igjen i volumet som `epj-migrering.sqlite.erstattet` (og `-wal`), og overskrives ved neste gjenoppretting.
- Brukerne må logge inn på nytt, og skjermlenker må lages på nytt.

## Utvikling

```bash
npm run dev      # Docker/Node: restarter ved filendringer
npm test         # alle tester (node:test) mot en database i minnet, ca. 3 sekunder
TEST_DATABASE_URL=postgres://postgres@127.0.0.1/postgres npm test   # de samme testene mot PostgreSQL (eget skjema per test, slettes etterpå)
TEST_DB=d1 npm test                                               # de samme testene mot Cloudflare D1 (lokalt via wrangler, ingen konto trengs)
npm run lasttest # 200 medarbeidere migrerer 2000 brukere samtidig, ca. 1 minutt (se under)
npm run e2e      # nettlesertester av brukerflyten (Playwright/Chromium), ca. 1 minutt (se under)
npm run cf:dev   # Cloudflare: lokal Worker + D1 med wrangler
```

**Nettlesertester (e2e):** `e2e/*.e2e.js` klikker seg gjennom appen i en ekte nettleser, med fiktive data: innlogging og
bytte av startpassord, Hent neste, sjekkliste, Ikke aktuelt med Angre, Ferdig, Avvik, Delvis ferdig og køen «Delvise»,
Angre etter Ferdig, Legg tilbake, to-person-regelen, instruksjon, utløpt reservasjon, leser, to medarbeidere samtidig og
koordinatorens oppsett, import, kontoer, avvik med kvittering, kunngjøringer, Ferdige, rapport, sjekkliste, «Pågår nå»,
infoskjerm, eksport, logg og innloggingslenke. `e2e/samtidig.e2e.js` lar 30 medarbeidere (`E2E_SAMTIDIGE=50` for flere)
migrere samtidig i hver sin nettleser mens koordinatoren følger med, og sjekker at ingen bruker behandles to ganger, at
ingen registrering går tapt og at API-et svarer raskt (95 % under 2 s). Testene feiler også ved JavaScript-feil i nettleseren og 5xx-svar. Krever
Playwright (`npm i --no-save playwright && npx playwright install chromium`); uten den hoppes testene over.

- Standard: hver testfil starter `server/index.js` mot en ny SQLite-fil.
- Mot en server som allerede kjører, f.eks. Docker-containeren eller `wrangler dev`:
  `E2E_BASE_URL=http://localhost:3000 npm run e2e`. Databasen må være tom eller brukt av e2e før (hver kjøring lager egne
  avdelinger og kontoer med et unikt merke). Koordinatoren heter `e2e-koordinator`. **Kjør aldri mot produksjon.**
- Skjermbilder av testene som feiler, lagres i `e2e/resultater/`.

**Automatiske tester:** `npm install` aktiverer en pre-commit-hook (`.githooks/pre-commit`) som kjører `npm test` før hver commit og stopper commiten hvis noe feiler. Hopp over i nødsfall med `git commit --no-verify`. GitHub Actions (`.github/workflows/test.yml`) kjører `npm ci`, `npm test` og `npm audit` på hver push til `main` og hver PR, de samme testene mot PostgreSQL 16, og nettlesertestene i en egen jobb.

**Nye databasemigreringer** legges i begge mappene med samme nummer: `migrations/0013_….sql` (SQLite og D1) og
`migrations/postgres/0013_….sql` (PostgreSQL). En test stopper deg hvis den ene mangler, og en annen sjekker at tabellene og
kolonnene er like. Appen skriver SQL i SQLite-dialekt; `server/pg.js` gjør om `?` til `$1, $2 …` og `IS ?` til
`IS NOT DISTINCT FROM`. Bruk `INSERT … ON CONFLICT DO NOTHING` (ikke `INSERT OR IGNORE`) og `RETURNING id` (ikke `lastId`), som virker i alle tre.

```
server/
  app.js     Hono-app (Web-standard Request/Response): innlogging, API, skjermer. Felles for begge driftsformer
  index.js   oppstart for Docker/Node (@hono/node-server, SQLite eller PostgreSQL, statiske filer)
  open.js    velger database: PostgreSQL når DATABASE_URL er satt, ellers SQLite (DB_FILE)
  worker.js  oppstart for Cloudflare (D1, Durable Object `Hub`, assets)
  db.js      SQLite-adapter (node:sqlite)   pg.js  PostgreSQL-adapter (pg)   d1.js  D1-adapter. Samme asynkrone grensesnitt
  hub.js     live-forbindelser (SSE) og anonymisering for skjermer
  ip.js      ALLOW_IPS og klient-IP     static.js / vendor.js  statiske filer for Node
  errors.js, defaults.js
  auth.js    passord-hashing, tokens, innloggingsbegrensning (i databasen)
  entra.js   innlogging med Microsoft Entra ID (OIDC, innstillinger, roller)
  vault.js   kryptering av notater i databasen (DATA_KEY)
  cli.js     opprett/tilbakestill koordinator
  autobackup.js  automatisk sikkerhetskopi med rydding (BACKUP_DIR, kun Docker/Node)
public/
  index.html, styles.css, app.js   klienten (ingen byggesteg)
migrations/  database-skjema (brukes av både D1 og SQLite)
migrations/postgres/  database-skjema for PostgreSQL (samme nummer som i migrations/)
scripts/build-assets.js   samler statiske filer for Cloudflare
scripts/install-hooks.js  aktiverer .githooks/ ved npm install
scripts/lasttest.js       lasttest med mange samtidige medarbeidere
scripts/zap-openapi.js    API-oversikt som OWASP ZAP-skanningen angriper
e2e/                      nettlesertester (Playwright): medarbeider, koordinator, samtidig (mange nettlesere), lib.js
vendor/xlsx-0.20.3.tgz    SheetJS (Excel)
wrangler.jsonc            Cloudflare-oppsett
azure/main.bicep          «Deploy to Azure»: App Service + PostgreSQL (azuredeploy.json er bygget fra den)
.githooks/pre-commit      kjører npm test før hver commit
.github/workflows/        GitHub Actions: npm ci, npm test (SQLite, PostgreSQL og D1), npm audit, nettlesertester, Docker-image, Azure-mal, CodeQL og OWASP ZAP
test/
  helpers.js              starter appen mot en database i minnet (PostgreSQL med TEST_DATABASE_URL, D1 med TEST_DB=d1)
  d1-helper.js            ny, tom D1-database lokalt (wrangler getPlatformProxy) med migreringene kjørt
  okt.test.js             innloggingsøkter: utløp, glidende fornyelse og opprydding
  postgres.test.js        PostgreSQL: oversetting av SQL, like migreringer og kolonner, store/små bokstaver
  api.test.js             hovedflyten: oppsett, kontoer, import, reservasjon, sjekkliste, logg, eksport, skjermer, sikkerhetshoder
  security.test.js        tilgang, CSRF, XSS, SQL-injeksjon, sesjoner, lekkasjer
  entra.test.js           Microsoft-innlogging mot en falsk Entra ID: innstillinger, roller, kobling av kontoer, falske tokens
  hardening.test.js       reservasjonsregler, to-person-regelen, innloggingsbegrensning per brukernavn og IP
  ip.test.js              klient-IP bak proxy, også X-Forwarded-For med port (Azure App Service)
  delt-ip.test.js         mange bak samme IP (NAT): gamle skjermlenker og brukte innloggingslenker stenger ikke andre ute
  concurrency.test.js     samtidige reservasjoner, lagringer og importer, mellomrom i brukernavn
  migrations.test.js      databasemigreringene
  tidsbruk.test.js        tidsbruk, «Pågår nå», rapport, kontoimport og startpassord
  slett-kontoer.test.js   sletting av ubrukte kontoer
  instruksjoner.test.js   instruksjoner og bilder per sjekkpunkt
  kunngjoringer.test.js   kunngjøringer: tilgang, validering, utløp, live-oppdatering
  hjelp.test.js           hjelp per rolle: standardtekst, endring, forhåndsvisning, tilgang, bilder, tilbakestilling
  bytt-rolle.test.js      koordinator bytter rolle i én økt: tilgang håndheves, bare denne enheten, tilbake
  avvik.test.js           kvittering av avvik: tilgang, kryptering, angre, nullstilling ved ny status, infoskjerm
  migreringsliste.test.js manuell migreringsliste (JSON og CSV)
  utlopt.test.js          utløpt reservasjon
  autobackup.test.js      automatisk backup: innstillinger, kopi uten økter, rydding, feil ved oppstart
  ikke-aktuelt.test.js    «Ikke aktuelt» på sjekkpunkt: ferdigstilling, to-person-regelen, angre, rapport og lister
```

## Lisens

Copyright © 2026 Frode Røste. Lisensiert under [EUPL-1.2](LICENSE), EUs lisens for åpen kildekode i offentlig sektor. Lisensteksten finnes på alle EU-språk hos [EU-kommisjonen](https://interoperable-europe.ec.europa.eu/collection/eupl/eupl-text-eupl-12).

- Kommuner og andre kan fritt bruke, endre og dele koden.
- Den som deler en endret versjon, eller tilbyr den som tjeneste over nett, må dele kildekoden for endringene under samme lisens.
