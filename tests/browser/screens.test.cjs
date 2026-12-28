// The app in a phone-sized browser: start, search, directions, passes, languages, 2D/3D, satellite pictures.
const test = require('node:test'), assert = require('node:assert/strict'), { launch, twoFingers } = require('./helpers.cjs');
const AT = '2026-12-28T09:00:00Z', SELVA = { lon: 11.7618, lat: 46.5553 };
const run = (name, opts, fn) => test(name, { timeout: 90000 }, async () => { const app = await launch({ at: AT, ...opts }); try { await fn(app, app.page); assert.deepEqual(app.errors, []); } finally { await app.close(); } });
const text = (p, s) => p.textContent(s).then((x) => x.replace(/\s+/g, ' ').trim());

run('first start: safety notice, then the whole map with all controls', {}, async (app, p) => {
  await app.open({ intro: true });
  assert.match(await text(p, '#sheet'), /signs, closures and staff always come first.*can contain mistakes.*before they close/);
  await p.click('#introOk'); if (await p.$('#sheet')) await p.click('#btnClose');
  for (const id of ['#btnSearch', '#btnMenu', '#tabRoute', '#tabSr', '#tabEat', '#tabLifts', '#tabSos', '#btnGps', '#btn3d', '#btnPhoto', '#zoomIn', '#zoomOut']) assert.ok(await p.isVisible(id), id);
  assert.match(await text(p, '#dock'), /signs and closures come first/); assert.match(await text(p, '#dock'), /OpenStreetMap/); assert.equal(await p.title(), 'Dolomiti Ski Map');
  const hosts = new Set(app.requests.map((u) => new URL(u).hostname)); hosts.delete('localhost'); hosts.delete(''); assert.deepEqual([...hosts].filter((h) => h !== 'tourism.opendatahub.com'), []);
});

run('what has to be read once stands in one place, the full credits on a page of their own, and there is a way back', {}, async (app, p) => {
  await app.open(); await p.click('#btnMenu'); await p.click('#btnAbout'); assert.match(await text(p, '#safety'), /signs, closures and staff always come first.*before they close.*steel cables.*helmet and liability insurance.*Avalanche bulletin/); assert.match(await text(p, '#sheet'), /not affiliated with Dolomiti Superski/);
  await p.click('#btnLicences'); const all = await text(p, '#sources'); for (const x of [/© OpenStreetMap contributors \(ODbL\)/, /Dolomiti Superski \/ Open Data Hub \(CC0\)/, /LTS \(Landesverband/, /Contains modified Copernicus Sentinel data 2026/, /Provincia Autonoma di Trento 2015 \(CC BY 4\.0\)/, /INGV \(CC BY 4\.0/, /© DLR e\.V\. 2010–2014 and © Airbus/, /MapLibre/]) assert.match(all, x);
  await p.click('#btnBack'); assert.equal(await text(p, '#sheet h2'), 'Safety and sources'); await p.click('#btnBack'); assert.equal(await text(p, '#sheet h2'), 'Menu'); await p.click('#btnClose');
  await p.click('#btnCredit'); assert.match(await text(p, '#sources'), /OpenStreetMap contributors/); assert.equal(await p.$('#btnBack'), null);
});

run('search, a hut, directions with a difficulty limit, step list', { here: SELVA }, async (app, p) => {
  await app.open(); await p.click('#btnSearch'); await p.fill('#q', 'emilio comici'); await p.waitForTimeout(150);
  assert.match(await text(p, '#results'), /Rifugio Emilio Comici/); await p.click('#results button'); assert.match(await text(p, '#sheet h2'), /Rifugio Emilio Comici/);
  assert.match(await text(p, '#eatPrice'), /\S/); assert.match(await p.getAttribute('#reviews', 'href'), /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/); assert.match(await text(p, '#eatHours'), /^(Today .*\(OpenStreetMap, 20\d\d\)|Hours not known here)$/);
  await p.click('#goHere'); await p.click('#maxDiff [data-value="2"]'); await p.click('#find'); await p.waitForSelector('#startNav');
  const steps = await text(p, '#steps'); assert.match(steps, /Take the gondola Ciampinoi/); assert.match(steps, /(Blue|Red) piste/); assert.ok(!/Black piste/.test(steps));
  assert.ok(await app.state('(S) => S.route.legs.every((l) => l.k !== "piste" || l.e.limit <= 2)'));
  assert.match(await text(p, '#sheet .body'), /signs and closures come first\. Lift status not checked\. Estimated times/); // no report of the day in this test
  await p.click('#btnClose'); assert.ok(await p.isVisible('#backroute')); await p.click('#backroute'); assert.ok(await p.isVisible('#startNav'));
  // From now on the limit is known: a place leads straight to the way there, and the form is one step back.
  await p.click('#btnClose'); await p.click('#btnSearch'); await p.fill('#q', 'dantercepies'); await p.waitForTimeout(150); await p.click('#results button'); await p.click('#goHere'); await p.waitForSelector('#startNav'); assert.match(await text(p, '#sheet h2'), /Danterc/);
  await p.click('#btnBack'); assert.equal(await p.getAttribute('#maxDiff [data-value="2"]', 'aria-pressed'), 'true'); assert.match(await text(p, '#to'), /Danterc/);
});

run('a phone that cannot read back its own drawings still opens every page and draws the map', { here: SELVA, locale: 'it-IT', init: `{ const read = CanvasRenderingContext2D.prototype.getImageData; window.__poor = true; CanvasRenderingContext2D.prototype.getImageData = function (...a) { if (window.__poor) throw new DOMException('The object is in an invalid state.', 'InvalidStateError'); return read.apply(this, a); }; }` }, async (app, p) => {
  await app.open(); for (const tab of ['#tabRoute', '#tabSr', '#tabEat', '#tabLifts', '#tabSos', '#btnMenu']) { await p.click(tab); assert.ok((await text(p, '#sheet .body')).length > 60, tab); await p.click('#btnClose'); }
  await app.plan('Selva', 'Corvara'); assert.match(await text(p, '#steps'), /Prendi la cabinovia/); assert.ok(await app.state('(S) => S.map.map.queryRenderedFeatures({ layers: ["piste"] }).length > 20')); assert.ok(!await app.state('(S) => S.map.map.hasImage("hut")'));
  await p.evaluate(() => { window.__poor = false; }); assert.ok(await app.until(() => app.state('(S) => ["hut", "pill-lift", "arrow-1", "s-gondola"].every((n) => S.map.map.hasImage(n))'), Boolean), 'the symbols come as soon as the phone can draw them');
});

run('search: a typing mistake, toilets by the word, the first place of the food list', { here: SELVA, locale: 'it-IT' }, async (app, p) => {
  await app.open(); await p.click('#btnGps'); await p.waitForFunction(() => window.__fix); await p.click('#btnSearch');
  await p.fill('#q', 'corvarra'); await p.waitForSelector('#similar'); assert.match(await text(p, '#results li:nth-child(2)'), /Corvara/);
  await p.fill('#q', 'wc'); await p.waitForFunction(() => !document.querySelector('#similar')); assert.match(await text(p, '#results'), /Servizi igienici ?Vicino a /);
  await p.fill('#q', 'malga panna'); await p.waitForTimeout(150); await p.click('#results button'); assert.match(await text(p, '#eatRating'), /Michelin/);
  await p.click('#btnClose'); await p.click('#btnSearch'); await p.fill('#q', 'sellaronda'); await p.click('#toSr'); assert.ok(await p.isVisible('#dir'));
});
run('places to eat: closed today, open in winter, found under another spelling', { locale: 'it-IT' }, async (app, p) => { // 28 December 2026 is a Monday
  await app.open(); await p.click('#tabEat'); const look = async (q) => { await p.fill('#eatQ', q); await p.waitForTimeout(120); const row = await text(p, '#eatList li'); await p.click('#eatList button'); const card = await text(p, '#sheet .body'); await p.click('#btnBack'); return `${row} / ${card}`; };
  assert.match(await look('Bar Diga'), /Oggi chiuso.* \/ .*Oggi chiuso.*dal 4 dic al 28 mar, chiuso il lunedì, martedì.*Date di apertura/); assert.match(await look('Micheluzzi'), /Aperto dal 5 dic al 31 mar, chiuso il giovedì/);
  assert.match(await look('Lino Brach'), /Chiuso d’inverno.* \/ .*Chiuso d’inverno/); assert.match(await look('Rudihütte'), /Rudi/); assert.match(await look('Rifugio Pralongia'), /Pralongià/);
});

run('no route: the reason is said, and the limit is not silently changed', {}, async (app, p) => {
  await app.open(); await p.click('#tabRoute'); await app.pick('#from', 'Moena'); await app.pick('#to', 'Canazei'); await p.click('#find'); await p.waitForSelector('#noRoute');
  assert.match(await text(p, '#noRoute'), /not connected by pistes and lifts/);
  await app.pick('#from', 'Selva'); await app.pick('#to', 'Arabba'); await p.click('#maxDiff [data-value="1"]'); await p.click('#find'); await p.waitForSelector('#noRoute'); assert.match(await text(p, '#noRoute'), /needs red pistes/);
  assert.equal(await app.state('(S) => S.max'), 1);
});

run('a valley ski pass: remembered, shown on the map, respected by directions', { locale: 'it-IT' }, async (app, p) => {
  await app.open(); await p.click('#btnMenu'); await p.click('#menuPass'); await p.click('[data-pass=gardena]'); await p.click('#btnClose'); assert.equal(await text(p, '#btnPass'), 'Val Gardena / Alpe di Siusi');
  await p.click('#tabRoute'); await app.pick('#from', 'Selva'); await app.pick('#to', 'Arabba'); await p.click('#find'); await p.waitForSelector('#noRoute'); assert.match(await text(p, '#noRoute'), /Il tuo skipass non copre questi impianti sul percorso: /);
  await p.reload(); await app.ready(); assert.equal(await text(p, '#btnPass'), 'Val Gardena / Alpe di Siusi'); assert.ok(await app.state('(S) => S.map.pass.covered.size > 80'));
});

run('ski pass offices: list, opening hours, the way there, search and the page of the lift', { locale: 'it-IT', here: { lon: 11.8722, lat: 46.5492 } }, async (app, p) => {
  await app.open(); await p.click('#btnGps'); await p.waitForTimeout(400); await p.click('#btnMenu'); await p.click('#toOffices'); await p.waitForSelector('#officeList li');
  assert.match(await text(p, '#officeList li:first-child'), /Ufficio skipass Corvara.*Aperto fino alle 17:30.*Alta Badia/); await p.click('#officeList li:first-child button');
  assert.match(await text(p, '#officeNow'), /Aperto fino alle 17:30/); assert.match(await text(p, '#officeSells'), /Dolomiti Superski/); assert.match(await p.getAttribute('#sheet a.item', 'href'), /^https:\/\/www\.altabadia\.org\//); assert.ok(await p.isVisible('#goHere'));
  await p.click('#btnClose'); await p.click('#btnSearch'); await p.fill('#q', 'skipass'); await p.waitForTimeout(150); assert.match(await text(p, '#results li:first-child'), /Ufficio skipass Corvara/);
  await p.fill('#q', 'cabinovia boè'); await p.waitForTimeout(150); await p.click('#results li:first-child button'); assert.match(await text(p, '#liftOffice'), /Ufficio skipass Corvara/); await p.click('#liftOffice'); assert.match(await text(p, '#sheet h2'), /Ufficio skipass Corvara/);
  await p.click('#btnBack'); assert.match(await text(p, '#sheet h2'), /Boè/);
});

run('Sellaronda: both directions, finish of the day, last pass and 15:30', { at: '2026-12-28T07:30:00Z' }, async (app, p) => {
  await app.open(); await p.click('#tabSr'); await p.click('#find'); await p.click('[data-home=Selva]'); /* the main button asks for what is missing */ await app.pick('#srFrom', 'Selva');
  for (const [dir, n] of [['cw', 16], ['ccw', 18]]) {
    if (dir === 'ccw') await p.click('#tabSr'); await p.click(`#dir [data-value=${dir}]`); await p.fill('#time', '09:00'); await p.click('#find'); await p.waitForSelector('#startNav'); assert.match(await text(p, '#sheet'), /Last pass: Passo/);
    assert.ok(await app.state('(S) => S.route.lifts') >= n - 1); assert.equal(await app.state('(S) => S.route.tour'), dir); await p.click('#btnClose'); await p.click('#dropRoute');
  }
  await p.click('#tabSr'); await p.fill('#time', '11:45'); await p.click('#find'); await p.waitForSelector('#startNav, #noRoute'); assert.match(await text(p, '#sheet'), /might not cross the last pass by 15:30|not possible at this time/);
  assert.match(await text(p, '#sheet'), /signs and closures|signs, closures|before you would get there/i);
});

run('tilting with two fingers gives 3D, back down gives 2D, the button does both', {}, async (app, p) => {
  if (process.env.BROWSER === 'webkit') return; // touch events cannot be faked there
  await app.open(); const pitch = () => app.state('(S) => S.map.map.getPitch()'), flat = async (yes) => { for (let i = 0; i < 40 && (Math.round(await pitch()) === 0) !== yes; i++) await p.waitForTimeout(250); return Math.round(await pitch()); };
  assert.equal(await pitch(), 0);
  await twoFingers(p, app.context, -260); assert.ok(await pitch() > 15, String(await pitch())); assert.equal(await p.getAttribute('#btn3d', 'aria-pressed'), 'true'); assert.ok(await app.state('(S) => !!S.map.map.getTerrain()'));
  await twoFingers(p, app.context, 300); assert.equal(await flat(true), 0); assert.equal(await p.getAttribute('#btn3d', 'aria-pressed'), 'false');
  await p.click('#btn3d'); await p.waitForTimeout(400); for (let i = 0; i < 40 && await pitch() < 50; i++) await p.waitForTimeout(250); assert.ok(await pitch() > 50); await p.click('#btn3d'); assert.equal(await flat(true), 0);
});

run('satellite pictures, places to eat, language', { here: SELVA }, async (app, p) => {
  await app.open(); await p.click('#btnPhoto'); await p.waitForTimeout(400); assert.equal(await p.getAttribute('#btnPhoto', 'aria-pressed'), 'true'); assert.match(await text(p, '#toast'), /Picture of 26 February 2026/); assert.match(await text(p, '#dock'), /Copernicus/);
  await p.click('#btnPhoto'); await p.click('#tabEat'); assert.ok(await p.locator('#eatList li').count() >= 40); await p.click('#eatPrice [data-value=award]'); await p.click('#eatWhere [data-value=all]'); assert.match(await text(p, '#eatList'), /Michelin/);
  await p.click('#eatPrice [data-value=award]'); await p.click('#eatPrice [data-value="1"]'); const n = await p.locator('#eatList li').count(); assert.ok(n > 5); assert.equal(await p.locator('#eatList .euro').count(), n);
  await p.click('#btnClose'); await p.click('#btnMenu'); await p.click('#lang [data-value=it]'); assert.equal(await text(p, '#sheet h2'), 'Menu'); await p.click('#btnClose'); assert.match(await text(p, '#dock'), /Mangiare/); assert.equal(await p.getAttribute('html', 'lang'), 'it');
});

run('the way down is on skis; where only a lift goes down, the page of the route says why', { here: { lon: 11.7903, lat: 46.4456 } }, async (app, p) => {
  await app.open(); await app.plan('Belvedere', 'Canazei'); assert.equal(await p.$('#byLift'), null); assert.ok(!/Go down by/.test(await text(p, '#steps'))); await p.click('#btnClose');
  await app.plan('Belvedere', 'Campitello'); assert.match(await text(p, '#byLift'), /^Down by Campitello - Col Rodella \(141\): no open, connected piste leads down there/); assert.match(await text(p, '#steps'), /Go down by gondola Campitello - Col Rodella/);
});

run('an old report "closed" is a doubt, a fresh one is a closure', { at: '2026-12-28T09:00:00Z', here: SELVA, status: { Items: [...Array(250).keys()].map((n) => ({ Id: `urn:odhactivitypoi:dss:lift:0_${n}`, IsOpen: true, Active: true, LastChange: '2026-12-28T06:00:00Z' })).concat([['4_408', '2026-12-25T14:00:06Z'], ['4_409', '2026-12-28T06:00:00Z']].map(([n, d]) => ({ Id: `urn:odhactivitypoi:dss:lift:${n}`, IsOpen: false, Active: true, LastChange: d }))) } }, async (app, p) => {
  await app.open(); await p.click('#tabLifts'); await p.waitForSelector('#statusTimes'); await p.fill('#liftQ', 'comici'); const list = await text(p, '#liftList'); assert.match(list, /Comici I \(51\)Perhaps closed: old report/); assert.match(list, /Reported closed/);
  await p.locator('#liftList button', { hasText: '(51)' }).click(); assert.match(await text(p, '#liftStatus'), /Perhaps closed: old report.*Reported closed on .*25.*, no news since\./);
  const sets = await app.state('async () => { const c = (await import(new URL("js/plans.js", document.baseURI).href)).closedNow("2026-12-28"); return [c.closed.size, c.doubt.size]; }'); assert.deepEqual(sets, [1, 1]);
});

run('a run reported closed before the season is used where nothing else is near, with a note', { at: '2026-12-28T08:00:00Z', here: SELVA, status: { Items: [...[...Array(250).keys()].map((n) => ({ Id: `urn:odhactivitypoi:dss:lift:0_${n}`, IsOpen: true, Active: true, LastChange: '2026-12-28T06:00:00Z' })), { Id: 'urn:odhactivitypoi:dss:slope:6_1762759405', IsOpen: false, Active: true, LastChange: '2026-11-24T16:23:00Z' }] } }, async (app, p) => {
  await app.open(); await app.state('async () => { const { status } = await import(new URL("js/plans.js", document.baseURI).href); await status.refresh(true); }');
  const sets = await app.state('async () => { const c = (await import(new URL("js/plans.js", document.baseURI).href)).closedNow("2026-12-28"); return [c.closedPistes.size, c.doubtPistes.size]; }'); assert.equal(sets[0], 0); assert.ok(sets[1] >= 1);
  const tour = await app.state('async () => { const m = await import(new URL("js/plans.js", document.baseURI).href), { S } = await import(new URL("js/core.js", document.baseURI).href), { planSellaronda } = await import(new URL("js/plan.js", document.baseURI).href), { findHomes } = await import(new URL("js/tour.js", document.baseURI).href), h = findHomes(S.index).find((x) => x.n === "Corvara").i; return ["cw", "ccw"].map((d) => planSellaronda(S.net, S.adj, d, h, h, { ...m.options("2026-12-28", 540), max: 2 }).ok); }'); assert.deepEqual(tour, [true, true]);
  await p.click('#btnSearch'); await p.fill('#q', '4 pordoi'); await p.waitForTimeout(150); await p.locator('#results button', { hasText: 'Pordoi' }).filter({ hasText: /Piste|Arabba/ }).first().click(); assert.match(await text(p, '#pisteStatus'), /Perhaps closed: old report.*Reported closed on .*24.*, no news since\./);
});

const OPENS = (slopes) => ({ Items: [...[...Array(250).keys()].map((n) => ({ Id: `urn:odhactivitypoi:dss:lift:0_${n}`, IsOpen: true, Active: true, LastChange: '2026-12-28T06:00:00Z' })), ...slopes.map(([id, open]) => ({ Id: `urn:odhactivitypoi:dss:slope:${id}`, IsOpen: open, Active: true, LastChange: '2026-12-28T06:00:00Z' }))] });
run('runs only drawn, not patrolled, often shut, or with two records say so on their page', { locale: 'it-IT', here: SELVA, status: OPENS([['1_215922', true], ['6_215771', true], ['6_215772', false]]) }, async (app, p) => {
  await app.open(); await app.state('async () => { const { status } = await import(new URL("js/plans.js", document.baseURI).href); await status.refresh(true); }');
  const page = async (key, value) => { await app.state('async (S, [key, value]) => { const g = await import(new URL("js/pages.js", document.baseURI).href), r = S.net.pistes.find((p) => (value ? p[key] === value : p[key])); g.showItem(S.index.find((i) => i.type === "piste" && i.id === r.id) || { type: "piste", id: r.id, kind: "piste", p: S.net.edges[r.edges[0]].line[0], name: r.name || r.ref }); }', [key, value]); return text(p, '#sheet .body'); };
  assert.match(await page('drawn'), /Solo disegnata sulla mappa/); assert.ok(!await p.$('#goHere'));
  assert.match(await page('uncontrolled'), /Collegamento non controllato/); assert.ok(await p.$('#goHere'));
  assert.match(await page('official', '7_1764755370'), /Spesso chiusa: le indicazioni la usano solo se oggi risulta aperta/);
  const open = await page('official', '1_215922'); assert.match(open, /Segnalata aperta|Segnalato aperto/); assert.ok(!/Spesso chiusa/.test(open));
  assert.match(await page('official2'), /sconosciut|Nessun/i); // its two records disagree
  // the link is only a short part of the step it lies in, and the step says so all the same
  assert.ok(await app.state(`async (S) => { const at = (f) => import(new URL("js/" + f, document.baseURI).href), { planRoute } = await at("plan.js"), { stepText } = await at("words.js"), L = (n) => S.index.find((i) => i.type === "lift" && i.name.startsWith(n));
    const r = planRoute(S.net, S.adj, L("Duca d'Aosta - Forcella"), S.index.find((i) => i.type === "town" && /Falzarego/.test(i.name)) || L("Falzarego"), { max: 3, date: "2026-12-28", min: 600 }); if (!r.ok) return false;
    const bare = r.steps.filter((s) => s.legs.some((l) => l.e && S.net.pistes[l.e.piste].uncontrolled)); return bare.length > 0 && bare.every((s) => /in parte non controllato/.test(stepText(s).sub)); }`));
  const sets = await app.state('async (S) => { const c = (await import(new URL("js/plans.js", document.baseURI).href)).closedNow("2026-12-28"); return S.net.pistes.filter((p) => p.onlyOpen).map((p) => [p.official, c.openPistes.has(p.id)]); }'); assert.deepEqual(Object.fromEntries(sets), { '1_215922': true, '1_76378592': false, '7_1764755370': false });
});

for (const open of [true, false]) run(`a way home over a run that is often shut: asked before anybody is alarmed (${open ? 'open' : 'shut'})`, { at: '2026-12-28T13:00:00Z', here: { lon: 12.4115, lat: 46.6473 }, status: OPENS([['7_1764755370', open]]) }, async (app, p) => {
  await app.open(); const top = await app.state('(S) => { const n = S.net.nodes[S.net.lifts.find((l) => l.name === "Kreuzberg" && l.area === "dreizinnen").b]; return { lon: n.lon, lat: n.lat, accuracy: 6 }; }');
  await p.evaluate(() => { window.__alarms = []; new MutationObserver(() => { const x = document.getElementById('notes')?.textContent || ''; if (/No lift connection home/.test(x)) window.__alarms.push(x); }).observe(document.body, { childList: true, subtree: true }); window.__here = null; });
  await p.evaluate((f) => { window.__here = f; }, top); await app.home('Sesto'); await app.state('async () => { const g = await import(new URL("js/gps.js", document.baseURI).href); g.startGps(true); }');
  const info = await app.until(() => app.state('(S) => S.homeInfo && { ok: S.homeInfo.ok, reason: S.homeInfo.reason }'), Boolean); assert.equal(info.ok, open, JSON.stringify(info));
  if (open) assert.deepEqual(await p.evaluate(() => window.__alarms), []); else assert.ok(await app.until(() => p.evaluate(() => window.__alarms.length > 0), Boolean));
});

run('the hours of the day come from the official source; without it the stored ones stay', { at: '2027-01-15T09:00:00Z', here: SELVA, status: { Items: [...Array(250).keys()].map((n) => ({ Id: `urn:odhactivitypoi:dss:lift:0_${n}`, IsOpen: true, Active: true, LastChange: '2027-01-15T06:00:00Z' })).concat([{ Id: 'urn:odhactivitypoi:dss:lift:4_408', IsOpen: true, Active: true, LastChange: '2027-01-15T06:00:00Z', OperationSchedule: [{ Start: '2026-12-03T00:00:00', Stop: '2027-04-04T00:00:00', OperationScheduleTime: [{ Start: '09:15:00', End: '15:40:00' }] }] }]) } }, async (app, p) => {
  await app.open(); const open = async (q, n) => { await p.click('#tabLifts'); await p.waitForSelector('#statusTimes'); await p.fill('#liftQ', q); await p.locator('#liftList button', { hasText: n }).click(); await p.waitForSelector('#liftStatus'); return text(p, '#sheet'); };
  const one = await open('comici', '(51)'); assert.match(one, /09:15–\u2060?15:40/); assert.match(one, /Published hours/); assert.doesNotMatch(one, /Hours of/); assert.match(one, /Reported open/);
  await p.click('#btnClose'); const two = await open('comici', '(52)'); assert.match(two, /09:00–\u2060?16:30/); assert.match(two, /Hours of \d{1,2} [A-Z][a-z]{2}/);
  await p.click('#btnClose'); await app.plan('Selva', 'Corvara'); const way = await text(p, '#sheet .body'); assert.match(way, /signs and closures come first/); assert.doesNotMatch(way, /Lift status not checked/); // no hours in the answer: the stored ones
});
