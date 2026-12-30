// New versions of the app: they never damage a downloaded map, and they never leave the skier with a dead button.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), crypto = require('node:crypto'), { launch } = require('./helpers.cjs');
const DOCS = path.join(__dirname, '../../docs'), BASE = '/Dolomiti-superski/', PACK = 'data/basemap/544-362.gz', T = { timeout: 100000 }, webkit = process.env.BROWSER === 'webkit';
/** The next version: one core file and one large part of the map have changed. */
const NEXT = (() => {
  const files = new Map([['js/voice.js', Buffer.concat([fs.readFileSync(path.join(DOCS, 'js/voice.js')), Buffer.from('\nglobalThis.__V = 2;\n')])], [PACK, zlib.gzipSync(zlib.gunzipSync(fs.readFileSync(path.join(DOCS, PACK))), { level: 1 })]]);
  const sw = fs.readFileSync(path.join(DOCS, 'sw.js'), 'utf8'), json = /const FILES = (\{.*\});/.exec(sw)[1], list = JSON.parse(json);
  for (const [p, b] of files) list[p] = [crypto.createHash('sha256').update(b).digest('hex').slice(0, 12), b.length];
  files.set('sw.js', Buffer.from(sw.replace(json, JSON.stringify(list)))); return files;
})();
const touch = (p) => p.evaluate(() => { dispatchEvent(new Event('pointerdown')); });
async function with_(job, opts = {}) {
  const st = { next: false, fail: () => false }, extra = (req, res, u) => {
    const p = decodeURIComponent(u.pathname.slice(BASE.length)); if (st.dead) { req.socket.destroy(); return true; }
    if (st.fail(p, u)) { res.writeHead(500); res.end(); return true; }
    if (!st.next || !NEXT.has(p)) return false;
    res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream', 'cache-control': 'no-cache' }); res.end(NEXT.get(p)); return true;
  };
  const app = await launch({ at: '2026-12-28T09:00:00Z', worker: true, prefs: { intro: 1 }, extra, ...opts }); app.st = st;
  app.version = () => app.page.evaluate(() => globalThis.__V || 1);
  app.offline = () => app.state('async () => { const { offline } = await import(new URL("js/pages.js", document.baseURI).href); await offline.check(); return { state: offline.map.state, missing: offline.map.missing.length, error: offline.map.error }; }');
  app.active = () => app.page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30000 });
  app.download = async () => { await app.page.click('#btnMenu'); await app.page.click('#download'); await app.page.waitForSelector('#offlineReady', { timeout: 60000 }); await app.page.click('#btnClose'); };
  try { await job(app, app.page, st); } finally { await app.close(); }
}

test.describe('updates', { concurrency: Number(process.env.TABS) || 2 }, () => {
  test('an update never leaves holes in a downloaded map, even without a signal', T, () => with_(async (app, p, st) => {
    await app.open(); await app.active(); await app.download(); await p.reload(); await app.ready(); assert.deepEqual(await app.offline(), { state: 'ready', missing: 0, error: null });
    // the large file cannot be had: the new version must not take over
    st.next = true; st.fail = (f) => f === PACK; await p.reload(); await app.ready(); await p.waitForTimeout(2500); assert.equal(await app.version(), 1); assert.equal(await p.$('#update'), null); assert.equal((await app.offline()).missing, 0);
    // now it can; somebody who is already using the app is asked, and the map stays whole when the app starts without a signal
    st.fail = () => false; await p.reload(); await touch(p); await app.ready(); await p.waitForSelector('#update', { timeout: 20000 }); assert.equal(await app.version(), 1); assert.equal((await app.offline()).missing, 0);
    if (webkit) return; // Playwright's WebKit does not hand a page over between versions the way Safari does
    await p.goto('about:blank'); await p.waitForTimeout(800); st.dead = true; await p.goto(app.srv.url); await app.ready(); assert.equal(await app.version(), 2); assert.deepEqual(await app.offline(), { state: 'ready', missing: 0, error: null });
    assert.ok(await p.evaluate(async () => !!(await (await import(new URL('js/store.js', document.baseURI).href)).baseTile(12, 2181, 1448))));
  }));
  test('the update button works in the very first session too', { ...T, skip: webkit && 'needs Chrome’s engine' }, () => with_(async (app, p, st) => {
    await app.open(); await app.active(); await touch(p); st.next = true; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForSelector('#update', { timeout: 20000 });
    await Promise.all([p.waitForEvent('load', { timeout: 20000 }), p.click('#update')]); await app.ready(); assert.equal(await app.version(), 2); assert.equal(await p.$('#update'), null);
  }));
  test('whoever opens the app has the new version at once, with sharing and the tracker still on; not twice in ten minutes', { ...T, skip: webkit && 'needs Chrome’s engine' }, () => with_(async (app, p, st) => {
    // The first window stays open: so nothing but the app itself can bring a version in (with no window left the browser does it).
    await app.open(); await app.active(); await touch(p); st.next = true; const q = await app.context.newPage(), version = (x) => x.evaluate(() => globalThis.__V || 1), ready = () => q.waitForSelector('html[data-map=ready]', { timeout: 60000 });
    await q.goto(app.srv.url); await q.waitForFunction(() => globalThis.__V === 2, null, { timeout: 40000 }); await ready(); assert.equal(await q.$('#update'), null); await q.waitForSelector('#trkStop');
    // the window with its tracker running is left alone; its notice works there too
    assert.equal(await version(p), 1); await Promise.all([p.waitForEvent('load', { timeout: 20000 }), p.click('#update')]); await app.ready(); assert.equal(await version(p), 2);
    // a server that still has the old version: it is offered, the app does not swing back by itself
    st.next = false; await q.reload(); await ready(); await q.waitForSelector('#update', { timeout: 20000 }); assert.equal(await version(q), 2); await q.close();
  }, { here: { lon: 11.75106, lat: 46.53199 }, prefs: { intro: 1, track: { date: '2026-12-28', until: Date.parse('2026-12-28T16:00Z') } } }));
  test('the new version never comes under a page that is open, nor before the link of a friend has been read', { ...T, skip: webkit && 'needs Chrome’s engine' }, () => with_(async (app, p, st) => {
    await app.open(); await app.active(); st.next = true; await p.goto('about:blank'); await p.goto(`${app.srv.url}#p=46.55,11.78,${Date.parse('2026-12-28T09:00Z') / 1000},Bruno`); await p.waitForSelector('#update', { state: 'attached', timeout: 20000 });
    assert.equal(await app.version(), 1); assert.match(await p.textContent('#sheetTitle'), /Bruno/); await p.click('#btnClose'); await Promise.all([p.waitForEvent('load', { timeout: 20000 }), p.click('#update')]); await app.ready(); assert.equal(await app.version(), 2);
  }));
  test('a page that starts in the background does not count as a map that has failed', T, () => with_(async (app, p) => {
    await p.addInitScript(() => { if (sessionStorage.getItem('hide')) Object.defineProperty(document, 'hidden', { value: true, configurable: true }); }); await app.open(); const tries = () => p.evaluate(() => localStorage.getItem('ski.mapTry'));
    await p.evaluate(() => { sessionStorage.setItem('hide', '1'); localStorage.removeItem('ski.mapTry'); }); await p.reload(); await p.waitForFunction(() => document.querySelector('#map canvas'), null, { timeout: 30000 }); assert.ok([null, 'null'].includes(await tries()), String(await tries()));
  }));
  test('while the tracker runs the new version comes only when it is asked for, and the tracker goes on after it', { ...T, skip: webkit && 'needs Chrome’s engine' }, () => with_(async (app, p, st) => {
    await app.open(); await app.active(); await p.click('#btnTrack'); await p.waitForSelector('#trkStop'); st.next = true; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForSelector('#update', { timeout: 20000 }); assert.equal(await app.version(), 1);
    await Promise.all([p.waitForEvent('load', { timeout: 20000 }), p.click('#update')]); await app.ready(); assert.equal(await app.version(), 2); await p.waitForSelector('#trkStop');
  }, { here: { lon: 11.75106, lat: 46.53199 } }));
  test('one lost file in the first minute does not block the download', T, () => with_(async (app, p, st) => {
    st.fail = (f, u) => f === 'data/eat.json' && !!u.search; await app.open(); await p.waitForTimeout(2500); assert.notEqual((await app.offline()).state, 'ready');
    await p.click('#btnMenu'); await p.click('#download'); await p.waitForTimeout(800); st.fail = () => false;
    // either it recovers by itself, or it says so and the button is there again
    await p.waitForSelector('#offlineReady, #download', { timeout: 60000 }); if (!await p.$('#offlineReady')) { await p.click('#download'); await p.waitForSelector('#offlineReady', { timeout: 60000 }); }
    assert.equal((await app.offline()).missing, 0);
  }));
  test('a file of the next version is never kept as one of this version', T, () => with_(async (app, p, st) => {
    await app.open(); await app.active(); st.next = true;
    assert.equal(await p.evaluate(async (path) => { const files = await (await fetch('files.json')).json(); await (await fetch(path)).arrayBuffer(); await new Promise((r) => setTimeout(r, 600)); return !!(await (await caches.open('skimap-files')).match(new URL(`${path}?v=${files[path][0]}`, document.baseURI))); }, PACK), false);
  }));
  test('no signal and nothing downloaded: the gap is explained, satellite pictures give way to the map', T, () => with_(async (app, p, st) => {
    await app.open(); await app.active(); st.dead = true; await app.state('(S) => S.map.map.jumpTo({ center: [12.13, 46.54], zoom: 12.6 })'); await p.waitForFunction(() => /Map not saved/.test(document.getElementById('notes').textContent), null, { timeout: 30000 });
    await p.click('#btnPhoto'); await p.waitForFunction(() => /satellite pictures need/.test(document.getElementById('toast')?.textContent), null, { timeout: 30000 }); assert.equal(await app.state('(S) => S.photo'), false);
    await p.click('#notes .caution'); assert.ok(await p.isVisible('#download')); // in Safari on an iPhone the menu: the app on the Home Screen has a storage of its own
  }));
  // a small screen: without a graphics card every picture of the 3D map takes seconds
  test('graphics memory taken away in 3D: the map comes back flat and complete', { timeout: 240000, skip: webkit && 'cannot be provoked there' }, () => with_(async (app, p) => {
    await app.open(); await app.state('(S) => S.map.map.jumpTo({ center: [11.87, 46.55], zoom: 13 })'); await p.waitForTimeout(1500); await p.click('#btn3d'); await p.waitForTimeout(2500);
    const shown = '(S) => S.map.map.queryRenderedFeatures({ layers: ["piste"] }).length'; assert.ok(await app.state(shown) > 5);
    await app.state('(S) => { window.__x = S.map.map.painter.context.gl.getExtension("WEBGL_lose_context"); window.__x.loseContext(); }'); await p.waitForTimeout(1200); await p.evaluate(() => window.__x.restoreContext());
    const flat = [false, true, false, 'ready'], now = () => app.state('(S) => [S.map.is3d, S.map.map.getPitch() < 1, !!S.map.map.getTerrain(), S.mapState]');
    assert.deepEqual(await app.until(now, (v) => String(v) === String(flat)), flat); await p.waitForTimeout(1000); assert.deepEqual(await now(), flat); assert.ok(await app.until(() => app.state(shown), (n) => n > 5) > 5);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT }); assert.deepEqual(app.errors, []);
  }, { width: 320, height: 568 }));
});
