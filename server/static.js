// Statiske filer for Node/Docker (Cloudflare bruker i stedet assets-bindingen). Returnerer et Response, som app.js forventer.
import { open } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, extname, resolve, sep } from 'node:path';
import { VENDOR } from './vendor.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.json': 'application/json',
  '.png': 'image/png', '.ico': 'image/x-icon',
};

export function staticFiles(publicDir) {
  const root = resolve(publicDir);
  const cache = new Map(); // fil → { mtime, body, etag }
  async function load(file) {
    // Samme filhåndtak til stat og lesing, så fila ikke kan byttes ut mellom de to.
    const fh = await open(file, 'r');
    try {
      const s = await fh.stat();
      if (!s.isFile()) return null;
      const hit = cache.get(file);
      if (hit && hit.mtime === s.mtimeMs) return hit;
      const body = await fh.readFile();
      const entry = { mtime: s.mtimeMs, body, etag: '"' + createHash('sha256').update(body).digest('base64url') + '"' };
      if (cache.size > 200) cache.clear();
      cache.set(file, entry);
      return entry;
    } finally { await fh.close(); }
  }
  return async function serve(req) {
    let path;
    try { path = decodeURIComponent(new URL(req.url).pathname); } catch { return new Response('Not found', { status: 404 }); }
    let file, vendor = false;
    const v = /^\/vendor\/([\w.-]+)$/.exec(path);
    if (v && VENDOR[v[1]]) { file = VENDOR[v[1]]; vendor = true; }
    else {
      file = resolve(join(root, path === '/' ? 'index.html' : path));
      if (file !== root && !file.startsWith(root + sep)) return new Response('Not found', { status: 404 });
    }
    let e = null;
    try { e = await load(file); } catch { /* finnes ikke */ }
    if (!e && !vendor) { try { e = await load(join(root, 'index.html')); file = join(root, 'index.html'); } catch { /* ingen index */ } } // som en app-side: ukjente stier gir forsiden
    if (!e) return new Response('Not found', { status: 404 });
    // no-cache = nettleseren spør alltid serveren (ETag), så oppdateringer vises med en gang. Tredjepartsfiler kan mellomlagres.
    const headers = { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', ETag: e.etag, 'Cache-Control': vendor ? 'public, max-age=604800' : 'no-cache' };
    if (req.headers.get('if-none-match') === e.etag) return new Response(null, { status: 304, headers });
    return new Response(req.method === 'HEAD' ? null : e.body, { status: 200, headers });
  };
}
