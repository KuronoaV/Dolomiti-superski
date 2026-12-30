// What must always work: the emergency page, warnings that nothing covers, and buttons that forgive a glove.
const test = require('node:test'), assert = require('node:assert/strict'), { launch } = require('./helpers.cjs');
const T = { timeout: 90000 }, ARABBA = { lon: 11.8738, lat: 46.4983 }, prefs = { intro: 1 };
async function with_(opts, job) { const app = await launch({ at: '2026-12-28T09:00:00Z', prefs, ...opts }); try { await job(app, app.page); assert.deepEqual(app.errors.filter((e) => !opts.expect || !opts.expect.test(e)), []); } finally { await app.close(); } }
/** Share of an element's area on which something else lies. */
const covered = (sel) => { let n = 0, bad = 0; for (const el of document.querySelectorAll(sel)) { const r = el.getBoundingClientRect(); for (let y = r.top + 5; y < r.bottom - 4; y += 6) for (let x = r.left + 16; x < r.right - 15; x += 12) { n++; const e = document.elementFromPoint(x, y); if (y > innerHeight || !e || !el.contains(e)) bad++; } } return n ? bad / n : 1; };

test.describe('safety', { concurrency: Number(process.env.TABS) || 3 }, () => {
  test('the emergency page opens when the map data never arrives', T, () => with_({ expect: /ski\.json/ }, async (app, p) => {
    await app.context.route('**/data/ski.json*', (r) => r.abort()); await p.goto(app.srv.url); await p.waitForSelector('.note.late'); await p.click('#tabSos');
    assert.equal(await p.getAttribute('#call112', 'href'), 'tel:112'); assert.ok(await p.isVisible('#call112')); await p.evaluate((h) => { window.__here = h; }, ARABBA); await p.click('#sosGps'); await p.waitForSelector('#coords'); assert.match(await p.textContent('#coords'), /46\.49830, 11\.87380/);
  }));
  test('a page asked for while loading opens as soon as it can', T, () => with_({}, async (app, p) => {
    await app.context.route('**/data/ski.json*', async (r) => { await new Promise((ok) => setTimeout(ok, 2500)); await r.continue().catch(() => {}); });
    await p.goto(app.srv.url); await p.click('#tabSos'); assert.ok(await p.isVisible('#call112')); await p.click('#btnClose'); await p.click('#tabLifts'); await p.waitForSelector('#liftList li', { timeout: 15000 });
  }));
  test('calling for help survives every new position', T, () => with_({ here: ARABBA }, async (app, p) => {
    await app.open(); await p.click('#btnGps'); await p.click('#tabSos'); await p.waitForSelector('#coords'); await p.evaluate(() => { window.__call = document.getElementById('call112'); window.__call.focus(); });
    const t0 = await p.evaluate(() => Date.now()); await app.run([1, 2, 3].map((i) => ({ time: t0 + i * 5000, lon: ARABBA.lon + i * 1e-3, lat: ARABBA.lat, accuracy: 6 })));
    assert.ok(await p.evaluate(() => window.__call.isConnected && document.activeElement === window.__call)); assert.match(await p.textContent('#coords'), /11\.87680/);
  }));

  for (const [w, h, size] of [[320, 568, 0], [375, 553, 34], [320, 568, 34], [852, 393, 0], [852, 393, 34], [667, 320, 34], [393, 852, 34]]) test(`the last-pass warning is readable at ${w} x ${h}${size ? ' with the largest text' : ''}`, T, () => with_({ at: '2026-12-28T12:40:00Z', here: ARABBA, width: w, height: h, locale: 'it-IT' }, async (app, p) => {
    await app.open(); if (size) await p.addStyleTag({ content: `:root { font-size: ${size}px !important; } * { font-family: 'DejaVu Sans', Verdana, sans-serif !important; }` }); // wide letters: the worst case
    await app.home('Selva'); await p.click('#btnGps'); await p.waitForFunction(() => /15:30/.test(document.getElementById('notes').textContent)); assert.ok(await app.until(() => p.evaluate(covered, '#notes > *'), (x) => x < 0.01, 15000) < 0.01, 'covered on the map');
    // one tap on the warning finds the way home
    await p.click('#notes > *'); await p.waitForSelector('#startNav'); assert.match(await p.textContent('#sheetTitle'), /Selva/); await p.click('#startNav'); await p.waitForSelector('#navWarn > *');
    const hidden = await app.until(() => p.evaluate(covered, '#navWarn > *'), (x) => x < 0.02, 15000); if (hidden >= 0.02 && process.env.CI) console.log(await p.evaluate(() => JSON.stringify([...document.querySelectorAll('#nav, #navCard, #navWarn, #navWarn > *, #navbar, #side, #left')].map((e) => { const r = e.getBoundingClientRect(); return [e.id || e.className, Math.round(r.top), Math.round(r.bottom), e.scrollHeight]; }).concat([[...document.documentElement.attributes].map((a) => a.name + '=' + a.value).join(' ')]))));
    assert.ok(hidden < 0.02, `covered while navigating: ${hidden}`); assert.ok(await p.evaluate(() => [...document.querySelectorAll('#navCard .what')].every((e) => e.scrollHeight <= e.clientHeight + 2)), 'instruction cut off');
    const sos = p.locator('[aria-label*="mergenz"]:visible'); assert.ok(await sos.count()); await sos.first().click(); assert.ok(await p.isVisible('#call112'));
  }));

  test('looking at a later step does not move the guide; without a position the step is chosen by hand', T, () => with_({ here: ARABBA }, async (app, p) => {
    await app.open(); await app.plan(null, 'Selva'); await app.start(); await p.waitForTimeout(300); const before = await p.textContent('#navText'); await p.click('#navList'); await p.click('#sheet .item >> nth=5'); assert.equal(await p.$('#sheet'), null);
    assert.equal(await app.state('(S) => S.nav.step'), 0); assert.equal(await p.textContent('#navText'), before); assert.equal(await app.state('(S) => S.follow'), false);
    await app.state('async (S) => { const g = await import(new URL("js/gps.js", document.baseURI).href); g.stopGps(); }'); await p.click('#navList'); assert.match(await p.textContent('#sheet'), /I am here/); await p.click('#sheet .item >> nth=5'); assert.equal(await app.state('(S) => S.nav.step'), 5);
  }));
  test('the position button never switches the position off', T, () => with_({ here: ARABBA }, async (app, p) => {
    await app.open(); for (let i = 0; i < 4; i++) { await p.click('#btnGps'); await p.waitForTimeout(250); } assert.deepEqual(await app.state('(S) => [S.gps, S.follow]'), ['on', true]);
    await p.click('#btnMenu'); await p.click('#gpsUse'); assert.deepEqual(await app.state('(S) => [S.gps, S.pos]'), ['off', null]); assert.equal(await p.getAttribute('#gpsUse', 'aria-checked'), 'false');
  }));
  test('a map that stops the page twice stays off, everything else opens', T, () => with_({ here: ARABBA, init: "for (const [t, e] of [[window, 'pagehide'], [document, 'visibilitychange']]) t.addEventListener(e, (x) => { if (window.__died) x.stopImmediatePropagation(); }, true);" }, async (app, p) => {
    const count = () => p.evaluate(() => JSON.parse(localStorage.getItem('ski.mapTry') || '{}').n || 0), state = '(S) => S.mapState', again = async (died) => { await p.evaluate((d) => { window.__died = d; }, died); await p.goto(`${app.srv.url}elsewhere`); await p.goto(app.srv.url); };
    await app.open(); assert.equal(await count(), 1);
    await again(false); await app.ready(); assert.equal(await count(), 1, 'closing the app soon is no crash');
    await again(true); await app.ready(); assert.equal(await count(), 2); // one death: a lighter map
    await again(true); await p.waitForSelector('#mapOff'); assert.equal(await app.state(state), 'off');
    await p.click('#tabSos'); assert.ok(await p.isVisible('#call112')); await p.click('#btnClose'); await app.plan('Selva', 'Corvara'); assert.ok(await app.state('(S) => S.route.ok')); await p.click('#btnClose');
    await Promise.all([p.waitForEvent('load'), p.click('#mapOff')]); await app.ready(); assert.equal(await app.state(state), 'ready'); assert.equal(await count(), 1);
    await app.until(count, (n) => n === 0, 20000); assert.equal(await count(), 0, 'a map that runs is trusted again');
    // the lighter map ends a week after the first death, however often the app is opened in between
    const soon = await p.evaluate(() => { const until = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10); localStorage.setItem('ski.mapTry', JSON.stringify({ n: 1, until })); return until; });
    await p.evaluate(() => { window.__died = true; }); await p.goto(`${app.srv.url}elsewhere`); await p.goto(app.srv.url); await app.ready();
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('ski.mapTry')).until), soon);
  }));
  test('while a route is open, nothing lies on the buttons of a note', T, () => with_({ prefs: { intro: 1, dest: { date: '2026-12-28', type: 'poi', id: 0 } }, height: 700 }, async (app, p) => {
    await app.open(); await p.waitForSelector('#resume'); await app.plan('Selva', 'Corvara'); assert.equal(await p.$('#resume'), null); await p.click('#btnClose'); if (await p.$('#dropRoute')) await p.click('#dropRoute'); assert.equal(await p.$('#resume'), null, 'another way was the answer');
  }));
  test('no 3D graphics: the buttons say why', T, () => with_({ here: ARABBA, init: '{ const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...r) { return /webgl/.test(k) ? null : g.call(this, k, ...r); }; }' }, async (app, p) => {
    await p.goto(app.srv.url); await p.waitForSelector('#notes .caution'); await p.click('#btn3d'); assert.match(await p.textContent('#toast'), /cannot draw the map/); await app.plan('Selva', 'Corvara'); assert.ok(await app.state('(S) => S.route.ok'));
  }));
  test('a short message moves out of the way of a page that opens or closes, and ends with the guidance', T, () => with_({ width: 844, height: 390 }, async (app, p) => {
    const say = () => app.state('async () => { const s = await import(new URL("js/sheet.js", document.baseURI).href); s.toast("One short message of the usual length, in two lines.", 20000); }');
    const apart = (sel) => p.evaluate((sel) => { const a = document.getElementById('toast').getBoundingClientRect(), b = document.querySelector(sel).getBoundingClientRect(); return a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom; }, sel);
    await app.open(); await say(); await p.click('#btnMenu'); assert.ok(await apart('#sheet'), 'sideways, beside the page'); await p.click('#btnClose'); assert.ok(await apart('#dock') && await apart('#bar'), 'sideways, page closed');
    await p.setViewportSize({ width: 390, height: 844 }); assert.ok(await app.until(async () => await apart('#dock') && await apart('#bar'), Boolean, 5000), 'turned upright');
    await p.click('#btnMenu'); await say(); await p.click('#btnClose'); assert.ok(await apart('#dock') && await apart('#bar'), 'upright, page closed');
    await app.plan('Selva', 'Corvara'); await app.start(); await say(); await p.click('#navEnd'); assert.equal(await p.$('#toast'), null); assert.ok(await p.isVisible('#resume'));
  }));
  test('news that come between press and release do not lose the tap, with a mouse or with a finger', T, () => with_({ width: 390, height: 844 }, async (app, p) => {
    await app.open(); await p.click('#tabRoute'); await p.waitForSelector('#from'); await app.calm(); await p.waitForTimeout(500);
    const news = () => app.state('async () => { const s = await import(new URL("js/sheet.js", document.baseURI).href), old = document.querySelector("#from"); s.redraw("directions"); return old === document.querySelector("#from"); }'), spot = async () => { const b = await (await p.$('#from')).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    let at = await spot(); await p.mouse.move(at.x, at.y); await p.mouse.down(); assert.ok(await news(), 'the page waits'); await p.mouse.up(); await p.waitForSelector('#q', { timeout: 10000 }); await p.click('#btnBack'); await p.waitForSelector('#from'); await p.waitForTimeout(500);
    if (process.env.BROWSER === 'webkit') return; const cdp = await p.context().newCDPSession(p), touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints }); // only Chromium lets a test hold a finger down
    at = await spot(); await touch('touchStart', [at]); assert.ok(await news(), 'the page waits'); await touch('touchEnd', []); await p.waitForSelector('#q', { timeout: 10000 });
  }));
  test('pocket mode says what the card says and always shows the button that unlocks; no short message covers the warning', { timeout: 150000 }, async () => {
    for (const [width, height] of [[320, 568], [667, 375]]) await with_({ at: '2026-12-28T14:21:00Z', width, height }, async (app, p) => {
      await app.open(); const here = await app.state('(S) => { const l = S.net.lifts.find((x) => x.name === "Dantercëpies I"), q = S.net.nodes[l.a]; return { lon: q.lon, lat: q.lat }; }');
      await p.evaluate((h) => { window.__here = h; }, here); await app.plan('Dantercëpies I', 'Corvara'); await app.start(); await p.waitForSelector('#navWarn .late');
      const apart = () => p.evaluate(() => { const a = document.getElementById('toast')?.getBoundingClientRect(), b = document.querySelector('#navWarn > *').getBoundingClientRect(); return !a || a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom; });
      await app.state('async () => { const s = await import(new URL("js/sheet.js", document.baseURI).href); s.toast("One short message of the usual length, in two lines.", 4000); }');
      for (let i = 0; i < 6; i++) { assert.ok(await apart(), `${width} x ${height}: a short message covers the warning`); await p.waitForTimeout(150); }
      const card = await p.textContent('#navText'); await p.click('#navPocket'); assert.equal(await p.textContent('#pocketText .what'), card); assert.match(await p.textContent('#pocketText'), /15:30/);
      const r = await p.evaluate(() => { const [b, w, c] = ['#pocketOff', '#pocketText .box', '#pocketText'].map((s) => document.querySelector(s).getBoundingClientRect()); return [b.top, b.bottom, innerHeight, w.bottom, c.bottom]; });
      assert.ok(r[0] > 0 && r[1] <= r[2] && r[3] <= r[4] + 1, `${width} x ${height}: ${r.map(Math.round)}`);
    });
  });
});
