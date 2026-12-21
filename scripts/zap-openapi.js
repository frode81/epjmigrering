// Lager en enkel OpenAPI-beskrivelse av API-et ut fra rutene i server/app.js, slik at OWASP ZAP vet hvilke
// adresser og felt den skal angripe (se .github/workflows/zap.yml). Brukes bare av sikkerhetsskanningen.
//
//   node scripts/zap-openapi.js <base-url> <utfil>
//
// Ruter som logger ut, bytter rolle/passord, sletter alt eller holder forbindelsen åpen (SSE) hoppes over,
// ellers mister skanneren innloggingen eller dataene underveis.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [base = 'http://localhost:3000', out = 'openapi.json'] = process.argv.slice(2);
const src = readFileSync(fileURLToPath(new URL('../server/app.js', import.meta.url)), 'utf8');
const SKIP = /^\/api\/(me\/rolle|me\/password|logout|wipe|events|users\/slett|screen\/:token\/events|auth\/entra)/;
const EKSEMPEL = {
  username: 'test1', name: 'Test', password: 'Passord-1234!', notat: 'hei', tekst: 'hei', tittel: 'hei', navn: 'hei',
  role: 'medarbeider', rolle: 'medarbeider', active: 1, status: 'ok', v: 1, id: 1, avd: 1, epjId: '1', sjekk: { a: 1 },
};

const paths = {};
for (const [, metode, sti] of src.matchAll(/app\.(get|post|put|patch|delete)\('([^']+)'/g)) {
  if (!sti.startsWith('/api/') || SKIP.test(sti)) continue;
  const op = {
    parameters: [...sti.matchAll(/:(\w+)/g)].map(([, n]) => ({
      name: n, in: 'path', required: true, schema: { type: 'string', example: n === 'rolle' ? 'medarbeider' : '1' },
    })),
    responses: { 200: { description: 'OK' } },
  };
  if (metode !== 'get' && metode !== 'delete') op.requestBody = { content: { 'application/json': { schema: { type: 'object', example: EKSEMPEL } } } };
  (paths[sti.replace(/:(\w+)/g, '{$1}')] ??= {})[metode] = op;
}
writeFileSync(out, JSON.stringify({ openapi: '3.0.0', info: { title: 'EPJ-migrering', version: '1' }, servers: [{ url: base }], paths }, null, 1));
console.log(`${Object.keys(paths).length} API-stier skrevet til ${out}`);
