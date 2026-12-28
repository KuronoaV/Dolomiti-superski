// One download, then no network at all: everything except the reported status must keep working.
const test = require('node:test'), assert = require('node:assert/strict'), { launch } = require('./helpers.cjs');
const text = (p, s) => p.textContent(s).then((x) => x.replace(/\s+/g, ' ').trim());

test('after one download the app starts and works without a network', { timeout: 150000 }, async () => {
  const app = await launch({ worker: true, at: '2026-12-28T09:00:00Z', here: { lon: 11.7618, lat: 46.5553 } }), p = app.page;
  try {
    await app.open(); await p.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(() => true)); await p.click('#btnMenu'); await p.waitForSelector('#download'); await p.click('#download');
    await p.waitForSelector('#offlineReady', { timeout: 90000 });
    app.srv.state.down = true; // Playwright's offline switch breaks service workers in WebKit: there the dead server and a blocked status source do the same
    if (process.env.BROWSER === 'webkit') await app.context.addInitScript(() => { const real = window.fetch; window.fetch = (u, o) => (/opendatahub/.test(String((u && u.url) || u)) ? Promise.reject(new TypeError('no network')) : real(u, o)); }); else await app.context.setOffline(true);
    await p.reload(); await p.waitForSelector('#tabRoute'); await app.ready();
    await p.click('#tabRoute'); await app.pick('#to', 'corvara'); await p.click('#find'); await p.waitForSelector('#startNav'); assert.match(await text(p, '#steps'), /Take the/); await p.click('#btnClose'); await p.click('#dropRoute');
    await p.click('#tabLifts'); await p.waitForSelector('#statusNone'); assert.match(await text(p, '#statusNone'), /status unknown/); assert.ok(!/Reported open/.test(await text(p, '#liftList'))); await p.click('#btnClose');
    await p.click('#tabEat'); assert.ok(await p.locator('#eatList li').count() > 10); await p.click('#btnClose');
    // tiles of an area that was never looked at online, flat and in 3D
    const missing = await app.state(`async (S) => { const { baseTile, terrainTile } = await import(new URL('js/store.js', document.baseURI).href); let bad = 0; for (const [x, y] of [[2181, 1448], [2186, 1448], [2183, 1444], [2179, 1451]]) for (const f of [baseTile, terrainTile]) { try { if (!(await f(12, x, y))) bad++; } catch { bad++; } } return bad; }`);
    assert.equal(missing, 0);
    await p.click('#btn3d'); await p.waitForTimeout(1500); assert.ok(await app.state('(S) => !!S.map.map.getTerrain()')); assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('nothing on the phone or on the network contains the position', { timeout: 90000 }, async () => {
  const app = await launch({ at: '2026-12-28T09:00:00Z', here: { lon: 11.76183, lat: 46.55531 } }), p = app.page;
  try {
    await app.open(); await p.click('#btnGps'); await p.waitForTimeout(500); await p.click('#tabRoute'); await app.pick('#to', 'corvara'); await p.click('#find'); await p.waitForSelector('#startNav'); await p.click('#startNav'); await p.waitForTimeout(600); await p.click('#tabSos'); assert.match(await text(p, '#coords'), /46\.55531, 11\.76183/);
    const kept = await p.evaluate(async () => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie + JSON.stringify(await indexedDB.databases?.() || []) + location.href);
    assert.ok(!/46\.5|11\.7|lat|lon/i.test(kept), kept); for (const u of app.requests) assert.ok(!/46[.,]?5+3|11[.,]?76/.test(decodeURIComponent(u).replace(/\/data\/.*/, '')), u);
    const other = app.requests.filter((u) => !u.startsWith('http://localhost') && !/^(blob|data):/.test(u)); assert.ok(other.every((u) => u.startsWith('https://tourism.opendatahub.com/v1/ODHActivityPoi?')), other.join());
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});
