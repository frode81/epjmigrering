// Nettlesertester for migreringsmedarbeideren (mobil): innlogging, Hent neste, sjekkliste, Ikke aktuelt, Ferdig,
// Avvik, Delvis ferdig, Angre, Legg tilbake, to-person-regelen, instruksjon og utløpt reservasjon.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skip, startServer, seed, aktiver, loggInn, lukkNettleser, toast, NYTT_PASSORD, apiClient, medSider } from './lib.js';

let srv, data;
const status = async (epjId) => (await data.admin('GET', '/api/state')).brukere.find((b) => b.epjId === epjId);

/** Velger testfilens avdeling i avdelingsvelgeren, så «Hent neste» bare henter herfra (serveren kan deles med andre filer). */
async function velgAvd(page) {
  await page.click('[data-act=avdSheet]');
  await page.fill('#avdIn', data.avd);
  await page.click(`[data-act=pickAvd][data-avd]:has-text("${data.avd}")`);
}
async function startSide(side, konto) {
  const page = await side(srv.base);
  await loggInn(page, konto);
  await page.locator('[data-act=next]').waitFor();
  await velgAvd(page);
  return page;
}
const gjeldendeId = (page) => page.locator('#idVal').innerText();
/** Krysser av et punkt hvis det ikke allerede er krysset av (brukeren kan ha avkrysninger fra før). */
async function kryss(page, k) {
  const b = page.locator(`button.check[data-k=${k}]`);
  if (!/\bon\b/.test(await b.getAttribute('class'))) await b.click();
  await page.locator(`button.check.on[data-k=${k}]`).waitFor();
}

before(async () => {
  if (skip) return;
  srv = await startServer();
  data = await seed(srv.base, 'med', { brukere: 12, kontoer: ['Ola Nordmann', 'Per Olsen', 'Lise Leser', 'Anne Ny'], roller: { 'Lise Leser': 'leser' } });
  for (const k of data.kontoer.slice(0, 3)) await aktiver(srv.base, k);
});
after(async () => { await lukkNettleser(); await srv?.close(); });

test('innlogging: feil passord gir feilmelding, startpassord må byttes', { skip }, (t) => medSider(t, async (side) => {
  const anne = data.kontoer[3];
  const page = await side(srv.base);
  await loggInn(page, { username: anne.username, password: 'feil-passord' });
  await page.locator('.err', { hasText: 'Feil brukernavn eller passord' }).waitFor();

  await loggInn(page, anne);
  await page.locator('h1', { hasText: 'Velg ditt eget passord' }).waitFor();
  // ulike passord avvises i nettleseren
  await page.fill('input[name=current]', anne.password);
  await page.fill('input[name=password]', NYTT_PASSORD);
  await page.fill('input[name=password2]', NYTT_PASSORD + 'x');
  await page.click('text=Lagre og fortsett');
  await page.locator('.err').waitFor();
  // feil startpassord avvises av serveren
  await page.fill('input[name=current]', 'feil-startpassord');
  await page.fill('input[name=password]', NYTT_PASSORD);
  await page.fill('input[name=password2]', NYTT_PASSORD);
  await page.click('text=Lagre og fortsett');
  await page.locator('.err', { hasText: 'Nåværende passord er feil' }).waitFor();
  // riktig
  await page.fill('input[name=current]', anne.password);
  await page.fill('input[name=password]', NYTT_PASSORD);
  await page.fill('input[name=password2]', NYTT_PASSORD);
  await page.click('text=Lagre og fortsett');
  await page.locator('[data-act=next]').waitFor();
  // logg ut og inn igjen med det nye passordet
  await page.goto('/#konto');
  await page.click('[data-act=logout]');
  await page.locator('input[name=username]').waitFor();
  await loggInn(page, { username: anne.username, password: NYTT_PASSORD });
  await page.locator('[data-act=next]').waitFor();
  assert.deepEqual(page.feil, []);
}));

test('Hent neste, sjekkliste, Ikke aktuelt med Angre, Ferdig og Neste nå', { skip }, (t) => medSider(t, async (side) => {
  const page = await startSide(side, data.kontoer[0]);
  await page.click('[data-act=next]');
  const id = await gjeldendeId(page);
  assert.equal(id, data.ids[0], 'første ledige i køen');
  assert.equal(await page.locator('[data-act=done]').isDisabled(), true, 'Ferdig er låst før noe er krysset av');

  await page.click('button.check[data-k=k1]');
  await page.click('button.check[data-k=k2]');
  // Ikke aktuelt, angre fra toasten, og sett igjen
  await page.click('button.ckna[data-k=k3]');
  await toast(page).filter({ hasText: 'er markert ikke aktuelt' }).waitFor();
  await page.click('#toastBtn');
  assert.equal(await page.locator('button.ckna[data-k=k3]').getAttribute('aria-pressed'), 'false');
  await page.click('button.ckna[data-k=k3]');
  assert.equal(await page.locator('button.ckna[data-k=k3]').getAttribute('aria-pressed'), 'true');
  // k4 krever annen person enn den som kvitterte k3, men k3 er ikke aktuelt, så k4 er åpent
  await page.click('button.check[data-k=k4]');
  await page.locator('.cprog', { hasText: '4 av 4' }).waitFor();

  await page.click('[data-act=done]');
  await page.locator('.cele', { hasText: id }).waitFor();
  await page.click('.cele [data-act=celeNext]:not(.cele)');
  await page.locator('#idVal', { hasText: data.ids[1] }).waitFor();

  const b = await status(id);
  assert.equal(b.status, 'ferdig');
  assert.deepEqual(b.sjekk, { k1: true, k2: true, k3: 'na', k4: true });
  assert.deepEqual(page.feil, []);
}));

test('Ferdig er stoppet når punkter mangler; notat gir spørsmålet «Er dette et avvik?»', { skip }, (t) => medSider(t, async (side) => {
  const page = await startSide(side, data.kontoer[0]);
  await page.click('[data-act=next]');
  const id = await gjeldendeId(page);
  assert.equal(id, data.ids[1], 'fortsetter på brukeren som allerede er reservert');
  await page.click('button.check[data-k=k1]');
  // Ferdig-knappen er låst med 3 punkter igjen
  await page.locator('[data-act=done]', { hasText: '3 igjen' }).waitFor();
  for (const k of ['k2', 'k3']) await page.click(`button.ckna[data-k=${k}]`);
  await page.click('button.ckna[data-k=k4]');
  await page.click('[data-act=noteOpen]');
  await page.fill('#noteTa', 'Ringte pårørende, alt i orden');
  await page.click('[data-act=done]');
  await page.locator('.modal h3', { hasText: 'Er dette et avvik?' }).waitFor();
  await page.click('#mNo'); // Ferdig, ikke avvik
  await page.locator('.cele', { hasText: id }).waitFor();
  await page.waitForTimeout(300);
  const b = await status(id);
  assert.equal(b.status, 'ferdig');
  assert.equal(b.notat, 'Ringte pårørende, alt i orden');
  assert.deepEqual(page.feil, []);
}));

test('Avvik krever notat og kommer på avvikslisten', { skip }, (t) => medSider(t, async (side) => {
  const page = await startSide(side, data.kontoer[0]);
  await page.click('[data-act=next]');
  const id = await gjeldendeId(page);
  await page.click('[data-act=avvik]');
  await toast(page).filter({ hasText: 'Skriv et notat om hva avviket gjelder' }).waitFor();
  await page.locator('#noteTa').waitFor();
  await page.fill('#noteTa', 'Fant ikke vedtak i ny EPJ');
  await page.click('[data-act=avvik]');
  await page.locator('.cele.av', { hasText: id }).waitFor();
  await page.waitForTimeout(300);
  const b = await status(id);
  assert.equal(b.status, 'avvik');
  assert.equal(b.notat, 'Fant ikke vedtak i ny EPJ');
  assert.deepEqual(page.feil, []);
}));

test('Angre på bekreftelsen åpner brukeren igjen', { skip }, (t) => medSider(t, async (side) => {
  const page = await startSide(side, data.kontoer[0]);
  await page.click('[data-act=next]');
  const id = await gjeldendeId(page);
  for (const k of ['k1', 'k2', 'k3', 'k4']) await page.click(`button.ckna[data-k=${k}]`);
  await page.click('[data-act=done]');
  await page.locator('.cele', { hasText: id }).waitFor();
  await page.click('[data-act=celeUndo]');
  await page.locator('#idVal', { hasText: id }).waitFor();
  await page.waitForTimeout(300);
  const b = await status(id);
  assert.equal(b.status, 'ny');
  assert.equal(b.claimBy, data.kontoer[0].id, 'reservert til meg igjen');
  // den neste som ble reservert i bakgrunnen, er sluppet
  const mine = (await data.admin('GET', '/api/state')).brukere.filter((x) => x.claimBy === data.kontoer[0].id && x.status === 'ny' && x.claimUntil > Date.now());
  assert.deepEqual(mine.map((x) => x.epjId), [id], 'bare én reservasjon');
  // Fjern «Ikke aktuelt» igjen (så neste test får en ren bruker), og legg tilbake i køen via «Flere valg»
  for (const k of ['k1', 'k2', 'k3', 'k4']) await page.click(`button.ckna[data-k=${k}]`);
  await page.waitForTimeout(1200);
  await page.click('[data-act=more]');
  await page.click('[data-act=release]');
  await toast(page).filter({ hasText: 'Lagt tilbake i køen' }).waitFor();
  await page.waitForTimeout(300);
  assert.equal((await status(id)).claimBy, null);
  assert.deepEqual(page.feil, []);
}));

test('Delvis ferdig, og senere hentet fra «Delvise»', { skip }, (t) => medSider(t, async (side) => {
  const page = await startSide(side, data.kontoer[0]);
  await page.click('[data-act=next]');
  const id = await gjeldendeId(page);
  assert.equal(await page.locator('.dock [data-act=delvis]').isDisabled(), true, 'Delvis er låst til noe er gjort');
  await kryss(page, 'k1');
  await page.click('.dock [data-act=delvis]');
  await page.locator('.cele', { hasText: id }).waitFor();
  await page.click('.cele [data-act=celeNext]:not(.cele)');
  await page.locator('#idVal').filter({ hasNotText: id }).waitFor();
  assert.equal((await status(id)).status, 'delvis');
  // tilbake til startsiden og velg køen «Delvise»
  await page.click('[data-act=back]');
  await page.click('[data-act=queue][data-q=delvis]');
  await page.click('[data-act=next]');
  await page.locator('#idVal', { hasText: id }).waitFor();
  await page.locator('button.check.on[data-k=k1]').waitFor(); // avkrysningen er beholdt
  await page.waitForTimeout(300);
  const b = await status(id);
  assert.equal(b.status, 'ny');
  assert.equal(b.sjekk.k1, true);
  assert.deepEqual(page.feil, []);
}));

test('to-person-regelen: en annen må kvittere kontrollpunktet', { skip }, (t) => medSider(t, async (side) => {
  const ola = await startSide(side, data.kontoer[0]);
  await ola.click('[data-act=next]');
  const id = await gjeldendeId(ola);
  for (const k of ['k1', 'k2', 'k3']) await kryss(ola, k);
  await ola.click('button.check[data-k=k4]', { force: true }); // låst (aria-disabled), men trykkbar
  await toast(ola).filter({ hasText: 'må kvitteres av en annen' }).waitFor();
  await ola.waitForTimeout(1200); // la lagringen gå
  assert.equal((await status(id)).sjekk.k4 ?? false, false);

  // Per slår opp ID-en, overtar og kvitterer k4
  const per = await startSide(side, data.kontoer[1]);
  await per.click('[data-act=search]');
  await per.fill('#searchIn', id);
  await per.click(`[data-act=open]:has-text("${id}")`);
  await per.locator('.modal h3', { hasText: 'Noen jobber med denne' }).waitFor();
  await per.click('#mOk');
  await per.locator('#idVal', { hasText: id }).waitFor();
  await per.click('button.check[data-k=k4]');
  await per.click('[data-act=done]');
  await per.locator('.cele', { hasText: id }).waitFor();
  await per.waitForTimeout(300);
  const b = await status(id);
  assert.equal(b.status, 'ferdig');
  assert.equal(b.sjekkAv.k3, data.kontoer[0].id);
  assert.equal(b.sjekkAv.k4, data.kontoer[1].id);
  // Ola får beskjed live om at Per har overtatt
  await ola.locator('.infobox, .warnbox').first().waitFor();
  assert.deepEqual([...ola.feil, ...per.feil], []);
}));

test('instruksjon til sjekkpunkt vises i dialog', { skip }, (t) => medSider(t, async (side) => {
  const page = await startSide(side, data.kontoer[1]);
  await page.click('[data-act=next]');
  await page.click('button.ckinfo[data-k=k3]');
  await page.getByText('Åpne Legemidler og sammenlign med gammel liste.').waitFor();
  await page.keyboard.press('Escape');
  await page.getByText('Åpne Legemidler og sammenlign med gammel liste.').waitFor({ state: 'hidden' });
  assert.deepEqual(page.feil, []);
}));

test('bilde i instruksjonen åpnes i bildeviser; Esc og Tilbake lukker bare bildet', { skip }, (t) => medSider(t, async (side) => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const ids = [(await data.admin('POST', '/api/bilder', { data: png })).id, (await data.admin('POST', '/api/bilder', { data: png })).id];
  const { config } = await data.admin('GET', '/api/state');
  await data.admin('PUT', '/api/config', { tittel: config.tittel, sjekkliste: config.sjekkliste.map((i) => (i.id === 'k3' ? { ...i, bilder: ids } : i)) });
  t.after(() => data.admin('PUT', '/api/config', { tittel: config.tittel, sjekkliste: config.sjekkliste }));
  const page = await startSide(side, data.kontoer[1]);
  await page.click('[data-act=next]');
  await page.click('button.ckinfo[data-k=k3]');
  await page.click('#ckpanel .ckimgs a >> nth=0');
  await page.locator('.lb.on').waitFor();
  assert.equal(await page.locator('.lb-n').innerText(), '1 / 2');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('.lb-n').innerText(), '2 / 2');
  await page.keyboard.press('Escape');
  await page.locator('.lb.on').waitFor({ state: 'hidden' });
  await page.locator('#ckpanel').waitFor(); // instruksjonen er fortsatt åpen
  await page.click('#ckpanel .ckimgs a >> nth=1');
  await page.locator('.lb.on').waitFor();
  await page.goBack();
  await page.locator('.lb.on').waitFor({ state: 'hidden' });
  await page.locator('#ckpanel').waitFor();
  assert.equal(page.url().endsWith('#migrer'), true, 'Tilbake forlater ikke siden');
  assert.deepEqual(page.feil, []);
}));

test('hjelp: «?» viser hjelp for rollen (medarbeider på Migrer, leser under Konto)', { skip }, (t) => medSider(t, async (side) => {
  const page = await startSide(side, data.kontoer[1]);
  await page.click('.appbar [data-act=hjelp]');
  await page.locator('#hjelpDlg', { hasText: 'Hjelp · Medarbeider' }).waitFor();
  await page.locator('#hjelpDlg h4', { hasText: 'Slik migrerer du' }).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#hjelpDlg').waitFor({ state: 'hidden' });
  const les = await side(srv.base);
  await loggInn(les, data.kontoer[2]);
  await les.goto(srv.base + '/#konto');
  await les.click('.prof-help');
  await les.locator('#hjelpDlg h4', { hasText: 'Kun lesing' }).waitFor();
  assert.deepEqual([...page.feil, ...les.feil], []);
}));

test('utløpt reservasjon: banner, og «Fortsett» reserverer på nytt', { skip }, (t) => medSider(t, async (side) => {
  const page = await side(srv.base);
  await page.clock.install();
  await loggInn(page, data.kontoer[1]);
  await page.locator('[data-act=next]').waitFor();
  await velgAvd(page);
  await page.click('[data-act=next]');
  const id = await gjeldendeId(page);
  await page.click('button.check[data-k=k1]');
  await page.waitForTimeout(1500);
  await page.clock.fastForward('55:00');
  await page.locator('.warnbox', { hasText: 'Reservasjonen går ut om' }).waitFor();
  await page.clock.fastForward('06:00');
  await page.locator('.expbox', { hasText: 'Reservasjonen har gått ut' }).waitFor();
  await page.click('[data-act=expResume]');
  await toast(page).filter({ hasText: 'i 60 nye minutter' }).waitFor();
  // Nettleserens klokke er spolt frem, serverens ikke. Derfor sjekkes reservasjonen på serveren, ikke banneret.
  const b = await status(id);
  assert.equal(b.claimBy, data.kontoer[1].id);
  assert.ok(b.claimUntil > Date.now() + 59 * 60_000, 'reservert i 60 nye minutter');
  assert.deepEqual(page.feil, []);
}));

test('leser kan se, men ikke hente brukere', { skip }, (t) => medSider(t, async (side) => {
  const lise = data.kontoer[2];
  const page = await side(srv.base);
  await loggInn(page, lise);
  await page.locator('.mig, .dash, main#app').first().waitFor();
  await page.waitForTimeout(800);
  await page.getByText('Du har bare lesetilgang').waitFor();
  assert.equal(await page.locator('[data-act=next]').isDisabled(), true, '«Hent neste» er låst for leser');
  const c = apiClient(srv.base);
  await c('POST', '/api/login', { username: lise.username, password: lise.password });
  await assert.rejects(c('POST', '/api/next', {}), /403/);
  assert.deepEqual(page.feil, []);
}));

test('to medarbeidere samtidig får hver sin bruker, og fremdriften oppdateres live hos den andre', { skip }, (t) => medSider(t, async (side) => {
  const [ola, per] = await Promise.all([startSide(side, data.kontoer[0]), startSide(side, data.kontoer[1])]);
  await Promise.all([ola.click('[data-act=next]'), per.click('[data-act=next]')]);
  const [a, b] = await Promise.all([gjeldendeId(ola), gjeldendeId(per)]);
  assert.notEqual(a, b, 'aldri samme bruker');
  const før = await per.locator('.stripe .num').first().innerText();
  for (const k of ['k1', 'k2', 'k3', 'k4']) await ola.click(`button.ckna[data-k=${k}]`);
  await ola.click('[data-act=done]');
  await ola.locator('.cele', { hasText: a }).waitFor();
  const [n] = før.split('/').map((x) => parseInt(x));
  await per.locator('.stripe .num', { hasText: `${n + 1} /` }).waitFor(); // live via SSE
  assert.deepEqual([...ola.feil, ...per.feil], []);
}));

test('Konto: bytte passord selv', { skip }, (t) => medSider(t, async (side) => {
  const per = data.kontoer[1];
  const page = await startSide(side, per);
  await page.goto('/#konto');
  await page.fill('form[data-form=password] [name=current]', per.password);
  await page.fill('form[data-form=password] [name=password]', 'Per-sitt-nye-2026!');
  await page.fill('form[data-form=password] [name=password2]', 'Per-sitt-nye-2026!');
  await page.click('form[data-form=password] button[type=submit]');
  await page.getByText('Passordet er endret').waitFor();
  const c = apiClient(srv.base);
  await c('POST', '/api/login', { username: per.username, password: 'Per-sitt-nye-2026!' });
  per.password = 'Per-sitt-nye-2026!';
  assert.deepEqual(page.feil, []);
}));
