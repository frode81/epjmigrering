// Samler statiske filer for Cloudflare: public/ + tredjepartsfilene fra node_modules (de samme som Node-serveren serverer under /vendor/).
import { cpSync, mkdirSync, rmSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VENDOR } from '../server/vendor.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'dist', 'public');
rmSync(out, { recursive: true, force: true });
cpSync(join(root, 'public'), out, { recursive: true });
mkdirSync(join(out, 'vendor'), { recursive: true });
for (const [name, file] of Object.entries(VENDOR)) copyFileSync(file, join(out, 'vendor', name));
console.log('Statiske filer klare i dist/public');
