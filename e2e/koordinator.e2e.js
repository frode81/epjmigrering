// Nettlesertester for koordinatoren (PC): første oppsett, import, kontoer, avvik med kvittering, kunngjøringer,
// ferdige, rapport, oppsett av sjekkliste, frigjøring av reservasjon, infoskjerm og eksport.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skip, startServer, seed, aktiver, loggInn, lukkNettleser, toast, apiClient, medSider, ADMIN, SJEKKLISTE, NYTT_PASSORD } from './lib.js';

let srv, data, ola;
const state = async () => (await data.admin('GET', '/api/state'));
const rad = async (epjId) => (await state()).brukere.find((b) => b.epjId === epjId);
const avdId = async (navn) => Number(Object.entries((await state()).avdelinger).find(([, a]) => a.navn === navn)[0]);

async function adminSide(side, fane) {
  const page = await side(srv.base, { mobil: false });
  await loggInn(page, ADMIN, '#admin');
  await page.locator('[data-act=admTab]').first().waitFor();
  if (fane) await page.click(`[data-act=admTab][data-t=${fane}]`);
  return page;
}

before(async () => {
  if (skip) return;
  srv = await startServer();
  data = await seed(srv.base, 'kor', { brukere: 8, kontoer: ['Ola Nordmann', 'Per Olsen'] });
  ola = await aktiver(srv.base, data.kontoer[0]);
  await aktiver(srv.base, data.kontoer[1]);
});
after(async () => { await lukkNettleser(); await srv?.close(); });

test('første oppstart: oppsett av første koordinator i nettleseren', { skip: skip || (process.env.E2E_BASE_URL && 'krever tom database') }, (t) => medSider(t, async (side) => {
  const ny = await startServer();
  try {
    const page = await side(ny.base, { mobil: false });
    await page.goto('/');
    await page.locator('form[data-form=setup]').waitFor();
    await page.fill('form[data-form=setup] [name=name]', 'Første Koordinator');
    await page.fill('form[data-form=setup] [name=username]', 'forste');
    await page.fill('form[data-form=setup] [name=password]', 'Forste-passord-2026!');
    await page.fill('form[data-form=setup] [name=password2]', 'Forste-passord-2026!');
    await page.click('form[data-form=setup] button[type=submit]');
    await page.locator('#topTabs a[href="#admin"]').waitFor();
    // oppsettet kan ikke gjøres to ganger
    const r = await fetch(ny.base + '/api/setup', { method: 'POST', headers: { 'content-type': 'application/json', origin: ny.base }, body: JSON.stringify({ username: 'nummer2', name: 'Nummer To', password: 'Nummer2-passord!' }) });
    assert.equal(r.status, 403);
    assert.deepEqual(page.feil, []);
  } finally { await ny.close(); }
}));

test('import av CSV-fil med forhåndsvisning, og ingen duplikater ved ny import', { skip }, (t) => medSider(t, async (side) => {
  const page = await adminSide(side, 'import');
  const T = data.tag.toUpperCase();
  const csv = `Gammel ID;Avdeling\n${T}-IMP-1;Avd import\n${T}-IMP-2;Avd import\n${T}-IMP-3;Avd import ${T}\n${data.ids[0]};${data.avd}\n`;
  await page.setInputFiles('#fileIn', { name: 'brukere.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.locator('[data-act=impGo]', { hasText: 'Importer 3 brukere' }).waitFor(); // den fjerde finnes fra før
  await page.click('[data-act=impGo]');
  await page.getByText(/3 (nye )?brukere/).first().waitFor();
  const st = await state();
  assert.deepEqual(st.brukere.filter((b) => b.epjId.startsWith(`${T}-IMP-`)).map((b) => b.epjId).sort(), [1, 2, 3].map((i) => `${T}-IMP-${i}`));
  assert.ok(Object.values(st.avdelinger).some((a) => a.navn === `Avd import ${T}`));
  assert.deepEqual(page.feil, []);
}));

test('kontoer: ny konto, masseimport med startpassord, rolle og deaktivering', { skip }, (t) => medSider(t, async (side) => {
  const page = await adminSide(side, 'users');
  // ny konto
  await page.click('[data-act=uNew]');
  await page.fill('#nuName', 'Nina Ny');
  await page.fill('#nuUser', `${data.tag}-nina`);
  await page.click('[data-act=genPw]');
  const pw = await page.inputValue('#nuPw');
  await page.click('form[data-form=newUser] button[type=submit]');
  await page.locator('.modal h3', { hasText: 'Konto opprettet' }).waitFor();
  await page.click('#mOk');
  await page.locator('td.c-name', { hasText: `${data.tag}-nina` }).waitFor();
  await apiClient(srv.base)('POST', '/api/login', { username: `${data.tag}-nina`, password: pw });

  // masseimport
  await page.click('[data-act=uBulk]');
  await page.fill('#buText', `Bjørn Bulk;${data.tag}-bjorn\nLene Leser;${data.tag}-lene;leser`);
  await page.click('form[data-form=bulkUsers] button[type=submit]');
  await page.locator('.startpw', { hasText: 'Startpassord for 2 kontoer' }).waitFor();
  const tekst = await page.locator('.startpw').innerText();
  assert.match(tekst, new RegExp(`${data.tag}-bjorn`));
  assert.match(tekst, new RegExp(`${data.tag}-lene`));

  // rolle endres i tabellen
  const lene = (await data.admin('GET', '/api/users')).users.find((u) => u.username === `${data.tag}-lene`);
  assert.equal(lene.role, 'leser');
  await page.selectOption(`select[data-chg=uRole][data-uid="${lene.id}"]`, 'medarbeider');
  await toast(page).filter({ hasText: 'Rollen er endret' }).waitFor();
  assert.equal((await data.admin('GET', '/api/users')).users.find((u) => u.id === lene.id).role, 'medarbeider');

  // deaktivering: personen kan ikke logge inn
  const nina = (await data.admin('GET', '/api/users')).users.find((u) => u.username === `${data.tag}-nina`);
  await page.click(`[data-act=uActive][data-uid="${nina.id}"]`);
  await page.click('#mOk');
  await toast(page).filter({ hasText: 'Kontoen er deaktivert' }).waitFor();
  await assert.rejects(apiClient(srv.base)('POST', '/api/login', { username: `${data.tag}-nina`, password: pw }), /401/);
  assert.deepEqual(page.feil, []);
}));

test('avvik: liste, teller i menyen, kvittering med kommentar og angring', { skip }, (t) => medSider(t, async (side) => {
  const b = (await ola('POST', '/api/next', { avd: await avdId(data.avd) })).bruker;
  await ola('POST', `/api/brukere/${b.id}/finish`, { status: 'avvik', notat: 'Mangler vedtak om hjemmesykepleie' });

  const apne = (await state()).brukere.filter((x) => x.status === 'avvik' && !x.kvittert).length; // inkl. dette
  const teller = (n) => (n ? page.locator('[data-act=admTab][data-t=avvik] .navcnt', { hasText: new RegExp(`^${n}$`) }).waitFor()
    : page.locator('[data-act=admTab][data-t=avvik] .navcnt').waitFor({ state: 'detached' }));
  const page = await adminSide(side, 'avvik');
  await teller(apne);
  const rad1 = page.locator('tr', { hasText: b.epjId });
  await rad1.getByText('Mangler vedtak om hjemmesykepleie').waitFor();
  await rad1.locator('[data-act=avvOpen]').click();
  await page.fill('#avvKom', 'Vedtak lagt inn etter samtale med saksbehandler');
  await page.click('[data-act=avvKvitter]');
  await toast(page).filter({ hasText: 'Avviket er kvittert ut' }).waitFor();
  await teller(apne - 1);
  let r = await rad(b.epjId);
  assert.equal(r.kvittert.by, 1);
  assert.equal(r.kvittert.notat, 'Vedtak lagt inn etter samtale med saksbehandler');

  // Kvittert ut-fanen, åpne og angre
  await page.click('[data-act=avvQ][data-q=kvittert]');
  await page.locator('tr', { hasText: b.epjId }).locator('[data-act=avvOpen]').click();
  await page.click('[data-act=avvAngre]');
  await page.click('#mOk');
  await toast(page).filter({ hasText: 'Kvitteringen er angret' }).waitFor();
  r = await rad(b.epjId);
  assert.equal(r.kvittert, null);
  await teller(apne);
  // oversikten viser åpne avvik
  await page.goto('/#dashboard');
  await page.getByText(b.epjId).first().waitFor();
  assert.deepEqual(page.feil, []);
}));

test('kunngjøring vises live som banner hos medarbeideren, og forsvinner når den slås av', { skip }, (t) => medSider(t, async (side) => {
  const med = await side(srv.base);
  await loggInn(med, data.kontoer[1]);
  await med.locator('[data-act=next]').waitFor();

  const page = await adminSide(side, 'kunngjoringer');
  await page.click('[data-act=kNy]');
  await page.fill('#kTekst', 'Ny EPJ er nede 12–13. Vent med å kvittere.');
  await page.selectOption('#kNiva', 'viktig');
  await page.click('[data-act=kEditSave]');
  await page.locator('.kg-list', { hasText: 'Ny EPJ er nede' }).waitFor();

  await med.locator('.kunngj-i.viktig', { hasText: 'Ny EPJ er nede 12–13' }).waitFor(); // live, uten omlasting
  await page.click('[data-act=kAktiv]');
  await toast(page).filter({ hasText: 'slått av' }).waitFor();
  await med.locator('.kunngj-i').waitFor({ state: 'detached' });
  // slett
  await page.click('[data-act=kSlett]');
  await page.click('#mOk');
  await page.getByText('Ingen kunngjøringer ennå.').waitFor();
  assert.deepEqual([...page.feil, ...med.feil], []);
}));

test('Ferdige: filter og «Legg tilbake» sender brukeren tilbake i køen', { skip }, (t) => medSider(t, async (side) => {
  const b = (await ola('POST', '/api/next', { avd: await avdId(data.avd) })).bruker;
  await ola('POST', `/api/brukere/${b.id}/finish`, { status: 'ferdig', sjekk: { k1: true, k2: true, k3: 'na', k4: true } });
  const page = await adminSide(side, 'ferdige');
  await page.fill('form[data-form=doneFilter] [name=epj]', b.epjId);
  await page.click('form[data-form=doneFilter] button[type=submit]');
  const r = page.locator('tbody tr', { hasText: b.epjId });
  await r.waitFor();
  assert.equal(await page.locator('tbody tr').count(), 1);
  await r.locator('[data-act=reopenAdm]').click();
  await page.click('#mOk');
  await toast(page).filter({ hasText: 'Lagt tilbake i køen' }).waitFor();
  const etter = await rad(b.epjId);
  assert.equal(etter.status, 'ny');
  assert.equal(etter.sjekk.k1, true, 'avkrysninger beholdes');
  assert.deepEqual(page.feil, []);
}));

test('rapport: tall per avdeling, og CSV kan lastes ned', { skip }, (t) => medSider(t, async (side) => {
  const page = await adminSide(side, 'rapport');
  await page.locator('.rapport').waitFor();
  await page.getByText(data.avd).first().waitFor();
  const st = await state();
  const total = st.brukere.length;
  await page.locator('.rap-big', { hasText: `av ${total} brukere` }).waitFor();
  // rapporten skal ikke vise tall per enkeltmedarbeider
  assert.equal(await page.locator('.rapport').getByText('Ola Nordmann').count(), 0);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.rapport a[href="/api/rapport.csv"]')]);
  const csv = await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8');
  assert.match(csv, new RegExp(data.avd));
  assert.deepEqual(page.feil, []);
}));

test('oppsett: nytt sjekkpunkt vises for medarbeideren', { skip }, (t) => medSider(t, async (side) => {
  const page = await adminSide(side, 'oppsett');
  await page.click('[data-act=ckAdd]');
  const ny = page.locator('#ckList input[data-ck]').last();
  await ny.fill('Tiltaksplan lagt inn');
  await page.click('[data-act=cfgSave]');
  await toast(page).filter({ hasText: /lagret/i }).waitFor();
  const cfg = (await state()).config;
  assert.equal(cfg.sjekkliste.length, SJEKKLISTE.length + 1);
  assert.equal(cfg.sjekkliste.at(-1).tekst, 'Tiltaksplan lagt inn');
  assert.equal(cfg.sjekkliste.find((x) => x.id === 'k4').annen, true, 'to-person-regelen er beholdt');
  assert.equal(cfg.sjekkliste.find((x) => x.id === 'k3').info, SJEKKLISTE[2].info, 'instruksjonen er beholdt');

  const med = await side(srv.base);
  await loggInn(med, data.kontoer[1]);
  await med.click('[data-act=next]');
  await med.getByText('Tiltaksplan lagt inn').waitFor();
  // tilbake til standardlisten
  await data.admin('PUT', '/api/config', { tittel: cfg.tittel, sjekkliste: SJEKKLISTE });
  assert.deepEqual([...page.feil, ...med.feil], []);
}));

test('oversikt: koordinator legger en reservasjon tilbake i køen, og medarbeideren får beskjed', { skip }, (t) => medSider(t, async (side) => {
  const med = await side(srv.base);
  await loggInn(med, data.kontoer[1]);
  await med.click('[data-act=next]');
  const id = await med.locator('#idVal').innerText();

  const page = await side(srv.base, { mobil: false });
  await loggInn(page, ADMIN, '#dashboard');
  // «Pågår nå» viser hvem som har hvilken bruker; knappen legger den tilbake i køen
  await page.click(`[data-act=freeRow][data-id="${(await rad(id)).id}"]`);
  await page.click('#mOk');
  await toast(page).filter({ hasText: 'lagt tilbake i køen' }).waitFor();
  assert.equal((await rad(id)).claimBy, null);
  await toast(med).filter({ hasText: 'Koordinatoren la en av brukerne dine tilbake i køen' }).waitFor();
  await med.locator('#idVal').waitFor({ state: 'detached' }); // brukeren er lukket hos medarbeideren
  assert.deepEqual([...page.feil, ...med.feil], []);
}));

test('infoskjerm: lenke uten innlogging viser oversikten uten EPJ-ID-er', { skip }, (t) => medSider(t, async (side) => {
  const { screen } = await data.admin('POST', '/api/screens', { name: 'Kantina' });
  const tv = await side(srv.base, { mobil: false });
  await tv.goto(`/#skjerm=${screen.token}`);
  await tv.locator('body.screen').waitFor();
  await tv.getByText(/behandlet/i).first().waitFor();
  const html = await tv.content();
  assert.ok(!data.ids.some((id) => html.includes(id)), 'infoskjermen viser ikke EPJ-ID-er');
  // ugyldig lenke
  const tv2 = await side(srv.base, { mobil: false });
  await tv2.goto('/#skjerm=' + 'x'.repeat(40));
  await tv2.getByText('Skjermlenken er ugyldig').waitFor();
  assert.deepEqual(tv.feil, []);
}));

test('eksport: CSV og sikkerhetskopi kan lastes ned, og logg viser hendelser', { skip }, (t) => medSider(t, async (side) => {
  const page = await adminSide(side, 'eksport');
  const lenker = page.locator('a[href^="/api/"]');
  await lenker.first().waitFor();
  const hrefs = await lenker.evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  for (const href of hrefs) {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`a[href="${href}"]`)]);
    const txt = await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8').catch(() => '');
    assert.ok(txt.length > 10, `${href} ga en fil med innhold`);
  }
  assert.ok(hrefs.some((h) => h.includes('backup')), 'sikkerhetskopi finnes');
  await page.click('[data-act=admTab][data-t=logg]');
  await page.locator('.stbl', { hasText: 'Markerte ferdig' }).waitFor();
  assert.deepEqual(page.feil, []);
}));

test('innloggingslenke (QR) logger inn medarbeideren én gang', { skip }, (t) => medSider(t, async (side) => {
  const per = (await data.admin('GET', '/api/users')).users.find((u) => u.username === data.kontoer[1].username);
  const page = await adminSide(side, 'users');
  await page.click(`[data-act=uLink][data-uid="${per.id}"]`);
  const url = await page.inputValue('#mLink');
  await page.click('#mOk');
  const mob = await side(srv.base);
  await mob.goto(url.replace(/^https?:\/\/[^/]+/, ''));
  await mob.locator('[data-act=next]').waitFor();
  assert.ok(!(await mob.evaluate(() => location.hash)).includes('inn='), 'tokenet er fjernet fra adressefeltet');
  const mob2 = await side(srv.base);
  await mob2.goto(url.replace(/^https?:\/\/[^/]+/, ''));
  await mob2.locator('.err', { hasText: 'Lenken er ugyldig' }).waitFor();
  assert.deepEqual(mob.feil, []);
}));

test('medarbeider ser ikke Admin, og API-et avviser admin-kall', { skip }, (t) => medSider(t, async (side) => {
  const page = await side(srv.base, { mobil: false });
  await loggInn(page, { username: data.kontoer[0].username, password: NYTT_PASSORD }, '#admin');
  await page.locator('#topTabs a').first().waitFor();
  assert.equal(await page.locator('#topTabs a[href="#admin"]').count(), 0);
  await assert.rejects(ola('GET', '/api/users'), /403/);
  await assert.rejects(ola('POST', '/api/import', { rows: [] }), /403/);
  assert.deepEqual(page.feil, []);
}));

test('bytt rolle: koordinator ser appen som medarbeider og kommer tilbake fra stripen', { skip }, (t) => medSider(t, async (side) => {
  const page = await side(srv.base, { mobil: false });
  await loggInn(page, ADMIN, '#konto');
  await page.click('[data-act=byttRolle][data-r=medarbeider]');
  await page.locator('.rolle-stripe', { hasText: 'Medarbeider' }).waitFor();
  assert.equal(await page.locator('#topTabs a[href="#admin"]').count(), 0, 'Admin er skjult');
  await page.click('#topUser [data-act=hjelp]');
  await page.locator('#hjelpDlg', { hasText: 'Hjelp · Medarbeider' }).waitFor();
  await page.keyboard.press('Escape');
  await page.reload(); // valget gjelder økten, også etter omlasting
  await page.locator('.rolle-stripe').waitFor();
  await page.click('.rolle-stripe [data-act=byttRolle]');
  await page.locator('.rolle-stripe').waitFor({ state: 'hidden' });
  await page.locator('#topTabs a[href="#admin"]').waitFor();
  assert.deepEqual(page.feil, []);
}));

test('hjelp: knappen ved søk viser hjelp for migrering, knappen øverst koordinatorens egen', { skip }, (t) => medSider(t, async (side) => {
  const page = await side(srv.base, { mobil: false });
  await loggInn(page, ADMIN, '#migrer');
  await page.click('.appbar [data-act=hjelp]');
  await page.locator('#hjelpDlg', { hasText: 'Hjelp · Migrering' }).waitFor();
  await page.locator('#hjelpDlg h4', { hasText: 'Slik migrerer du' }).waitFor();
  await page.keyboard.press('Escape');
  await page.click('#topUser [data-act=hjelp]');
  await page.locator('#hjelpDlg', { hasText: 'Hjelp · Koordinator' }).waitFor();
  assert.deepEqual(page.feil, []);
}));

