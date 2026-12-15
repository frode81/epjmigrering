// Mange medarbeidere migrerer samtidig, hver i sin egen nettleser (mobil), mens koordinatoren følger med på Oversikt og Avvik.
// Sjekker at ingen bruker behandles av to, at ingen registrering går tapt, at det ikke blir JavaScript- eller serverfeil,
// og at svartidene er akseptable. Antall: E2E_SAMTIDIGE (standard 30) medarbeidere, 5 brukere hver.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skip, startServer, seed, aktiver, loggInn, lukkNettleser, medSider, ADMIN } from './lib.js';

const N = Number(process.env.E2E_SAMTIDIGE || 30);
const PER = 5;
let srv, data;

before(async () => {
  if (skip) return;
  srv = await startServer();
  const navn = Array.from({ length: N }, (_, i) => `Medarbeider ${i + 1}`);
  data = await seed(srv.base, 'sam', { brukere: N * PER, kontoer: navn });
  await Promise.all(data.kontoer.map((k) => aktiver(srv.base, k)));
});
after(async () => { await lukkNettleser(); await srv?.close(); });

const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };

test(`${N} medarbeidere migrerer samtidig i hver sin nettleser`, { skip, timeout: 15 * 60_000 }, (t) => medSider(t, async (side) => {
  // koordinatoren følger med mens det pågår
  const oversikt = await side(srv.base, { mobil: false });
  await loggInn(oversikt, ADMIN, '#dashboard');
  const avvikSide = await side(srv.base, { mobil: false });
  await loggInn(avvikSide, ADMIN, '#admin');
  await avvikSide.click('[data-act=admTab][data-t=avvik]');

  const sider = [], api = [];
  for (const k of data.kontoer) {
    const p = await side(srv.base);
    p.setDefaultTimeout(30_000);
    // svartid for API-kallene (fra forespørselen sendes til svaret er mottatt), uten live-strømmen
    p.on('requestfinished', (r) => { const u = r.url(); if (u.includes('/api/') && !u.includes('/events')) { const t = r.timing(); if (t.responseEnd > 0) api.push(t.responseEnd); } });
    sider.push(p);
  }
  await Promise.all(sider.map(async (p, i) => {
    await loggInn(p, data.kontoer[i]);
    await p.locator('[data-act=next]').waitFor();
    await p.click('[data-act=avdSheet]');
    await p.fill('#avdIn', data.avd);
    await p.click(`[data-act=pickAvd][data-avd]:has-text("${data.avd}")`);
  }));

  const behandlet = [], tider = { hent: [], lagre: [] };
  const start = Date.now();
  await Promise.all(sider.map(async (p, w) => { try {
    for (let n = 0; n < PER * 4; n++) { // til køen er tom
      // Etter Ferdig hentes neste bruker i bakgrunnen. Vent til siden enten viser en bruker, kan hente en, eller er tom.
      const th = Date.now();
      let klikket = false, tom = false;
      for (;;) {
        const tilstand = await p.waitForFunction(() => {
          if (document.querySelector('#idVal')) return 'bruker';
          const b = document.querySelector('[data-act=next]');
          if (!b || b.disabled) return b && /Ingen flere/.test(b.textContent) ? 'tom' : false;
          return 'hent';
        }, null, { timeout: 30_000 }).then((h) => h.jsonValue());
        if (tilstand === 'bruker') break;
        if (tilstand === 'tom') { tom = true; break; }
        await p.click('[data-act=next]', { timeout: 3000 }).catch(() => {});
        klikket = true;
        await p.waitForTimeout(100);
      }
      if (tom) break;
      if (klikket) tider.hent.push(Date.now() - th);
      const id = await p.locator('#idVal').innerText();
      const valg = (w + n) % 10 === 0 ? 'avvik' : (w + n) % 10 === 5 ? 'delvis' : 'ferdig';
      const t0 = Date.now();
      if (valg === 'avvik') {
        await p.click('[data-act=noteOpen]');
        await p.fill('#noteTa', `Avvik fra medarbeider ${w + 1} på ${id}`);
        await p.click('[data-act=avvik]');
      } else if (valg === 'delvis') {
        await p.click('button.check[data-k=k1]');
        await p.click('.dock [data-act=delvis]');
      } else {
        await p.click('button.check[data-k=k1]');
        await p.click('button.check[data-k=k2]');
        await p.click('button.ckna[data-k=k3]');
        await p.click('button.check[data-k=k4]');
        await p.click('[data-act=done]');
      }
      await p.locator('.cele', { hasText: id }).waitFor();
      tider.lagre.push(Date.now() - t0);
      behandlet.push({ id, w, valg });
      // bekreftelsen lukker seg selv etter noen sekunder; på en travel maskin kan den være borte før klikket
      await p.click('.cele [data-act=celeNext]:not(.cele)', { timeout: 3000 }).catch(() => {});
      await p.locator('.cele').waitFor({ state: 'detached' });
    }
  } catch (e) { e.message = `Medarbeider ${w + 1}: ${e.message}`; await p.screenshot({ path: `/tmp/feil-w${w + 1}.png` }).catch(() => {}); throw e; } }));
  const varighet = Date.now() - start;

  // Ingen bruker behandlet to ganger, og alt som ble registrert i nettleseren, finnes på serveren
  const ids = behandlet.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length, 'samme bruker behandlet av to');
  const st = await data.admin('GET', '/api/state');
  const mine = st.brukere.filter((b) => data.ids.includes(b.epjId));
  for (const b of behandlet) {
    const r = mine.find((x) => x.epjId === b.id);
    assert.equal(r.status, b.valg, `${b.id}: status`);
    assert.equal(r.doneBy, data.kontoer[b.w].id, `${b.id}: behandlet av`);
    if (b.valg === 'ferdig') assert.deepEqual(r.sjekk, { k1: true, k2: true, k3: 'na', k4: true }, `${b.id}: sjekkliste`);
    if (b.valg === 'avvik') assert.equal(r.notat, `Avvik fra medarbeider ${b.w + 1} på ${b.id}`);
  }
  // Alle brukerne er behandlet, ingen står igjen reservert, og ingen har flere reservasjoner
  assert.equal(behandlet.length, data.ids.length, 'alle brukerne ble behandlet');
  assert.deepEqual(mine.filter((b) => b.status === 'ny').map((b) => b.epjId), [], 'ingen igjen i køen');

  // Koordinatorens sider er oppdatert live
  const avvik = st.brukere.filter((b) => b.status === 'avvik' && !b.kvittert).length; // alle åpne, også fra andre tester
  await avvikSide.locator('[data-act=admTab][data-t=avvik] .navcnt', { hasText: new RegExp(`^${avvik}$`) }).waitFor({ timeout: 15_000 });
  await oversikt.getByText(/behandlet/i).first().waitFor();

  const feil = [oversikt, avvikSide, ...sider].flatMap((p) => p.feil);
  t.diagnostic(`${N} medarbeidere, ${behandlet.length} brukere på ${(varighet / 1000).toFixed(1)} s · ` +
    `Hent neste: median ${pct(tider.hent, 0.5)} ms, 95 % ${pct(tider.hent, 0.95)} ms · ` +
    `Ferdig/Avvik/Delvis (inkl. klikk): median ${pct(tider.lagre, 0.5)} ms, 95 % ${pct(tider.lagre, 0.95)} ms · ` +
    `API-kall (${api.length}): median ${Math.round(pct(api, 0.5))} ms, 95 % ${Math.round(pct(api, 0.95))} ms, maks ${Math.round(pct(api, 1))} ms`);
  assert.deepEqual(feil, []);
  // Klikketidene måles med alle nettleserne på samme maskin, så de sier mest om maskinen. Serverens svartid er kravet.
  assert.ok(pct(api, 0.95) < 2000, 'API-kall under 2 s for 95 %');
}));
