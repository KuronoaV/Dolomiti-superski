// What testers found in the night of 29 December: small things that happen on an ordinary day, each done as somebody would do it.
const test = require('node:test'), assert = require('node:assert/strict'), { launch } = require('./helpers.cjs');
const T = { timeout: 120000 }, SELVA = { lon: 11.7601, lat: 46.5553 }, ARABBA = { lon: 11.8738, lat: 46.4983 }, MILAN = { lon: 9.19, lat: 45.4642 }, prefs = { intro: 1, max: 2 }, at = '2026-12-28T09:00:00Z';
const with_ = async (opts, job) => { const app = await launch({ at, prefs, ...opts }); try { await job(app, app.page); assert.deepEqual(app.errors.filter((e) => !opts.expect?.test(e)), []); } finally { await app.close(); } };
const rec = (id, open, changed = '2026-12-28T08:30:00Z') => ({ Id: `urn:odhactivitypoi:dss:lift:${id}`, IsOpen: open, LastChange: changed, Active: true });
/** The answer of the open data service: every lift open but these. */
const feed = (closed = []) => { const ids = [...new Set(JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../../docs/data/ski.json'))).lifts.map((l) => l.off).filter(Boolean))]; return { Items: ids.map((id) => rec(id, !closed.includes(id))) }; };
const show = (app, name, type) => app.state('async (S, [n, type]) => { const g = await import(new URL("js/pages.js", document.baseURI).href), i = S.index.find((x) => (!type || x.type === type) && (x.name === n || (x.alt || []).includes(n))); g.showItem(i); }', [name, type || null]);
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
  /** The map stands still: a slow computer needs longer for the flight than a phone. */
  const settled = (app) => app.until(() => app.state('(S) => !S.map.map.isMoving()'), Boolean);
  test('an area is found by its name and by a tap on it; no single lift opens from far away', T, () => with_({ height: 720 }, async (app, p) => {
    await app.open(); await p.click('#btnSearch'); await p.fill('#q', 'alta badia'); await p.click('[data-area=badia]'); const near = (c) => Math.abs(c[0] - 11.9) < 0.1 && Math.abs(c[1] - 46.57) < 0.08, c = await app.until(() => app.state('(S) => S.map.center()'), near); assert.ok(near(c), String(c)); await settled(app); assert.equal(await p.isVisible('#sheet'), false);
    const tap = await app.state('async (S) => { const m = S.map.map; m.jumpTo({ center: [11.85, 46.52], zoom: 9 }); await new Promise((r) => m.once("idle", r)); const at = m.queryRenderedFeatures({ layers: ["region-name"] }).map((f) => [f.properties.id, m.project(S.net.regions.find((r) => r.id === f.properties.id).at)]).find(([, q]) => q.y > 140 && q.y < 480 && q.x > 80 && q.x < 300); return at && [at[0], at[1].x, at[1].y]; }'); assert.ok(tap);
    await p.touchscreen.tap(tap[1], tap[2]); await app.until(() => app.state('(S) => S.map.map.getZoom()'), (z) => z > 9.3); await settled(app); assert.equal(await p.isVisible('#sheet'), false, 'no page of a lift'); const [z, at, mid] = await app.state('(S, id) => { const l = S.net.lifts.filter((x) => x.area === id).map((x) => x.line[0]), m = (k) => l.map((q) => q[k]).sort((a, b) => a - b)[l.length >> 1]; return [S.map.map.getZoom(), S.map.center(), [m(0), m(1)]]; }', tap[0]); assert.ok(z > 9.3, String(z)); assert.ok(Math.hypot(at[0] - mid[0], at[1] - mid[1]) < 0.12, 'on that area');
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
    await app.open(); await app.plan(null, 'Corvara'); const walk = await app.state('(S) => S.route.steps[0].k === "reach" && S.route.steps[1].line[0]'); assert.ok(walk, 'begins on foot'); await app.start(); const t0 = await p.evaluate(() => Date.now()); await app.run([1, 2, 3].map((i) => ({ time: t0 + i * 1000, lon: 11.7601, lat: 46.5575, accuracy: 8 })), 1); const look = () => app.state('async (S, w) => { const { room } = await import(new URL("js/sheet.js", document.baseURI).href), r = room(), inside = (c) => { const q = S.map.map.project(c); return q.x > 0 && q.x < innerWidth && q.y > r.top - 26 && q.y < innerHeight - r.bottom + 24; }; return [inside([S.pos.lon, S.pos.lat]), inside(w), S.map.map.getSource("walk")._data?.features?.length ?? (await S.map.map.getSource("walk").getData()).features.length]; }', walk), [me, goal, dots] = await app.until(look, (x) => x[0] && x[1] && x[2] === 1); assert.ok(me && goal, `${me} ${goal}`); assert.equal(dots, 1);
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
  /** The line is cut in the middle of the scripts, as in a tunnel: the server drops one of them. */
  const torn = async (opts = {}) => { let cut = true; const app = await launch({ at, ...opts, extra: (req, res, u) => { if (!cut || !u.pathname.endsWith('/js/voice.js')) return false; req.socket.destroy(); return true; } }); app.mend = () => { cut = false; }; return app; };
  test('nothing loads: the name, and after a while a way out', T, async () => {
    const app = await torn(), p = app.page; try { await p.goto(app.srv.url); assert.match(await p.textContent('#boot'), /Dolomiti Ski Map/); assert.equal(await p.isVisible('#boot a'), false); await p.waitForSelector('#boot a:visible', { timeout: 20000 }); assert.equal(await p.getAttribute('#boot a + a', 'href'), 'tel:112'); app.mend(); await p.click('#boot a'); await p.waitForSelector('#introOk'); assert.equal(await p.locator('#boot').count(), 0); } finally { await app.close(); }
  });
  test('the installed app: one tap on the note fetches the map; without a signal it says so and goes on by itself', T, () => with_({ worker: true, expect: /Load failed|Dolomiti-superski\/data\//, init: 'Object.defineProperty(navigator, "standalone", { value: true });' }, async (app, p) => {
    await app.open(); await p.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 60000 }); app.srv.state.down = true; await app.state('(S) => S.map.map.jumpTo({ center: [12.13, 46.54], zoom: 12.6 })'); await p.waitForSelector('#notes .caution', { timeout: 30000 }); await p.click('#notes .caution');
    await p.waitForFunction(() => /No signal: it goes on by itself/.test(document.getElementById('notes').textContent), null, { timeout: 30000 }); app.srv.state.down = false; await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForFunction(() => !/No signal/.test(document.getElementById('notes').textContent)); assert.ok(await app.until(() => app.state('async () => (await import(new URL("js/pages.js", document.baseURI).href)).offline.map.state'), (x) => x === 'ready', 60000) === 'ready');
  }));
  test('the signal comes back: the missing pieces of the map are fetched and the note goes', T, () => with_({}, async (app, p) => {
    await app.open(); await p.waitForTimeout(1500); let cut = true; await app.context.route('**/data/**', (r) => (cut ? r.abort() : r.continue())); await app.state('(S) => S.map.map.jumpTo({ center: [12.13, 46.54], zoom: 13 })'); await p.waitForFunction(() => /not saved|not on the phone/.test(document.getElementById('notes').textContent), null, { timeout: 30000 });
    cut = false; await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForFunction(() => !/not saved|not on the phone/.test(document.getElementById('notes').textContent)); assert.ok(await app.until(() => app.state('(S) => S.map.map.areTilesLoaded()'), Boolean, 20000)); assert.doesNotMatch(await p.textContent('#notes'), /not saved|not on the phone/);
  }));
  // ---- what six reviewers found in the first corrections
  test('a run above the limit is said as such, and only for somebody who stands on it', T, () => with_({ here: { lon: 11.89115, lat: 46.59246 }, prefs: { intro: 1, max: 1 } }, async (app, p) => {
    await app.open(); await app.plan(null, 'Badia'); assert.match(await p.textContent('#overLimit'), /already on this run.*above your limit/); assert.match(await p.textContent('#steps li:first-child'), /Red piste Sponata.*above your limit/); await p.click('#btnClose');
    await p.evaluate(() => window.__fix({ lon: 11.861, lat: 46.5 })); await p.click('#dropRoute').catch(() => {}); await app.plan(null, 'Arabba'); assert.equal(await p.locator('#overLimit').count(), 0); assert.doesNotMatch(await p.textContent('#steps'), /Black piste|above your limit/);
  }));
  test('late in the afternoon the phone comes out of the pocket: the guidance is still there', T, () => with_({ here: SELVA, at: '2026-12-28T15:00:00Z' }, async (app, p) => {
    await app.open(); await p.click('#btnGps'); await app.state('async (S) => { const l = S.net.lifts.find((x) => x.name === "Dantercëpies II"), q = l.line.at(-1); window.__fix({ lon: q[0], lat: q[1] }); }'); await app.plan(null, 'Selva'); await app.start(); await p.evaluate(() => window.__clock(Date.parse('2026-12-28T16:40:00Z'))); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(5600); assert.ok(await app.state('(S) => !!S.nav'));
    // but not the next morning
    await p.evaluate(() => window.__clock(Date.parse('2026-12-29T07:30:00Z'))); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(5600); assert.equal(await app.state('(S) => S.nav'), null); assert.equal(await p.locator('#resume').count(), 0, 'nothing of yesterday is asked');
  }));
  test('half past four: the lifts that still run are counted and found', T, () => with_({ status: feed(), at: '2026-12-28T15:31:00Z' }, async (app, p) => {
    await app.open(); await p.click('#tabLifts'); await p.waitForSelector('#statusTimes .big'); const n = +await p.textContent('#statusTimes .big'); assert.ok(n > 5 && n < 200, String(n)); await p.click('#liftState [data-value=open]'); assert.doesNotMatch(await p.textContent('#liftList'), /Outside operating hours/);
  }));
  test('of a run in several parts the closed one counts, and a link that nobody checks is said', T, () => with_({ status: { Items: [...feed().Items, { ...rec('10_215946', true), Id: 'urn:odhactivitypoi:dss:slope:10_215946' }, { ...rec('10_215945', false), Id: 'urn:odhactivitypoi:dss:slope:10_215945' }] } }, async (app, p) => {
    await app.open(); await show(app, 'Filler', 'piste'); await p.waitForFunction(() => /Reported closed/.test(document.getElementById('pisteStatus')?.textContent)); await p.click('#btnClose'); await show(app, 'Raccordo Piè Tofana', 'piste'); assert.ok(await p.isVisible('#uncontrolled'));
  }));
  test('the time that was set stays for tomorrow, and in the evening today can be chosen', T, () => with_({ at: '2026-12-28T12:00:00Z' }, async (app, p) => {
    await app.open(); await p.click('#tabRoute'); await p.fill('#time', '08:30'); await p.selectOption('#day', { index: 2 }); assert.equal(await p.inputValue('#time'), '08:30'); await p.click('#btnClose'); await p.evaluate(() => window.__clock(Date.parse('2026-12-28T16:10:00Z'))); await app.state('(S) => { S.when = null; }');
    await p.click('#tabRoute'); assert.equal(await p.inputValue('#time'), '09:00'); await p.selectOption('#day', { index: 1 }); assert.equal(await p.inputValue('#time'), '17:10'); assert.equal(await p.inputValue('#day'), '2026-12-28');
  }));
  test('seen from far away a tap on a lift comes closer, and stays there', T, () => with_({ here: SELVA }, async (app, p) => {
    await app.open(); await p.click('#btnGps'); await p.waitForTimeout(1200); const at = await app.state('async (S) => { const m = S.map.map; m.jumpTo({ center: [11.95, 46.74], zoom: 9.4 }); await new Promise((r) => m.once("idle", r)); for (let y = 200; y < 560; y += 6) for (let x = 60; x < 320; x += 6) if (S.map.pick({ x, y })?.type === "closer") return [x, y]; }'); assert.ok(at);
    await p.touchscreen.tap(...at); await app.until(() => app.state('(S) => S.map.map.getZoom()'), (z) => z > 11); await settled(app); const c = await app.state('(S) => [...S.map.center(), S.map.map.getZoom()]'); assert.ok(c[2] > 11, String(c)); await p.evaluate((h) => { window.__fix({ ...h, lon: h.lon + 1e-4 }); }, SELVA); await p.waitForTimeout(1200); const d = await app.state('(S) => S.map.center()'); assert.ok(Math.abs(d[0] - c[0]) < 0.002, `${c} ${d}`);
  }));
  test('a line that hangs: said after a while, and the map is whole when the answer comes', T, () => with_({}, async (app, p) => {
    await app.context.route('**/data/basemap/**', async (r) => { await new Promise((ok) => setTimeout(ok, r.request().url().includes('again') ? 0 : app.quick ? 0 : 14000)); await r.continue().catch(() => {}); }); await p.goto(app.srv.url); await p.waitForFunction(() => /not saved/.test(document.getElementById('notes')?.textContent), null, { timeout: 40000 }); await app.ready(); app.quick = true; await p.evaluate(() => dispatchEvent(new Event('online')));
    assert.ok(await app.until(() => app.state('(S) => S.map.map.areTilesLoaded()'), Boolean, 30000)); await p.waitForFunction(() => !/not saved/.test(document.getElementById('notes').textContent));
  }));
  test('the page for an emergency stays when the signal comes back', T, async () => {
    const app = await launch({ at, prefs }), p = app.page; try {
      await app.context.route('**/data/ski.json*', (r) => r.abort()); await p.goto(app.srv.url); await p.waitForSelector('.note.late', { timeout: 30000 }); await p.click('#tabSos'); await app.context.unroute('**/data/ski.json*'); await p.evaluate(() => { window.same = 1; dispatchEvent(new Event('online')); }); await p.waitForTimeout(1500); assert.ok(await p.isVisible('#call112')); assert.equal(await p.evaluate(() => window.same), 1); await p.click('#btnClose'); await app.ready();
    } finally { await app.close(); }
  });
  test('"Try again" keeps the link of a friend', T, async () => {
    const app = await torn({ prefs }), p = app.page; try {
      await p.goto(`${app.srv.url}#p=46.55,11.78,${Date.parse(at) / 1000 - 60},Bruno`); await p.waitForSelector('#boot a:visible', { timeout: 20000 }); app.mend(); await p.click('#boot a'); await p.waitForFunction(() => /Bruno/.test(document.getElementById('sheetTitle')?.textContent), null, { timeout: 40000 });
    } finally { await app.close(); }
  });
  // ---- and what the second round found
  test('places to eat: what was tapped counts for a word too, and a name is found all the same', T, () => with_({ here: SELVA }, async (app, p) => {
    await app.open(); await p.click('#tabEat'); const count = () => p.locator('#eatList li:not(.pad)').count(), first = () => p.textContent('#eatList li:first-child'); await p.click('#eatWhere [data-value=cortina]'); await p.fill('#eatQ', 'pizza'); await p.waitForTimeout(400); const n = await count(); assert.ok(n > 1); assert.doesNotMatch(await p.textContent('#eatList'), /Pranives|Bellavista/);
    await p.fill('#eatQ', 'scotoni'); await p.waitForTimeout(400); assert.match(await first(), /Scotoni/);
  }));
  test('from far away the name of a ski area opens that area', T, () => with_({ width: 375, height: 667 }, async (app, p) => {
    await app.open(); await app.state('async (S) => { const m = S.map.map; m.jumpTo({ zoom: 7.65 }); await new Promise((r) => m.once("idle", r)); }');
    const wrong = await app.state('(S) => { const m = S.map.map, bad = []; let n = 0; for (let y = 60; y < 600; y += 5) for (let x = 5; x < 370; x += 5) { const f = m.queryRenderedFeatures([x, y], { layers: ["region-name"] }); if (!f.length) continue; n++; const got = S.map.pick({ x, y }); if (!f.some((a) => a.properties.id === got?.id)) bad.push(`${f[0].properties.id} ${got?.id}`); } return [n, bad]; }'); assert.ok(wrong[0] > 50); assert.deepEqual(wrong[1], []);
  }));
  test('the time set by hand comes back for tomorrow after a look at today; late in the evening no run is called open', T, () => with_({ at: '2026-12-28T16:10:00Z', status: { Items: [...feed().Items, { ...rec('10_215946', true), Id: 'urn:odhactivitypoi:dss:slope:10_215946' }, { ...rec('10_215945', true), Id: 'urn:odhactivitypoi:dss:slope:10_215945' }] } }, async (app, p) => {
    await app.open(); await p.click('#tabRoute'); await p.fill('#time', '08:30'); await p.selectOption('#day', { index: 1 }); assert.equal(await p.inputValue('#time'), '17:10'); await p.selectOption('#day', { index: 2 }); assert.equal(await p.inputValue('#time'), '08:30'); await p.click('#btnClose');
    await show(app, 'Filler', 'piste'); await p.waitForFunction(() => /Reported open today/.test(document.getElementById('pisteStatus')?.textContent)); assert.equal(await p.locator('#pisteStatus.good').count(), 0);
  }));
  test('down a valley run into a village: the walk to the gondola there is one of the steps', T, () => with_({ here: { lon: 11.78426, lat: 46.4873 }, at: '2026-12-28T10:00:00Z' }, async (app, p) => {
    await app.open(); await p.click('#btnGps'); await app.home('Selva'); await p.waitForTimeout(800); assert.equal(await p.locator('#notes .late').count(), 0, 'no alarm: there is a way home'); await app.plan(null, 'Arabba'); assert.match(await p.textContent('#steps'), /piste Canazei.*Walk or ski bus, about [\d.]+ (m|km) to the next lift.*Canazei - Pecol/s); await app.start(); assert.equal(await p.isVisible('#navCard'), true);
  }));
  test('a chosen valley pass whose lifts are not there yet: said, and the way is planned again when they come', T, () => with_({ prefs: { intro: 1, pass: 'gardena' }, extra: (req, res, u) => { if (!u.pathname.endsWith('/data/passes.json') || globalThis.passesGo) return false; res.destroy(); return true; } }, async (app, p) => {
    globalThis.passesGo = false; await app.open(); assert.match(await p.textContent('#btnPass'), /checking/); await app.plan('Selva', 'Corvara'); assert.ok(await p.isVisible('#passLost')); globalThis.passesGo = true;
    await p.waitForFunction(() => /Val Gardena/.test(document.getElementById('btnPass')?.textContent) && !document.getElementById('passLost'), null, { timeout: 60000 }); const out = await app.state('async (S) => { const { covered } = await import(new URL("js/core.js", document.baseURI).href); return !S.route || S.route.legs.every((l) => l.k !== "lift" || covered().has(l.l.id)); }'); assert.ok(out);
  }));
  test('a download that goes on by itself lets the phone lock itself; a tap makes a full one of it', T, () => with_({ worker: true, expect: /Load failed|Dolomiti-superski\/data\//, prefs: { intro: 1, offline: 1 }, init: 'window.__locks = 0; Object.defineProperty(navigator, "wakeLock", { value: { request: async () => { window.__locks++; return { release: async () => { window.__locks--; } }; } } });' }, async (app, p) => {
    await app.open(); const st = () => app.state('async (S) => { const { offline } = await import(new URL("js/pages.js", document.baseURI).href); return [offline.map.state, offline.map.auto, window.__locks]; }'); assert.deepEqual(await app.until(st, (x) => x[0] === 'loading'), ['loading', true, 0]); await p.waitForTimeout(1500); assert.equal((await st())[2], 0);
    await app.state('async () => { const { offline } = await import(new URL("js/pages.js", document.baseURI).href); offline.download("map"); }'); const y = await app.until(st, (x) => x[2] === 1 || x[0] === 'ready'); assert.ok(y[0] === 'ready' || (y[1] === false && y[2] === 1), String(y)); assert.deepEqual(await app.until(st, (x) => x[0] !== 'loading', 100000), ['ready', false, 0]);
  }));
  test('the page for an emergency is closed and the signal is gone again: the app stays', T, async () => {
    const app = await launch({ at, prefs }), p = app.page; try {
      await app.context.route('**/data/ski.json*', (r) => r.abort()); await p.goto(app.srv.url); await p.waitForSelector('.note.late', { timeout: 30000 }); await p.click('#tabSos'); await p.evaluate(() => { window.same = 1; dispatchEvent(new Event('online')); }); app.srv.state.down = true; await p.click('#btnClose'); await p.waitForTimeout(1500); assert.equal(await p.evaluate(() => window.same), 1); await p.click('#tabSos'); assert.ok(await p.isVisible('#call112'));
    } finally { await app.close(); }
  });
  test('small files that never answer do not hold up the map', T, () => with_({ extra: (req, res, u) => /\/data\/photo\/index\.json$|\/data\/eat\.json$/.test(u.pathname) }, async (app, p) => { await p.goto(app.srv.url, { waitUntil: 'commit' }); await app.ready(); assert.equal(await p.locator('#boot').count(), 0); assert.ok(await p.isVisible('#btnSearch')); }));
  const turn = (p) => p.evaluate(() => +(/rotate\((-?[\d.]+)deg\)/.exec(document.querySelector('.me > div').style.transform)?.[1] ?? NaN));
  test('my position is a pair of small skis: on the move they point where I go, grey when the position is old', T, () => with_({ here: SELVA }, async (app, p) => {
    await app.open(); await p.click('#btnGps'); await p.waitForSelector('.me svg'); assert.equal(await p.locator('.me svg g').count(), 2); assert.ok(await p.evaluate(() => document.querySelector('.me').offsetHeight) <= 36);
    await p.evaluate((h) => window.__fix({ ...h, speed: 9, heading: 90 }), SELVA); await p.waitForSelector('.me.heading'); assert.equal(await turn(p), 90); assert.ok(await p.isVisible('.me b'));
    await app.state('(S) => S.map.setPosition({ ...S.pos, heading: null, stale: true })'); assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.me path')).fill), 'rgb(102, 112, 133)'); assert.equal(await p.isVisible('.me b'), false);
  }));
  test('standing still the skis turn with the phone: an iPhone is asked with the very first tap, and again when it did not take it for one', T, () => with_({ here: SELVA, init: "Object.defineProperty(ScreenOrientation.prototype, 'angle', { get: () => 90 }); window.__asked = 0; window.__no = 1; DeviceOrientationEvent.requestPermission = async () => { window.__asked++; if (window.__no-- > 0) throw new DOMException('no gesture', 'NotAllowedError'); return 'granted'; };" }, async (app, p) => {
    const point = async (v) => { await p.evaluate((x) => { const e = new Event('deviceorientation'); e.webkitCompassHeading = x; dispatchEvent(e); }, v); await p.waitForTimeout(130); }; await app.open(); assert.equal(await p.evaluate(() => window.__asked), 0, 'nothing is asked before the position is wanted');
    await p.click('#btnGps'); await p.waitForSelector('.me svg'); assert.equal(await p.evaluate(() => window.__asked), 1); await point(50); assert.ok(Number.isNaN(await turn(p))); await p.click('#zoomIn'); await p.waitForTimeout(50); assert.equal(await p.evaluate(() => window.__asked), 2);
    const seen = []; for (const v of [50, 140, 355, 15, -1]) { await point(v); seen.push(await turn(p)); } assert.deepEqual(seen, [50, 140, -5, 15, 15], 'the short way across north; an invalid value changes nothing'); await p.click('#zoomIn'); assert.equal(await p.evaluate(() => window.__asked), 2, 'asked once');
    await p.click('#btnMenu'); await p.click('#gpsUse'); await p.click('#btnClose'); assert.equal(await app.state('(S) => S.compass'), null);
  }));
  test('only a refusal keeps the compass off; with the phone held sideways the skis turn with the page', T, () => with_({ here: SELVA, init: "window.__say = 'prompt'; DeviceOrientationEvent.requestPermission = async () => window.__say; let side = 0; Object.defineProperty(window, 'orientation', { configurable: true, get: () => side, set: (v) => { side = v; } });" }, async (app, p) => {
    const point = async (v) => { await p.evaluate((x) => { const e = new Event('deviceorientation'); e.webkitCompassHeading = x; dispatchEvent(e); }, v); await p.waitForTimeout(130); }; await app.open(); await p.click('#btnGps'); await p.waitForSelector('.me svg'); await p.waitForTimeout(100); await point(50); assert.equal(await turn(p), 50);
    await p.setViewportSize({ width: 740, height: 340 }); await p.evaluate(() => { window.orientation = 90; }); await point(50); assert.equal(await turn(p), 140);
    await p.evaluate(() => { window.__say = 'denied'; window.orientation = 0; }); await p.setViewportSize({ width: 393, height: 852 }); await p.click('#btnMenu'); await p.click('#gpsUse'); await p.click('#btnClose'); await p.click('#btnGps'); await p.waitForSelector('.me svg'); await p.waitForTimeout(100); await point(200); assert.ok(Number.isNaN(await turn(p)), 'refused: no direction is shown'); assert.equal(await p.isVisible('.me b'), false);
  }));
});
