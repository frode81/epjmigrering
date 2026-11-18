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
