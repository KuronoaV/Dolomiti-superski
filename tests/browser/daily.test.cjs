// A day with the app as it really goes: the phone is locked and opened again, the page is thrown away and loaded again, one goes back from a place to the list, the night passes.
const test = require('node:test'), assert = require('node:assert/strict'), { launch, relay, met } = require('./helpers.cjs');
const AT = '2026-12-28T10:35Z', PREFS = { intro: 1, lang: 'en', max: 3 }, ANNA = { lon: 11.75106, lat: 46.53199 }, BRUNO = { lon: 11.84434, lat: 46.48815 }, SELVA = { lon: 11.7606, lat: 46.5558 };
const text = (a, s) => a.page.$eval(s, (e) => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => ''), wake = (a) => a.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const clock = (a, at) => a.page.evaluate((x) => window.__clock(x), Date.parse(at)), at = (a, p, time) => a.page.evaluate(([p, t]) => { if (t) window.__clock(t); window.__here = p; window.__fix(p); }, [p, time && Date.parse(time)]);
const with_ = async (opts, f) => { const a = await launch({ at: AT, ...opts, prefs: { ...PREFS, ...opts.prefs } }); try { await a.open(); await f(a, a.page); assert.deepEqual(a.errors, []); } finally { await a.close(); } };
const two = async (f, more = {}) => {
  const hub = relay(), a = await launch({ at: AT, here: ANNA, relay: hub, ...more, prefs: { ...PREFS, ...more.prefs } }), b = await launch({ at: AT, here: BRUNO, relay: hub, prefs: PREFS }); try {
    await Promise.all([a.open(), b.open()]); await a.page.click('#btnFriends'); await a.page.fill('#myName', 'Anna'); await a.page.click('#newGroup'); await a.page.waitForSelector('#shareOk'); const code = (await text(a, '#groupCode')).trim();
    await b.page.click('#btnFriends'); await b.page.fill('#myName', 'Bruno'); await b.page.fill('#code', code); await b.page.click('#join'); await b.page.waitForSelector('#shareOk'); await b.page.waitForSelector('.pal', { state: 'attached' }); await f(a, b, hub, code); assert.deepEqual([...a.errors, ...b.errors], []);
  } finally { await a.close(); await b.close(); }
};

test('after an hour with a locked phone the friends have the new place within seconds', () => two(async (a, b) => {
  await a.page.click('#btnClose'); await clock(b, '2026-12-28T11:35Z'); await a.page.evaluate((p) => { window.__here = p; }, { ...ANNA, lat: 46.53299 }); await clock(a, '2026-12-28T11:35Z'); await wake(a);
  const seen = await b.until(() => b.state('async () => { const f = [...(await import(new URL("js/friends.js", document.baseURI).href)).friends.list.values()][0]; return f && [f.p[1], f.time]; }'), (x) => x?.[0] === 46.53299, 8000); assert.equal(seen[0], 46.53299); assert.ok(Math.abs(seen[1] - Date.parse('2026-12-28T11:35Z')) < 20000);
}));

test('the dark pocket screen opens under a real finger: held, taken away by the phone as an iPhone does, or with a glove that loses contact; not at a short touch', () => with_({}, async (a) => {
  const p = a.page, lock = () => a.state('async () => { (await import(new URL("js/nav.js", document.baseURI).href)).pocket(); }'), locked = async () => !!await p.$('#pocket');
  const touch = (steps) => p.evaluate(async (list) => { const el = document.querySelector('#pocketOff span'); let kept = true; for (const [type, ms] of list) { if (type) kept = el.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches: type === 'touchstart' ? [{}] : [] })) && kept; await new Promise((r) => setTimeout(r, ms)); } return kept; }, steps);
  await lock(); assert.equal(await touch([['touchstart', 1100], ['touchend', 50]]), false, 'the phone does nothing of its own with it'); assert.equal(await locked(), false, 'held');
  assert.equal(await p.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight - 80).closest('button')), null, 'the last taps do not reach the buttons below'); await p.waitForTimeout(600); assert.equal(await p.$('#sheet'), null);
  await lock(); await touch([['touchstart', 500], ['touchcancel', 700]]); assert.equal(await locked(), false, 'taken away after half a second'); await p.waitForTimeout(600);
  await lock(); await touch([1, 2, 3, 4, 5].flatMap(() => [['touchstart', 110], ['touchend', 110]])); assert.equal(await locked(), false, 'a glove'); await p.waitForTimeout(600);
  await lock(); await touch([['touchstart', 80], ['touchend', 1200]]); assert.equal(await locked(), true, 'one tap'); await touch([['touchstart', 100], ['touchcancel', 1200]]); assert.equal(await locked(), true, 'the inside of a pocket');
  await touch([['touchstart', 1000], ['touchend', 50]]); assert.equal(await locked(), false);
  await p.waitForTimeout(600); await lock(); await wake(a); assert.equal(await locked(), false, 'out of the app and back');
}));

test('sharing begun before the end of the day was changed ends at the hour that is set, and says so', () => { const late = Date.parse('2026-12-28T19:00Z'), five = Date.parse('2026-12-28T16:00Z'); return with_({ here: ANNA, relay: relay(), prefs: { group: { code: 'ABCDEFGHJKLM', me: 'a'.repeat(32), name: 'Anna', until: late, last: '2026-12-28' }, track: { date: '2026-12-28', until: late } } }, async (a, p) => {
  assert.match(await a.until(() => text(a, '#toast'), Boolean), /until 17:00/); assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('ski.group')).until), five); assert.equal(await a.state((S) => S.track.until), five);
}); });
test('the dark pocket screen stays after an arrival while the position is shared; a rough position is named as such', () => two(async (a) => {
  await a.page.click('#btnClose'); await a.page.click('#btnSearch'); await a.page.fill('#q', 'Emilio Comici'); await a.page.waitForTimeout(200); await a.page.click('#results li:first-child button'); await a.page.click('#goHere'); await a.page.waitForSelector('#startNav'); await a.start(); await a.page.click('#navPocket'); await a.page.waitForSelector('#pocket');
  await a.state('async (S) => { S.nav.done = { p: [S.pos.lon, S.pos.lat], at: Date.now() - 400000 }; (await import(new URL("js/nav.js", document.baseURI).href)).beat(); }'); assert.equal(await a.state((S) => S.nav), null); assert.ok(await a.page.$('#pocket'), 'still dark: the friends go on seeing where one is');
  await a.page.dispatchEvent('#pocketOff', 'pointerdown'); await a.page.waitForSelector('#pocket', { state: 'detached' }); await a.page.click('#btnFriends'); await a.page.evaluate((p) => window.__fix({ ...p, accuracy: 3200 }), ANNA); assert.match(await a.until(() => text(a, '#rough'), Boolean), /Only a rough position.*Precise Location/);
}));

test('the tracker goes on when the phone has thrown the page away, but not the next day', async () => {
  const day = { date: '2026-12-28', top: 15, topAt: 1, dist: 5000, down: 900, ski: 800, lifts: 2, runs: 3 };
  const until = Date.parse('2026-12-28T16:00Z'); await with_({ here: ANNA, prefs: { track: { date: '2026-12-28', until }, day } }, async (a, p) => { await p.waitForSelector('#trkStop'); assert.match(await a.until(() => text(a, '#trkOpen'), (x) => /54/.test(x)), /max 54/); await p.click('#trkStop'); assert.equal(await p.evaluate(() => localStorage.getItem('ski.track')), null); assert.ok(!/11\.75|46\.53/.test(await p.evaluate(() => JSON.stringify({ ...localStorage })))); });
  await with_({ here: ANNA, at: '2026-12-29T08:30Z', prefs: { track: { date: '2026-12-28', until }, day } }, async (a, p) => { await p.waitForSelector('#btnTrack'); assert.equal(await p.evaluate(() => localStorage.getItem('ski.track')), null); assert.equal(await a.state((S) => S.gps), 'off'); });
});

test('a night with the app open: yesterday\'s closed lift is not avoided, and nobody is told in the morning that sharing has ended', () => two(async (a) => {
  await a.page.click('#btnClose'); await a.page.click('#btnSearch'); await a.page.fill('#q', 'Comici I'); await a.page.waitForTimeout(200); await a.page.click('#results li:first-child button'); await a.page.click('#avoid'); assert.equal(await a.state((S) => S.shut.lifts.size), 1); await a.page.click('#btnClose');
  await clock(a, '2026-12-29T07:30Z'); await wake(a); assert.equal(await a.state((S) => S.shut.lifts.size), 0); assert.equal(await a.page.evaluate(() => localStorage.getItem('ski.shut')), null); await a.page.waitForTimeout(1200); assert.ok(!/ended|over for/i.test(await text(a, '#toast')), await text(a, '#toast')); assert.match(await a.until(() => text(a, '#again'), Boolean), /again today/);
}));

test('unlocking the phone keeps the zoom', () => with_({ here: ANNA }, async (a, p) => {
  const zoom = () => a.state((S) => S.map.map.getZoom()), still = async () => { let was = -1; await a.until(async () => { const z = await zoom(), same = z === was && !await a.state((S) => S.map.map.isMoving()); was = z; return same; }, Boolean); }; // slow computers draw the movement for a while
  await a.ready(); await p.click('#btnGps'); await a.until(zoom, (z) => z > 14); await still(); await p.click('#zoomOut'); await still(); await p.click('#zoomOut'); await still(); const z = await zoom(); assert.ok(z < 13.5, String(z));
  await clock(a, '2026-12-28T10:50Z'); await wake(a); await a.until(() => a.state((S) => S.posAt), (x) => x >= Date.parse('2026-12-28T10:50Z')); await p.waitForTimeout(300); await still(); assert.ok(Math.abs(await zoom() - z) < 0.05, `${z} before, ${await zoom()} after`);
}));

test('back from a place: the list stands where it stood, its chips too, and the keyboard stays away', () => with_({ here: ANNA }, async (a, p) => {
  await p.click('#btnGps'); for (const [tab, chips, row] of [['#tabEat', '#eatWhere', '#eatList li button'], ['#tabLifts', '#liftArea', '#liftList li button']]) {
    await p.click(tab); await p.waitForSelector(row); await p.evaluate((c) => { document.querySelector('#sheet .body').scrollTop = 1200; document.querySelector(c).scrollLeft = 260; }, chips); await p.waitForTimeout(500);
    // measured in the moment of the tap: to reach the row the test itself may scroll a little
    await p.evaluate((c) => addEventListener('click', () => { window.was = [document.querySelector('#sheet .body').scrollTop, document.querySelector(c).scrollLeft]; }, { capture: true, once: true }), chips); await p.locator(row).nth(20).click(); const was = await p.evaluate(() => window.was); assert.ok(was[0] > 600 && was[1] > 200, String(was)); await p.click('#btnBack'); assert.deepEqual(await p.evaluate((c) => [document.querySelector('#sheet .body').scrollTop, document.querySelector(c).scrollLeft], chips), was); await p.click('#btnClose');
  }
  await p.click('#btnSearch'); await p.fill('#q', 'dantercepies'); await p.waitForTimeout(200); const rows = await p.$$eval('#results li', (l) => l.map((e) => e.textContent.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))); assert.equal(new Set(rows).size, rows.length, 'every run once, also with an accent missing on one part');
  await p.click('#results li:first-child button'); await p.click('#btnBack'); assert.equal(await p.inputValue('#q'), 'dantercepies'); assert.notEqual(await p.evaluate(() => document.activeElement.id), 'q');
}));

test('less to tap: a place leads straight to the way there, the way home is offered only from afar; a warning stands on the screen once', async () => {
  await with_({ here: ANNA }, async (a, p) => { await p.click('#btnSearch'); await p.fill('#q', 'Emilio Comici'); await p.waitForTimeout(200); await p.click('#results li:first-child button'); assert.equal(await a.state((S) => S.gps), 'off'); await p.click('#goHere'); await p.waitForSelector('#startNav'); });
  await with_({ here: SELVA, at: '2026-12-28T08:00Z' }, async (a, p) => { await a.home('Selva'); await p.click('#tabRoute'); assert.ok(!/Selva/.test(await text(a, '#to')), 'in the morning nobody is sent home'); await p.click('#btnClose'); await p.click('#btnGps'); await a.until(() => a.state((S) => S.gps), (x) => x === 'on'); await p.click('#tabRoute'); assert.ok(!/Selva/.test(await text(a, '#to')), 'nor somebody who is there'); });
  await with_({ here: { lon: 11.8790, lat: 46.4960 }, at: '2026-12-28T13:20Z' }, async (a, p) => {
    await a.home('Selva'); await p.click('#btnGps'); await p.waitForSelector('#notes .note.late, #notes .note.caution', { timeout: 60000 }); await p.click('#notes .note.late, #notes .note.caution'); await p.waitForSelector('#startNav, #find'); const say = await a.until(() => p.evaluate(() => [...document.querySelectorAll('#notes .note, #sheet .box')].map((e) => e.textContent).filter((x) => /15:30/.test(x)).length), (n) => n === 1); assert.equal(say, 1);
    await p.click('#btnClose'); await p.waitForSelector('#notes .note.late, #notes .note.caution');
  });
});

test('emergency page: one defibrillator, and those who treat people; lifts without a status: only their hours', () => with_({ here: SELVA }, async (a, p) => {
  await p.click('#btnGps'); await p.click('#tabSos'); await p.waitForSelector('#sosMed .item'); const med = await p.$$eval('#sosMed .item', (l) => l.map((e) => e.textContent)); assert.equal(med.length, 4); assert.ok(med.filter((x) => /AED|efibrillator/.test(x)).length === 1, med.join(' | '));
  await p.click('#btnClose'); await p.click('#tabLifts'); await p.waitForSelector('#statusNone'); assert.equal(await p.$('#liftState'), null); assert.ok(!/unknown/i.test(await text(a, '#liftList li:first-child'))); assert.ok(await p.$('#statusRefresh'));
}));

test('at five sharing, tracker and position switch themselves off, with one message; another hour can be chosen, also while they run', () => two(async (a, b) => {
  const state = (x) => x.state('async (S) => [(await import(new URL("js/friends.js", document.baseURI).href)).sharing(), !!S.track, S.gps]'); assert.match(await text(a, '#shareOk'), /until 17:00/); assert.equal(await a.page.inputValue('#offAt'), '17:00'); await a.page.click('#btnClose'); await a.page.click('#btnTrack');
  await clock(a, '2026-12-28T15:59:20Z'); await a.page.waitForTimeout(700); assert.deepEqual(await state(a), [true, true, 'on']); await clock(a, '2026-12-28T16:00:05Z'); assert.deepEqual(await a.until(() => state(a), (x) => !x[0]), [false, false, 'off']); assert.match(await text(a, '#toast'), /It is 17:00: tracker and sharing have switched themselves off/); await b.page.waitForSelector('.pal', { state: 'detached' });
  assert.equal(await a.page.evaluate(() => localStorage.getItem('ski.track')), null); assert.ok(await a.page.evaluate(() => localStorage.getItem('ski.day')) !== undefined);
  // Bruno chooses half past six while he shares, then an hour that is over
  await b.page.fill('#offAt', '18:30'); await b.page.$eval('#offAt', (e) => e.blur()); assert.match(await b.until(() => text(b, '#shareOk'), (x) => /18:30/.test(x)), /until 18:30/); assert.equal(await b.page.evaluate(() => localStorage.getItem('ski.offAt')), '1110'); await clock(b, '2026-12-28T16:20Z'); await b.page.waitForTimeout(5500); assert.equal((await state(b))[0], true); await b.page.fill('#offAt', '16:00'); await b.page.$eval('#offAt', (e) => e.blur()); assert.equal((await b.until(() => state(b), (x) => !x[0]))[0], false);
  // whoever starts later gets three hours, and is told until when
  await b.page.click('#shareOn'); await b.page.waitForSelector('#shareOk'); assert.match(await text(b, '#shareOk'), /until 20:2\d/); assert.match(await text(b, '.offat'), /Today at 20:2\d/);
}));

test('the guidance goes on after five, only sharing and the tracker end', () => two(async (a) => {
  await a.page.click('#btnClose'); await a.page.click('#btnSearch'); await a.page.fill('#q', 'Emilio Comici'); await a.page.waitForTimeout(200); await a.page.click('#results li:first-child button'); await a.page.click('#goHere'); await a.page.waitForSelector('#startNav'); await a.start(); await clock(a, '2026-12-28T16:00:05Z');
  await a.until(() => a.state('async () => (await import(new URL("js/friends.js", document.baseURI).href)).sharing()'), (x) => !x); assert.deepEqual(await a.state((S) => [!!S.nav, S.gps]), [true, 'on']); assert.match(await a.until(() => text(a, '#toast'), Boolean), /It is 17:00: your position is no longer shared/);
}));

test('my season: yesterday goes into it by itself, today is in it at once, and it is deleted with two taps', () => {
  const F = (dist, top, runs) => ({ top, dist, down: 4000, ski: 3600, lifts: 9, runs }), season = { '2026-12-26': F(21400, 15, 11), '2026-02-10': F(9000, 12, 4) }, day = { date: '2026-12-27', ...F(30200, 21.2, 17), topAt: 1, rode: 0, part: 0, partAt: 0 };
  return with_({ prefs: { season, day } }, async (a, p) => {
    const kept = () => p.evaluate(() => JSON.parse(localStorage.getItem('ski.season'))); assert.deepEqual(Object.keys(await kept()).sort(), ['2026-02-10', '2026-12-26', '2026-12-27'], 'the day before is not lost when the app is opened on the next one'); assert.equal(await p.evaluate(() => localStorage.getItem('ski.day')), null);
    await p.click('#btnMenu'); await p.click('#menuDay'); assert.match(await text(a, '#sheetTitle'), /My day/); await p.click('#dayOrSeason [data-value=season]'); assert.match(await text(a, '#sheetTitle'), /My season/); assert.equal(await text(a, '#skiDays'), '2'); assert.match(await text(a, '#sheet .facts'), /Skied ?52 km.*Down ?8,000 m.*Runs ?28.*Lifts ?18.*76 km\/h/);
    assert.deepEqual(await p.$$eval('[data-day]', (l) => l.map((x) => x.dataset.day)), ['2026-12-27', '2026-12-26']); assert.match(await text(a, '[data-day="2026-12-27"]'), /27 Dec.*30 km, 4,000 m, 17 runs.*76 km\/h/);
    await p.click('#winters [data-value="2025/26"]'); assert.equal(await text(a, '#skiDays'), '1'); await p.click('#winters [data-value="2026/27"]');
    // What is skied today is in it at once, and the night changes nothing but the list.
    await p.evaluate(() => localStorage.setItem('ski.day', JSON.stringify({ date: '2026-12-28', top: 18, topAt: 1, dist: 12000, down: 2000, ski: 1500, lifts: 4, runs: 6, rode: 0, part: 0, partAt: 0 }))); await p.reload(); await a.ready();
    await p.click('#btnMenu'); await p.click('#menuDay'); assert.match(await text(a, '#topSpeed'), /65 km/); await p.click('#dayOrSeason [data-value=season]'); assert.equal(await text(a, '#skiDays'), '3'); assert.equal(Object.keys(await kept()).length, 3); await clock(a, '2026-12-29T08:00Z'); await wake(a); await p.click('#dayOrSeason [data-value=day]'); assert.equal(await text(a, '#topSpeed'), '–'); await p.click('#dayOrSeason [data-value=season]'); assert.equal(await text(a, '#skiDays'), '3'); assert.equal(Object.keys(await kept()).length, 4);
    await p.click('#seasonReset'); assert.equal(await text(a, '#skiDays'), '3'); assert.match(await text(a, '#seasonReset'), /Tap again/); await p.click('#seasonReset'); assert.equal(await text(a, '#skiDays'), '1', 'the other winter stays'); assert.deepEqual(Object.keys(await kept()), ['2026-02-10']);
    assert.ok(!/1[12]\.\d{3}|46\.\d{3}/.test(await p.evaluate(() => JSON.stringify({ ...localStorage }))), 'no place in it');
  });
});

test('the picture of the day and of the season: shared as a file with one tap, saved where a phone cannot share, and nothing of the way is kept', () => {
  const F = (dist, top, runs) => ({ top, dist, down: 4100, ski: 3600, lifts: 9, runs }), season = { '2026-12-26': F(21400, 15, 11), '2026-12-27': F(30200, 21.2, 17) }, day = { date: '2026-12-28', ...F(12300, 18, 6), topAt: 1, rode: 0, part: 0, partAt: 0 };
  return with_({ prefs: { season, day }, init: 'window.__files = []; navigator.canShare = () => !window.__cannot; navigator.share = async (x) => { window.__files.push(x); if (window.__no) throw new DOMException("no", "AbortError"); };' }, async (a, p) => {
    const pixel = (x, y) => p.evaluate(([x, y]) => { const i = document.getElementById('cardPic'), c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return [...g.getImageData(x, y, 1, 1).data.slice(0, 3)]; }, [x, y]), blue = ([r, g, b]) => r < 60 && g < 140 && b > 110;
    await a.state('async (S) => { const l = S.net.lifts.find((x) => /Ciampinoi/i.test(x.name)).line, { wayDone } = await import(new URL("js/day.js", document.baseURI).href), far = [l[0][0] - 0.2, l[0][1] + 0.1]; wayDone().push([far, [far[0] + 0.001, far[1]], [far[0] + 0.002, far[1]], ...l]); window.__far = far; }');
    await p.click('#btnMenu'); await p.click('#menuDay'); await p.click('#dayShare'); await p.waitForSelector('#cardPic'); assert.deepEqual(await p.$eval('#cardPic', (i) => i.decode().then(() => [i.naturalWidth, i.naturalHeight])), [1080, 1350]); assert.match(await p.getAttribute('#cardPic', 'alt'), /28 December 2026, Skied today: 12 km, Down 4,100 m, Runs 6, Lifts 9, Top speed 65 km\/h/);
    assert.ok(blue(await pixel(20, 20)), 'sky');
    const marks = () => p.evaluate(() => { const i = document.getElementById('cardPic'); if (!i) return -1; const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(80, 840, 920, 350).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k] < 60 && d[k + 1] < 140 && d[k + 2] > 140) n++; return n; }); assert.ok(await marks() > 800, 'the lift is drawn, and large: the far end of the valley is not in the picture');
    await p.click('#cardGo'); const shared = await p.evaluate(async () => { const f = window.__files[0].files[0], b = new Uint8Array(await f.arrayBuffer()); return { keys: Object.keys(window.__files[0]), n: window.__files.length, name: f.name, type: f.type, size: b.length, exif: String.fromCharCode(...b.slice(0, 400)).includes('Exif') }; }); assert.deepEqual({ ...shared, size: shared.size > 40000 && shared.size < 900000 }, { keys: ['files'], n: 1, name: 'ski-2026-12-28.jpg', type: 'image/jpeg', size: true, exif: false });
    await p.click('#cardWay'); await a.until(marks, (n) => n === 0, 8000); assert.equal(await marks(), 0, 'without the way, if one likes'); await p.evaluate(() => { window.__no = 1; }); await p.click('#cardGo'); assert.equal(await p.evaluate(() => window.__files.length), 2, 'given up: nothing else happens');
    await p.click('#btnBack'); assert.match(await text(a, '#sheetTitle'), /My day/); await p.click('#dayOrSeason [data-value=season]'); await p.click('#seasonShare'); await p.waitForSelector('#cardPic'); assert.match(await p.getAttribute('#cardPic', 'alt'), /Season 2026\/27, Skied in 3 days: 64 km, Down 12,300 m, Runs 34, Lifts 27, Top speed 76 km\/h/); await p.click('#btnBack'); assert.equal(await text(a, '#skiDays'), '3');
    await p.evaluate(() => { window.__cannot = 1; }); await p.click('#seasonShare'); await p.waitForSelector('#cardPic'); assert.match(await text(a, '#cardGo'), /Save the picture/); const [file] = await Promise.all([p.waitForEvent('download'), p.click('#cardGo')]); assert.equal(file.suggestedFilename(), 'ski-2026-12-28.jpg');
    const kept = await p.evaluate(() => JSON.stringify({ ...localStorage })); assert.ok(!/1[12]\.\d{3}|46\.\d{3}/.test(kept), kept);
  });
});

test('weather and webcams: asked for the area and never for the place, readable without a signal, and not asked again before there is news', () => {
  const at = '2026-12-28T10:35Z', asked = [], sky = (url) => { asked.push(url); return met('2026-12-28T10:00Z', (h) => (/altitude=2373/.test(url) ? { c: -8.2, wind: 14, dir: 315, sym: 'heavysnow', mm: 2 } : { c: h < 20 ? -3.4 : -6, wind: 3, dir: 225, sym: h < 4 ? 'lightsnow' : 'clearsky_day', mm: h < 4 ? 1 : 0 })); };
  return with_({ here: SELVA, weather: sky, weatherUntil: Date.parse(at) + 7200000 }, async (a, p) => {
    await p.click('#btnGps'); await p.waitForSelector('.me svg'); assert.equal(asked.length, 0, 'nothing before somebody wants to see it'); await p.click('#tabLifts'); assert.match(await text(a, '#toWeather'), /Weather and webcams.*Val Gardena/); assert.equal(asked.length, 0);
    await p.click('#toWeather'); assert.equal(await a.until(() => text(a, '#wxTemp'), Boolean), '−3°'); assert.match(await text(a, '.wxnow'), /Light snow ?Wind 11 km\/h from SW/); assert.equal(await p.$('#wxStrong'), null); assert.match(await text(a, '#wxDays'), /Today ?\d cm of snow ?−3° \/ −3°.*Tue 29.*−6° \/ −6°/); assert.match(await text(a, '#sheet .body'), /Forecast of 11:00 for 2242 m\. MET Norway \(CC BY 4\.0\)/);
    assert.deepEqual(asked, ['https://api.met.no/weatherapi/locationforecast/2.0/compact?altitude=2242&lat=46.5387&lon=11.7524'], 'the point of the area'); await p.waitForSelector('#cams .cam'); assert.ok(await p.locator('#cams .cam').count() > 8); assert.ok((await p.$$eval('#cams a', (l) => l.every((x) => x.target === '_blank' && /noopener/.test(x.rel) && x.href.startsWith('https://')))));
    await p.click('#wxArea [data-value=fassa]'); assert.match(await a.until(() => text(a, '.wxnow'), (x) => /Heavy/.test(x)), /−8° ?Heavy snow ?Wind 50 km\/h from NW/); assert.match(await text(a, '#wxStrong'), /Strong wind today/); assert.match(await text(a, '#wxDays'), /wind 50 km\/h/); assert.equal(asked.length, 2);
    await p.click('#wxArea [data-value=gardena]'); assert.equal(await text(a, '#wxTemp'), '−3°'); await p.click('#btnBack'); assert.match(await text(a, '#toWeather'), /−3°, light snow ?Weather and webcams, Val Gardena/); assert.equal(asked.length, 2, 'still fresh');
    // the lift has its camera; without a signal the last forecast is still there, with its time, and the cameras are links only
    await p.click('#btnClose'); await p.click('#btnSearch'); await p.fill('#q', 'Furnes Seceda'); await p.waitForTimeout(200); await p.click('#results li:first-child button'); assert.match(await a.until(() => text(a, '#liftCam'), Boolean), /Webcam ?Seceda/); await p.click('#btnClose');
    await p.reload(); await a.ready(); await clock(a, '2026-12-28T12:10Z'); await p.click('#btnMenu'); await p.click('#menuWeather'); await p.click('#wxArea [data-value=gardena]'); await p.waitForSelector('#cams'); await a.context.setOffline(true); await p.click('#wxArea [data-value=fassa]'); await p.click('#wxArea [data-value=gardena]'); assert.equal(await text(a, '#wxTemp'), '−3°'); assert.match(await text(a, '#sheet .body'), /Forecast of 11:00/); await p.waitForSelector('[data-cam]'); assert.equal(await p.$('#cams'), null); const n = asked.length;
    await p.click('#wxArea [data-value=cortina]'); assert.match(await text(a, '#wxNone'), /No signal/); await clock(a, '2026-12-29T11:30Z'); await p.click('#wxArea [data-value=gardena]'); assert.match(await text(a, '#wxNone'), /No signal/, 'a day old: not shown any more'); assert.equal(asked.length, n); await a.context.setOffline(false);
    const kept = await p.evaluate(() => localStorage.getItem('ski.meteo')); assert.ok(kept.length < 30000 && !/11\.76|46\.555/.test(kept), String(kept.length)); assert.ok(!a.requests.some((u) => u.includes('11.7606') || u.includes('46.5558')));
  });
});
