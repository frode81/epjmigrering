export const DEFAULT_CHECKS = [
  'Bruker funnet / opprettet i ny EPJ',
  'Personalia og kontaktinfo kontrollert',
  'Vedtak og tjenester registrert',
  'Legemiddelliste kontrollert',
  'Pårørende / kontaktpersoner kontrollert',
  'Tiltaksplan lagt inn',
].map((tekst, i) => ({ id: 'k' + (i + 1), tekst }));
