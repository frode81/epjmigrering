// Id-ene er stabile og lagres sammen med avkrysningene på hver bruker. Ikke gjør om eller gjenbruk dem; nye punkter får ny id (k8 …).
// Rekkefølgen i listen er uavhengig av id-en. Legemiddelliste har to punkter som to ulike personer skal kvittere (samstemt, deretter kontrollert).
export const DEFAULT_CHECKS = [
  { id: 'k1', tekst: 'Bruker funnet / opprettet i ny EPJ' },
  { id: 'k2', tekst: 'Personalia og kontaktinfo kontrollert' },
  { id: 'k3', tekst: 'Vedtak og tjenester registrert' },
  { id: 'k4', tekst: 'Legemiddelliste samstemt' },
  { id: 'k7', tekst: 'Legemiddelliste kontrollert', annen: true }, // må kvitteres av en annen enn den som kvitterte punktet over
  { id: 'k5', tekst: 'Pårørende / kontaktpersoner kontrollert' },
  { id: 'k6', tekst: 'Tiltaksplan lagt inn' },
];

// Standard hjelpetekst per rolle (hjelp-knappen «?»). Koordinator kan endre den under Admin → Hjelp; «Tilbakestill» gir denne igjen.
// Enkel formatering: «## » gir overskrift, «- » gir punkt i en liste. Alt annet er vanlig tekst. Kort stikkordsform.
export const DEFAULT_HJELP = {
  medarbeider: `## Slik migrerer du
- Velg avdeling øverst
- Trykk «Hent neste bruker» – brukeren er reservert til deg i 60 min
- Finn brukeren i ny EPJ og gå gjennom sjekklista
- «i» ved et punkt = instruksjon med bilder
- Punktet gjelder ikke brukeren? Trykk «Ikke aktuelt»
- Alt kvittert: trykk «Ferdig»

## Når noe ikke stemmer
- «Avvik»: skriv kort hva som mangler
- Ikke ferdig? «Delvis ferdig» – du eller andre fortsetter senere
- Søk (forstørrelsesglass) for å slå opp en bestemt ID

## Husk
- Ingen pasientopplysninger i notater og avvik
- Reservasjonen går ut etter 60 min
- Spørsmål: kontakt koordinatoren`,
  leser: `## Kun lesing
- Du ser status og oversikt, men kan ikke migrere
- «Oversikt» viser fremdrift per avdeling
- Trenger du å migrere? Be koordinatoren gi deg rollen Medarbeider

## Husk
- Spørsmål: kontakt koordinatoren`,
  admin: `## Før start
- Admin → Import: last opp Excel med EPJ-ID og avdeling
- Admin → Medarbeidere: opprett kontoer eller importer fra Excel
- Admin → Oppsett: navn, sjekkliste og instruksjoner (i-ikonet)

## Under migreringen
- Oversikt: fremdrift per avdeling og hvem som jobber nå
- Admin → Avvik: følg opp og kvitter ut avvik
- Admin → Kunngjøringer: banner til alle medarbeidere
- Admin → Infoskjerm: lenke til storskjerm

## Etterpå og underveis
- Admin → Rapport: tall per avdeling
- Admin → Eksport: migreringsliste (Excel/CSV) og sikkerhetskopi
- Admin → Hjelp: endre denne teksten for hver rolle`,
};
