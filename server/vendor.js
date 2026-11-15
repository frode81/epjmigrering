// Tredjepartsfiler som ligger i node_modules, men serves under /vendor/. Brukes av Node-serveren og av bygget for Cloudflare (scripts/build-assets.js).
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const at = (spec) => fileURLToPath(import.meta.resolve(spec));
export const VENDOR = {
  'qrcode.js': join(dirname(at('qrcode-generator')), 'qrcode.js'),
  'jsQR.js': at('jsqr'),
  'xlsx.full.min.js': join(dirname(at('xlsx/xlsx.mjs')), 'dist', 'xlsx.full.min.js'),
};
