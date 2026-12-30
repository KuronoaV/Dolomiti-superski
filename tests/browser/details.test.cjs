// What testers found in the night of 29 December: small things that happen on an ordinary day, each done as somebody would do it.
const test = require('node:test'), assert = require('node:assert/strict'), { launch } = require('./helpers.cjs');
const T = { timeout: 120000 }, SELVA = { lon: 11.7601, lat: 46.5553 }, ARABBA = { lon: 11.8738, lat: 46.4983 }, MILAN = { lon: 9.19, lat: 45.4642 }, prefs = { intro: 1, max: 2 }, at = '2026-12-28T09:00:00Z';
const with_ = async (opts, job) => { const app = await launch({ at, prefs, ...opts }); try { await job(app, app.page); assert.deepEqual(app.errors.filter((e) => !opts.expect?.test(e)), []); } finally { await app.close(); } };
const rec = (id, open, changed = '2026-12-28T08:30:00Z') => ({ Id: `urn:odhactivitypoi:dss:lift:${id}`, IsOpen: open, LastChange: changed, Active: true });
/** The answer of the open data service: every lift open but these. */
const feed = (closed = []) => { const ids = [...new Set(JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../../docs/data/ski.json'))).lifts.map((l) => l.off).filter(Boolean))]; return { Items: ids.map((id) => rec(id, !closed.includes(id))) }; };
const show = (app, name) => app.state('async (S, n) => { const g = await import(new URL("js/pages.js", document.baseURI).href), i = S.index.find((x) => x.name === n || (x.alt || []).includes(n)); g.showItem(i); }', name);
const guide = (app) => app.state('(S) => S.nav && ({ to: S.nav.to.name, route: S.nav.route === S.route, goal: S.routeTo?.name, blind: S.nav.blind, step: S.nav.step, lifts: S.nav.route.steps.filter((s) => s.k === "lift").map((s) => S.net.lifts[s.lift].name) })');
const share = (sel) => { const e = document.querySelector(sel), r = e?.getBoundingClientRect(); return r ? r.height : 0; };
/** Share of the points of the route that lie in the free part of the map. */
const seen = (app) => app.state('async (S) => { const { room } = await import(new URL("js/sheet.js", document.baseURI).href), r = room(), all = S.route.legs.flatMap((l) => l.line || []), w = innerWidth, h = innerHeight; return all.filter((c) => { const q = S.map.map.project(c); return q.x > r.left - 30 && q.x < w - 20 && q.y > r.top - 24 && q.y < h - r.bottom + 24; }).length / all.length; }');

test.describe('details', { concurrency: Number(process.env.TABS) || 3 }, () => {
  test('looking at another way during the guidance changes nothing until it is started', T, () => with_({ here: SELVA }, async (app, p) => {
    await app.open(); await app.plan(null, 'Corvara'); await app.start(); const before = await guide(app); assert.match(before.to, /Corvara/);
    await show(app, 'Rifugio Emilio Comici'); await p.click('#goHere'); await p.waitForSelector('#startNav'); assert.match(await p.textContent('#sheetTitle'), /Comici/); assert.equal((await guide(app)).route, false);
    await p.click('#btnClose'); const after = await guide(app); assert.deepEqual([after.to, after.goal, after.route], [before.to, before.to, true]); assert.deepEqual(after.lifts, before.lifts);
    // a new way from here still leads to Corvara, also while the other one is being looked at
    await show(app, 'Rifugio Emilio Comici'); await p.click('#goHere'); await p.waitForSelector('#startNav'); await app.state('async (S) => { const n = await import(new URL("js/nav.js", document.baseURI).href); S.nav.tried = 0; await n.reroute(false); }');
    assert.match((await guide(app)).to, /Corvara/); assert.match(await p.textContent('#sheetTitle'), /Comici/); await p.click('#btnClose'); const end = await guide(app); assert.deepEqual([end.to, end.goal, end.route], [before.to, before.to, true]);
  }));
  test('started without a position, another place opened meanwhile: the first position begins the guidance all the same', T, () => with_({}, async (app, p) => {
    await app.open(); await app.plan('Ciampinoi', 'Corvara'); await app.start(); assert.equal((await guide(app)).blind, true); await show(app, 'Rifugio Emilio Comici'); await p.click('#fromHere'); await p.click('#btnClose');
    const t0 = await p.evaluate(() => Date.now()); await app.run([1, 2, 3, 4].map((i) => ({ time: t0 + i * 1000, ...SELVA, accuracy: 8 })), 1); await p.waitForTimeout(1500); await app.run([6, 7, 8].map((i) => ({ time: t0 + i * 1000, ...SELVA, accuracy: 8 })), 1);
    const g = await guide(app); assert.match(g.to, /Corvara/); assert.ok(!g.blind); assert.doesNotMatch(await p.textContent('#navCard'), /Waiting|No route/);
  }));
  test('whoever has left the form is not pulled back, least of all from the emergency page', T, () => with_({}, async (app, p) => {
    await app.open(); await p.click('#tabRoute'); await app.pick('#to', 'corvara'); await p.click('#find'); await p.waitForTimeout(150); await p.click('#btnClose'); await p.click('#tabSos'); await p.evaluate((h) => window.__fix(h), SELVA); await p.waitForTimeout(4500);
    assert.ok(await p.isVisible('#call112')); assert.equal(await p.isVisible('#startNav'), false);
  }));
  test('a chosen time counts until it is over; tomorrow begins at nine', T, () => with_({ here: SELVA }, async (app, p) => {
    await app.open(); await p.click('#tabRoute'); await p.fill('#time', '10:30'); assert.equal(await app.state('(S) => S.when.min'), 630); await p.click('#btnClose'); await p.evaluate(() => window.__clock(Date.parse('2026-12-28T12:00:00Z')));
    await p.click('#tabRoute'); assert.equal(await p.inputValue('#day'), 'now'); assert.equal(await p.inputValue('#time'), '13:00'); await p.selectOption('#day', { index: 2 }); assert.equal(await p.inputValue('#time'), '09:00');
  }));
  test('after an arrival that ended by itself the next way still starts', T, () => with_({ here: SELVA }, async (app, p) => {
    await app.open(); await app.plan(null, 'Corvara'); await app.start(); await app.state('(S) => { S.nav.done = { p: [S.pos.lon, S.pos.lat], at: Date.now() }; }'); await show(app, 'Rifugio Emilio Comici'); await p.click('#goHere'); await p.waitForSelector('#startNav');
    const t0 = await p.evaluate(() => Date.now()); await app.run([{ time: t0 + 9000, lon: SELVA.lon + 0.004, lat: SELVA.lat, accuracy: 8 }]); assert.equal(await app.state('(S) => S.nav'), null); assert.match(await p.textContent('#sheetTitle'), /Comici/); await p.click('#startNav'); await p.waitForSelector('#navCard'); assert.match((await guide(app)).to, /Comici/);
  }));
  test('the page of a lift asks for its status by itself, and closed lifts are known from the start', T, () => with_({ status: feed(['4_395']), here: null }, async (app, p) => {
    await app.open(); await app.until(() => app.state('async (S) => { const { closedNow } = await import(new URL("js/plans.js", document.baseURI).href); return [...closedNow("2026-12-28").closed].map((i) => S.net.lifts[i].name); }'), (x) => x.length > 0); await show(app, 'Ciampinoi');
    await p.waitForFunction(() => /Reported closed/.test(document.getElementById('liftStatus').textContent)); await p.evaluate(() => window.__clock(Date.parse('2026-12-28T09:20:00Z'))); await p.click('#btnClose'); await show(app, 'Ciampinoi'); await p.waitForFunction(() => /Reported closed/.test(document.getElementById('liftStatus').textContent));
  }));
  test('at night the status page does not call lifts open that are outside their hours', T, () => with_({ status: feed(), at: '2026-12-28T20:00:00Z' }, async (app, p) => {
    await app.open(); await p.click('#tabLifts'); await p.waitForSelector('#statusTimes'); assert.match(await p.textContent('#statusTimes'), /outside their hours/); assert.equal(await p.isVisible('#statusTimes .big'), false);
  }));
  test('an area is found by its name and by a tap on it; no single lift opens from far away', T, () => with_({ height: 720 }, async (app, p) => {
    await app.open(); await p.click('#btnSearch'); await p.fill('#q', 'alta badia'); await p.click('[data-area=badia]'); await p.waitForTimeout(1200); const c = await app.state('(S) => S.map.center()'); assert.ok(Math.abs(c[0] - 11.9) < 0.1 && Math.abs(c[1] - 46.57) < 0.08, String(c)); assert.equal(await p.isVisible('#sheet'), false);
    const tap = await app.state('async (S) => { const m = S.map.map; m.jumpTo({ center: [11.85, 46.52], zoom: 9 }); await new Promise((r) => m.once("idle", r)); const at = m.queryRenderedFeatures({ layers: ["region-name"] }).map((f) => [f.properties.id, m.project(S.net.regions.find((r) => r.id === f.properties.id).at)]).find(([, q]) => q.y > 140 && q.y < 480 && q.x > 80 && q.x < 300); return at && [at[0], at[1].x, at[1].y]; }'); assert.ok(tap);
    await p.touchscreen.tap(tap[1], tap[2]); await p.waitForTimeout(1300); assert.equal(await p.isVisible('#sheet'), false, 'no page of a lift'); const [z, at, mid] = await app.state('(S, id) => { const l = S.net.lifts.filter((x) => x.area === id).map((x) => x.line[0]), m = (k) => l.map((q) => q[k]).sort((a, b) => a - b)[l.length >> 1]; return [S.map.map.getZoom(), S.map.center(), [m(0), m(1)]]; }', tap[0]); assert.ok(z > 9.3, String(z)); assert.ok(Math.hypot(at[0] - mid[0], at[1] - mid[1]) < 0.12, 'on that area');
  }));
  test('where the day ends: the tick comes at once, also from the search, and goes with a second tap', T, () => with_({}, async (app, p) => {
    await app.open(); await p.click('#btnSearch'); await p.fill('#q', 'arabba'); await p.click('#results li:first-child button'); const tile = p.locator('.tiles button', { hasText: 'Where I finish' }), icon = () => tile.locator('svg').innerHTML(), house = await icon(); await tile.click(); assert.notEqual(await icon(), house); assert.match(await app.state('(S) => S.home.n'), /Arabba/); await tile.click(); assert.equal(await icon(), house); assert.equal(await app.state('(S) => S.home'), null);
  }));
  for (const [w, h] of [[375, 667], [393, 852]]) test(`closing the page of the route shows the whole way at ${w} x ${h}`, T, () => with_({ width: w, height: h, here: SELVA }, async (app, p) => {
    await app.open(); await app.home('Selva'); await app.plan(null, 'Arabba'); await p.waitForTimeout(900); assert.ok(await app.until(() => seen(app), (x) => x > 0.95, 6000) > 0.95, 'with the page open'); await p.click('#btnClose'); assert.ok(await app.until(() => seen(app), (x) => x > 0.95, 6000) > 0.95, 'after closing it');
  }));
  test('at home, far from the pistes: one calm sentence, the button chooses the start, lists begin at the map', T, () => with_({ here: MILAN }, async (app, p) => {
    await app.open(); await p.click('#tabRoute'); await app.pick('#to', 'arabba'); await p.click('#find'); await p.waitForSelector('#noRoute'); assert.match(await p.textContent('#noRoute'), /far from the pistes: choose a start/); assert.ok(!(await p.getAttribute('#noRoute', 'class')).includes('late')); assert.equal(await p.isVisible('#toast'), false);
    await p.click('#find'); await p.fill('#q', 'selva'); await p.click('#results li:first-child button'); await p.click('#find'); await p.waitForSelector('#startNav'); await p.click('#btnClose');
    // "Start" at home keeps the plan and says why it cannot begin here
    await p.click('#backroute'); await p.click('#startNav'); await p.waitForSelector('#startFail'); assert.equal(await app.state('(S) => S.nav'), null); assert.ok(await app.state('(S) => S.route.ok')); await p.click('#btnClose');
    await p.click('#tabEat'); await p.waitForSelector('#eatList li'); assert.doesNotMatch(await p.textContent('#eatList li:first-child .r'), /\d{3} km/); await p.click('#btnClose'); await p.click('#tabSr'); await p.click('#home'); await p.click('[data-home=Corvara]'); await p.click('#find'); await p.waitForSelector('#startNav'); assert.match(await p.textContent('#sheetTitle'), /Sellaronda/);
  }));
  test('started at home before the position is known: the plan comes back with the reason', T, () => with_({}, async (app, p) => {
    await app.open(); await app.plan('Selva', 'Arabba'); await app.start(); const t0 = await p.evaluate(() => Date.now()); await app.run([1, 2].map((i) => ({ time: t0 + i * 1000, ...MILAN, accuracy: 20 })), 1); await p.waitForSelector('#startFail'); assert.equal(await app.state('(S) => S.nav'), null); assert.match(await p.textContent('#sheetTitle'), /Arabba/); await p.click('#btnClose'); assert.equal(await p.isVisible('#resume'), false);
  }));
  test('on foot to the first lift: both ends of the walk are in the picture, with dots between them', T, () => with_({ here: { lon: 11.7601, lat: 46.5575 }, width: 390, height: 664 }, async (app, p) => {
    await app.open(); await app.plan(null, 'Corvara'); const walk = await app.state('(S) => S.route.steps[0].k === "reach" && S.route.steps[1].line[0]'); assert.ok(walk, 'begins on foot'); await app.start(); const t0 = await p.evaluate(() => Date.now()); await app.run([1, 2, 3].map((i) => ({ time: t0 + i * 1000, lon: 11.7601, lat: 46.5575, accuracy: 8 })), 1); await p.waitForTimeout(1500);
    const [me, goal, dots] = await app.state('async (S, w) => { const { room } = await import(new URL("js/sheet.js", document.baseURI).href), r = room(), inside = (c) => { const q = S.map.map.project(c); return q.x > 0 && q.x < innerWidth && q.y > r.top - 26 && q.y < innerHeight - r.bottom + 24; }; return [inside([S.pos.lon, S.pos.lat]), inside(w), S.map.map.getSource("walk")._data?.features?.length ?? (await S.map.map.getSource("walk").getData()).features.length]; }', walk); assert.ok(me && goal, `${me} ${goal}`); assert.equal(dots, 1);
  }));
  test('forgotten in the evening, the guidance and the light of the screen go off', T, () => with_({ here: SELVA, init: 'window.__locks = 0; Object.defineProperty(navigator, "wakeLock", { value: { request: async () => { window.__locks++; return { release: async () => { window.__locks--; }, addEventListener() {} }; } } });' }, async (app, p) => {
    await app.open(); await app.plan(null, 'Corvara'); await app.start(); await p.waitForFunction(() => window.__locks > 0); for (const t of ['17:00', '17:20', '17:40', '18:10']) { await p.evaluate((x) => window.__clock(Date.parse(`2026-12-28T${x}:00+01:00`)), t); await p.waitForTimeout(5400); }
    assert.equal(await app.state('(S) => S.nav'), null); assert.ok(await app.until(() => p.evaluate(() => window.__locks), (x) => x === 0, 6000) === 0);
    // the tracker behind the dark screen ends at five as well
    await p.evaluate(() => window.__clock(Date.parse('2026-12-28T16:55:00+01:00'))); await p.evaluate((h) => window.__fix(h), SELVA); await p.click('#btnTrack'); await p.click('#trkPocket'); await p.waitForFunction(() => window.__locks > 0); await p.evaluate(() => window.__clock(Date.parse('2026-12-28T17:01:00+01:00'))); await p.waitForTimeout(5600); assert.deepEqual(await app.state('(S) => [S.track, S.gps]'), [null, 'off']); assert.equal(await p.evaluate(() => window.__locks), 0);
  }));
  test('a name is found among the places to eat whatever kind was tapped before', T, () => with_({}, async (app, p) => {
    await app.open(); await p.click('#tabEat'); await p.click('#eatKind [data-value=pizzeria]'); await p.fill('#eatQ', 'comici'); await p.waitForFunction(() => /Comici/.test(document.getElementById('eatList').textContent));
  }));
  test('the small iPhone: the calm note is one sentence, and leaves the map to the place that was chosen', T, () => with_({ width: 375, height: 667, here: ARABBA, locale: 'it-IT' }, async (app, p) => {
    await app.open(); await app.home('Selva'); await p.click('#btnGps'); await p.waitForSelector('#notes .note.ok'); assert.ok(await p.evaluate(share, '#notes .note.ok') < 100); assert.equal(await p.locator('#notes .note.ok small').count(), 0, 'one sentence'); await show(app, 'Porta Vescovo'); assert.equal(await p.isVisible('#notes .note.ok'), false);
  }));
  test('the first tap before the data have come: the download is offered as soon as it can be', T, () => with_({ worker: true, prefs: null, init: 'Object.defineProperty(navigator, "standalone", { value: true });' }, async (app, p) => {
    let go; const wait = new Promise((ok) => { go = ok; }); await app.context.route('**/files.json*', async (r) => { await wait; await r.continue().catch(() => {}); }); await p.goto(app.srv.url); await p.click('#introOk'); go(); await p.waitForSelector('#download'); assert.match(await p.textContent('#sheet footer'), /Go to the map/);
  }));
  test('nothing loads: the name, and after a while a way out', T, async () => {
    const app = await launch({ at }); try { await app.context.route('**/js/voice.js*', (r) => r.abort()); await app.page.goto(app.srv.url); assert.match(await app.page.textContent('#boot'), /Dolomiti Ski Map/); assert.equal(await app.page.isVisible('#boot a'), false); await app.page.waitForSelector('#boot a:visible', { timeout: 20000 }); assert.equal(await app.page.getAttribute('#boot a + a', 'href'), 'tel:112'); await app.context.unroute('**/js/voice.js*'); await app.page.click('#boot a'); await app.page.waitForSelector('#introOk', { timeout: 30000 }).catch(async (e) => { console.log(app.page.url(), await app.page.textContent('body'), app.errors, app.requests.slice(-8)); throw e; }); assert.equal(await app.page.isVisible('#boot'), false); } finally { await app.close(); }
  });
  test('the installed app: one tap on the note fetches the map; without a signal it says so and goes on by itself', T, () => with_({ worker: true, expect: /Load failed|Dolomiti-superski\/data\//, init: 'Object.defineProperty(navigator, "standalone", { value: true });' }, async (app, p) => {
    await app.open(); await p.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 60000 }); app.srv.state.down = true; await app.state('(S) => S.map.map.jumpTo({ center: [12.13, 46.54], zoom: 12.6 })'); await p.waitForSelector('#notes .caution', { timeout: 30000 }); await p.click('#notes .caution');
    await p.waitForFunction(() => /No signal: it goes on by itself/.test(document.getElementById('notes').textContent), null, { timeout: 30000 }); app.srv.state.down = false; await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForFunction(() => !/No signal/.test(document.getElementById('notes').textContent)); assert.ok(await app.until(() => app.state('async () => (await import(new URL("js/pages.js", document.baseURI).href)).offline.map.state'), (x) => x === 'ready', 60000) === 'ready');
  }));
  test('the signal comes back: the missing pieces of the map are fetched and the note goes', T, () => with_({}, async (app, p) => {
    await app.open(); await p.waitForTimeout(1500); let cut = true; await app.context.route('**/data/**', (r) => (cut ? r.abort() : r.continue())); await app.state('(S) => S.map.map.jumpTo({ center: [12.13, 46.54], zoom: 13 })'); await p.waitForFunction(() => /not saved|not on the phone/.test(document.getElementById('notes').textContent), null, { timeout: 30000 });
    cut = false; await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForFunction(() => !/not saved|not on the phone/.test(document.getElementById('notes').textContent)); assert.ok(await app.until(() => app.state('(S) => S.map.map.areTilesLoaded()'), Boolean, 20000)); assert.doesNotMatch(await p.textContent('#notes'), /not saved|not on the phone/);
  }));
});
