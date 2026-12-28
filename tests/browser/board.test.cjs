// The board of a group: the ranking of the day and the meeting point; and what makes friends easy to find. Several phones, with the relays played by the test.
const test = require('node:test'), assert = require('node:assert/strict'), { launch, relay } = require('./helpers.cjs');
const AT = '2026-12-28T10:35Z', PREFS = { intro: 1, lang: 'en', max: 3 }, HERE = { Anna: { lon: 11.75106, lat: 46.53199 }, Bruno: { lon: 11.84434, lat: 46.48815 }, Carla: { lon: 11.87, lat: 46.55 } };
const text = (a, s) => a.page.$eval(s, (e) => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => ''), to = (a, id) => a.page.click(id), kept = (a) => a.page.evaluate(() => JSON.parse(localStorage.getItem('ski.group')));
const open = async (hub, name, more = {}) => { const a = await launch({ at: AT, here: HERE[name], relay: hub, ...more, prefs: { ...PREFS, ...more.prefs } }); await a.open(); a.name = name; return a; };
const day = (top, runs, dist, down, date = '2026-12-28') => ({ day: { date, top: top / 3.6, topAt: Date.parse('2026-12-28T08:40Z'), dist, down, ski: 3000, lifts: 7, runs } });
const found = async (a) => { await to(a, '#btnFriends'); await a.page.fill('#myName', a.name); await a.page.fill('#groupName', 'Ski'); await to(a, '#newGroup'); await a.page.waitForSelector('#shareOk'); return (await text(a, '#groupCode')).trim(); };
const join = async (a, code) => { await to(a, '#btnFriends'); await a.page.fill('#myName', a.name); await a.page.fill('#code', code); await to(a, '#join'); await a.page.waitForSelector('#shareOk'); };
const ranks = (a) => a.page.$$eval('.item.rank', (l) => l.map((e) => e.textContent.replace(/\s+/g, ' ').trim()).join(' | ')), end = (all) => Promise.all(all.map((x) => x.close())), alive = (...all) => { for (const a of all) assert.deepEqual(a.errors, [], a.name); };
/** What lies on the board, read with the code: nobody else can. */
const board = async (hub, code, date = '2026-12-28') => { const { openRoom, unseal, readCode } = await import('../../docs/js/relay.js'), room = await openRoom(readCode(code), 'x', date), out = []; for (const { e } of hub.log) if (e.tags[0][1] === room.board.room) out.push(await unseal(room.board, e.pubkey, e.content)); return out; };

test('the ranking of the day: only whoever takes part is in it, in the right order, also in the evening and after a restart; no place goes with it', async () => {
  const hub = relay(), all = []; try {
    const [a, b, c] = all.push(...await Promise.all([open(hub, 'Anna', { prefs: day(71, 9, 21400, 4870) }), open(hub, 'Bruno', { prefs: day(84, 7, 18800, 4210) }), open(hub, 'Carla', { prefs: day(52, 11, 24100, 5230) })])) && all, code = await found(a); await join(b, code); await join(c, code);
    assert.deepEqual(await board(hub, code), [], 'nobody takes part unasked'); await to(a, '#rank'); assert.match(await text(a, '#sheet'), /Nobody is in it yet/); assert.equal(await a.page.getAttribute('#rankOn', 'aria-checked'), 'false');
    await to(b, '#rank'); await to(b, '#rankOn'); assert.equal(await a.until(() => ranks(a), Boolean), '1Bruno84 km/h', 'seen also by those who do not take part'); await to(a, '#rankOn'); assert.equal(await b.until(() => ranks(b), (x) => /Anna/.test(x)), '1Bruno (you)84 km/h | 2Anna71 km/h'); await to(c, '#rank'); await to(c, '#rankOn'); await a.until(() => ranks(a), (x) => /Carla/.test(x));
    for (const [k, want] of [['runs', '1Carla11 | 2Anna (you)9 | 3Bruno7'], ['dist', '1Carla24 km | 2Anna (you)21 km | 3Bruno19 km'], ['down', '1Carla5,230 m | 2Anna (you)4,870 m | 3Bruno4,210 m'], ['top', '1Bruno84 km/h | 2Anna (you)71 km/h | 3Carla52 km/h']]) { await to(a, `#rankBy [data-value=${k}]`); assert.equal(await ranks(a), want); }
    await to(a, '#btnBack'); assert.match(await text(a, '#rank'), /Top speed: Bruno, 84 km\/h/);
    const notes = await board(hub, code); assert.ok(notes.length >= 3); assert.ok(!/46\.|11\.[78]|"p"/.test(JSON.stringify(notes)), 'numbers and a name, no place'); assert.ok(!/Anna|Bruno|"f"/.test(JSON.stringify(hub.log)));
    // no longer taking part: gone from the list of the others
    await to(c, '#rankOn'); await to(a, '#rank'); assert.equal(await a.until(() => ranks(a), (x) => !/Carla/.test(x)), '1Bruno84 km/h | 2Anna (you)71 km/h');
    // in the evening nobody shares any more, and the ranking is still there; also for a phone that starts again
    await to(b, '#btnBack'); await to(b, '#shareOn'); await b.page.waitForTimeout(600); await to(a, '#btnBack'); await to(a, '#shareOn'); const later = await open(hub, 'Anna', { at: '2026-12-28T20:30Z', prefs: { ...day(71, 9, 21400, 4870), group: await kept(a) } }); all.push(later);
    await to(later, '#btnFriends'); assert.equal(await later.page.getAttribute('#shareOn', 'aria-checked'), 'false'); await to(later, '#rank'); assert.match(await later.until(() => ranks(later), (x) => /Bruno/.test(x)), /^1BrunoAt \d\d:\d\d84 km\/h \| 2Anna \(you\)71 km\/h$/); assert.equal(await later.state('async () => (await import(new URL("js/friends.js", document.baseURI).href)).sharing()'), false);
    // the next day begins empty
    const next = await open(hub, 'Anna', { at: '2026-12-29T08:30Z', prefs: { group: await kept(later), ...day(71, 9, 21400, 4870) } }); all.push(next); hub.now = Date.parse('2026-12-29T08:30Z') / 1000; await to(next, '#btnFriends'); await to(next, '#rank'); await next.page.waitForTimeout(900); assert.equal(await ranks(next), '–Anna (you)–'); alive(...all);
  } finally { await end(all); }
});

test('the tracker feeds the ranking also without sharing the position', async () => {
  const hub = relay(), all = []; try {
    const [a, b] = all.push(...await Promise.all([open(hub, 'Anna', { prefs: day(40, 2, 5000, 900) }), open(hub, 'Bruno')])) && all, code = await found(a); await join(b, code); await to(a, '#rank'); await to(a, '#rankOn'); await to(a, '#btnBack'); await to(a, '#shareOn'); await to(a, '#btnClose'); await to(b, '#rank'); assert.match(await b.until(() => ranks(b), Boolean), /Anna40 km\/h/);
    const places = hub.log.length; await to(a, '#btnTrack'); await a.page.waitForSelector('#trkStop'); await a.state('async () => { const d = await import(new URL("js/day.js", document.baseURI).href), { Tally } = await import(new URL("js/tally.js", document.baseURI).href), add = Tally.prototype.figures; Tally.prototype.figures = function () { return { ...add.call(this), top: 20, runs: 3 }; }; return d.figures().top; }'); await to(a, '#trkStop');
    assert.match(await b.until(() => ranks(b), (x) => /72/.test(x)), /Anna72 km\/h/); const { openRoom, readCode } = await import('../../docs/js/relay.js'), room = await openRoom(readCode(code), 'x', '2026-12-28'); assert.ok(hub.log.slice(places).every((x) => x.e.tags[0][1] === room.board.room), 'only the figures went out, no position'); alive(a, b);
  } finally { await end(all); }
});

test('a meeting point: one sets it, everybody sees it on the map and is told; the last word counts; it works without signal and survives a restart', async () => {
  const hub = relay(), all = []; try {
    const [a, b] = all.push(...await Promise.all([open(hub, 'Anna'), open(hub, 'Bruno')])) && all, code = await found(a); await join(b, code); await to(b, '#btnClose');
    await to(a, '#meet'); assert.match(await a.until(() => text(a, '#results li:first-child'), Boolean), /Piz Sella.*20 m/, 'the nearest huts come first'); await a.page.fill('#q', 'Emilio Comici'); await a.page.waitForTimeout(200); await to(a, '#results li:first-child button'); assert.equal(await a.page.inputValue('#meetTime'), '12:00', 'a full or half hour that can still be reached'); await a.page.fill('#meetTime', '12:30'); await to(a, '#meetTell');
    assert.match(await b.until(() => text(b, '#toast'), (x) => /Meet/.test(x)), /Anna: Meet at 12:30, .*Comici/); assert.match(await b.until(() => b.page.$$eval('.pal', (l) => l.map((e) => e.getAttribute('aria-label')).join()), (x) => /Meet/.test(x)), /Meet at 12:30, .*Comici/); assert.match(await a.until(() => text(a, '#toast'), (x) => /knows/.test(x)), /The group knows/);
    await to(b, '#btnFriends'); assert.match(await text(b, '#meet'), /Comici.*Meet at 12:30, set by Anna.*km/); await to(b, '#meet'); assert.match(await text(b, '#sheet'), /Directions.*Distance.*km.*In.*55 min/); await to(b, '#goHere'); await b.page.waitForSelector('#startNav'); assert.match(await text(b, '#sheetTitle'), /Comici/);
    // Bruno changes it from the page of a hut; Anna is told. The last word counts, whoever said it
    await to(b, '#btnClose'); await b.page.evaluate(() => window.__clock(Date.parse('2026-12-28T10:37Z'))); await to(b, '#btnSearch'); await b.page.fill('#q', 'Rifugio Fodom'); await b.page.waitForTimeout(200); await to(b, '#results li:first-child button'); await to(b, '#meetHere'); await b.page.fill('#meetTime', ''); await to(b, '#meetTell'); assert.match(await a.until(() => text(a, '#toast'), (x) => /Bruno/.test(x)), /Bruno: Meeting point, .*Fodom/); assert.match(await a.until(() => text(a, '#meet'), (x) => /Fodom/.test(x)), /Fodom.*Meeting point, set by Bruno/);
    // without signal: it holds here at once, waits, and goes out after a restart
    hub.down = true; hub.cut(); await a.page.evaluate(() => window.__clock(Date.parse('2026-12-28T10:40Z'))); await to(a, '#meet'); await to(a, '#meetCancel'); assert.match(await a.until(() => text(a, '#meet'), (x) => /Set/.test(x)), /Set a meeting point/); assert.match(await a.until(() => text(a, '#waitNet'), Boolean), /\S/); assert.equal((await kept(a)).due, 2); const store = await a.page.evaluate(() => Object.fromEntries(['group', 'post'].map((k) => [k, JSON.parse(localStorage.getItem(`ski.${k}`))]))); await a.close();
    hub.down = false; const later = await open(hub, 'Anna', { at: '2026-12-28T10:45Z', prefs: store }); all.push(later); await later.until(() => kept(later), (g) => !g.due); assert.equal((await kept(later)).due, undefined); assert.match(await b.until(() => text(b, '#toast'), (x) => /called off/.test(x), 60000), /Anna has called off the meeting at .*Fodom/); assert.equal((await kept(b)).meet.x, 1); assert.ok(!/11\.84434|46\.48815|11\.75106/.test(JSON.stringify([await kept(b), await kept(later), await board(hub, code)])), 'a place on the map, never where somebody stands'); alive(b, later);
  } finally { await end(all); }
});

test('where a friend is: the lift, the hut or the run; whoever has the app twice is there once; colours differ; a friend who moves on is a button', async () => {
  const hub = relay(), all = []; try {
    const [a, b, c] = all.push(...await Promise.all([open(hub, 'Anna'), open(hub, 'Bruno'), open(hub, 'Carla')])) && all, code = await found(a); await join(b, code); await join(c, code); const list = () => a.page.$$eval('#sheet .item:has(.friend)', (l) => l.map((e) => e.textContent.replace(/\s+/g, ' ')).join(' | '));
    assert.match(await a.until(list, (x) => /Bruno.*Carla/.test(x)), /BrunoNow, blue piste Alpenrose \(46\).*CarlaNow, Bar del Lago/); assert.equal(new Set(await a.page.$$eval('.sign.friend', (l) => l.map((e) => e.style.cssText))).size, 2);
    // Bruno rides a lift: his own phone knows which one
    const ride = await b.state((S, t0) => { const l = S.net.lifts.find((x) => /Comici I$/.test(x.name)), [p, q] = [l.line[0], l.line.at(-1)], v = l.len / l.min / 60; return Array.from({ length: 45 }, (_, i) => { const k = Math.min(0.9, (v * i * 2) / l.len); return { time: t0 + i * 2000, lon: p[0] + (q[0] - p[0]) * k, lat: p[1] + (q[1] - p[1]) * k }; }); }, Date.parse('2026-12-28T10:35:10Z'));
    await b.run(ride); assert.match(await a.until(list, (x) => /on the/.test(x)), /BrunoNow, on the chairlift Comici I/);
    // Bruno also joined with the browser in the morning: that old mark is not shown beside the new one
    const { openRoom, seal, readCode } = await import('../../docs/js/relay.js'), secp = await import('../../docs/vendor/secp256k1.js'), hex = (x) => Buffer.from(x).toString('hex'), room = await openRoom(readCode(code), 'e'.repeat(32), '2026-12-28'), pubkey = hex(secp.schnorr.getPublicKey(room.secret));
    const old = async (name, at, seen) => { const t = Date.parse(seen) / 1000, e = { pubkey, created_at: t, kind: hub.log[0].e.kind, tags: [['d', room.room], ['expiration', String(t + 9000)]], content: await seal(room, pubkey, { v: 1, n: name, t: Date.parse(at) / 1000, u: Date.parse('2026-12-28T19:00Z') / 1000, p: [11.9, 46.6, 9, 1500] }) }, id = require('node:crypto').createHash('sha256').update(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content])).digest(); hub.give({ ...e, id: hex(id), sig: hex(await secp.schnorr.signAsync(id, room.secret)) }); };
    await old('bruno', '2026-12-28T09:50Z', '2026-12-28T10:35:40Z'); await a.page.waitForTimeout(700); assert.equal((await list()).match(/bruno/gi).length, 1); assert.equal(await text(a, '#btnFriends i'), '2'); await old('Dario', '2026-12-28T09:50Z', '2026-12-28T10:35:45Z'); assert.match(await a.until(list, (x) => /Dario/.test(x)), /Dario/, 'somebody else is shown, also with an old position');
    // Anna goes to Carla, who moves on: the note stays, and one tap brings the way to the new place
    await a.page.locator('#sheet .item:has(.friend)', { hasText: 'Carla' }).click(); assert.equal(await a.page.$('#takeOut'), null); await to(a, '#goHere'); await a.page.waitForSelector('#startNav'); await a.start(); assert.equal(await a.page.$('#follow'), null);
    await c.page.evaluate((at) => { window.__clock(at); window.__fix({ lon: 11.87578, lat: 46.54605 }); }, Date.parse('2026-12-28T10:37:50Z')); await a.page.waitForSelector('#follow'); assert.match(await text(a, '#follow'), /Carla is somewhere else now.*Tap for the way there/); await a.page.waitForTimeout(6000); assert.ok(await a.page.$('#follow'), 'it stays'); await to(a, '#follow'); await a.page.waitForSelector('#follow', { state: 'detached' }); assert.ok(await a.page.$('#navText')); assert.deepEqual(await a.state((S) => [S.nav.gone, ...S.nav.to.p, ...S.routeTo.p].slice(1)), [11.87578, 46.54605, 11.87578, 46.54605], 'the way to where Carla is now'); alive(a, b, c);
  } finally { await end(all); }
});

test('the next morning one tap goes on with the same group; "no" is asked only once a day; a valid code typed beside "Create a group" joins', async () => {
  const hub = relay(), all = []; try {
    const a = await open(hub, 'Anna'); all.push(a); const code = await found(a); await to(a, '#shareOn'); const g = await kept(a), next = (more = {}) => open(hub, 'Anna', { at: '2026-12-29T07:40Z', prefs: { group: { ...g, ...more } } });
    const [b, c] = all.push(...await Promise.all([next(), next()])) && all.slice(1); assert.match(await text(b, '#again'), /Share your position with Ski again today\?/); await b.page.click('#again button:nth-of-type(1)'); await b.until(() => b.state('async () => (await import(new URL("js/friends.js", document.baseURI).href)).friends.state'), (x) => x === 'on'); assert.equal(await b.page.$('#again'), null);
    const n = hub.log.length; await c.page.click('#again button:nth-of-type(2)'); await c.page.waitForSelector('#again', { state: 'detached' }); assert.equal((await kept(c)).not, '2026-12-29'); assert.equal(hub.log.length, n); assert.equal(await a.page.$('#again'), null, 'not on the same day');
    const d = await open(hub, 'Carla'); all.push(d); await to(d, '#btnFriends'); await d.page.fill('#myName', 'Carla'); await d.page.fill('#code', code); await to(d, '#newGroup'); await d.page.waitForSelector('#shareOk'); assert.equal((await kept(d)).code, code.replace(/-/g, '')); assert.equal((await kept(d)).adm, undefined); alive(...all);
  } finally { await end(all); }
});

test('whoever is taken out gets nothing more from the board, and is gone from the ranking of the others; the look at the door comes first', async () => {
  const hub = relay(), all = []; try {
    const [a, b, c] = all.push(...await Promise.all([open(hub, 'Anna'), open(hub, 'Bruno', { prefs: day(86, 9, 18800, 4210) }), open(hub, 'Carla', { prefs: day(99, 3, 9000, 2000) })])) && all, code = await found(a); await join(b, code); await join(c, code);
    for (const x of [b, c]) { await to(x, '#rank'); await to(x, '#rankOn'); } await b.until(() => ranks(b), (x) => /Carla/.test(x)); await to(b, '#btnBack'); await to(b, '#shareOn'); await b.until(() => kept(b), (g) => !g.due); await to(b, '#btnClose'); await to(b, '#btnTrack'); await b.page.waitForTimeout(21000); // his look at the door is over
    // Bruno only has the tracker on, and does not know that the code has changed
    await to(a, '#manage'); await a.page.waitForSelector('[data-member=Carla]'); await to(a, '[data-member=Carla]'); await to(a, '#doIt'); const fresh = (await a.until(() => text(a, '#groupCode'), (x) => x && x !== code)).trim(), start = hub.log.length; assert.equal((await kept(b)).code, code.replace(/-/g, ''));
    const old = async () => (await board({ log: hub.log.slice(start) }, code)).length; await to(b, '#btnSearch'); await b.page.fill('#q', 'Rifugio Fodom'); await b.page.waitForTimeout(200); await to(b, '#results li:first-child button'); await to(b, '#meetHere'); await b.page.fill('#meetTime', '15:00'); await to(b, '#meetTell');
    await b.until(() => kept(b), (g) => g.code === fresh.replace(/-/g, '') && !g.due); assert.match(await a.until(() => text(a, '#meet'), (x) => /Fodom/.test(x)), /Fodom.*Meet at 15:00, set by Bruno/); assert.equal(await old(), 0, 'nothing lies where the old code opens'); assert.ok(!/Fodom/.test(await text(c, '#toast')) && !(await kept(c)).meet);
    if (!await b.page.$('#rank')) await to(b, '#btnFriends'); await to(b, '#rank'); assert.equal(await ranks(b), '1Bruno (you)86 km/h'); assert.match(await b.until(() => text(b, '#sheet'), (x) => /Bruno/.test(x)), /86/); alive(a, b, c);
  } finally { await end(all); }
});

test('a time that is over is refused, and the field stays while a friend moves', async () => {
  const hub = relay(), all = []; try {
    const [a, b] = all.push(...await Promise.all([open(hub, 'Anna'), open(hub, 'Bruno')])) && all, code = await found(a); await join(b, code); await a.until(() => a.page.$('.pal'), Boolean); await to(a, '#meet'); await a.page.waitForSelector('#results li button'); await to(a, '#results li:first-child button'); await a.page.fill('#meetTime', '09:00'); await to(a, '#meetTell'); assert.match(await text(a, '#toast'), /time is over/); assert.equal((await kept(a)).meet, undefined);
    await a.page.focus('#meetTime'); await a.page.evaluate(() => { window.field = document.querySelector('#meetTime'); }); await b.page.evaluate((at) => { window.__clock(at); window.__fix({ lon: 11.8455, lat: 46.4885 }); }, Date.parse('2026-12-28T10:36:30Z')); await a.until(() => a.state('async () => [...(await import(new URL("js/friends.js", document.baseURI).href)).friends.list.values()][0].p[0]'), (x) => x === 11.8455); await a.page.waitForTimeout(700); assert.deepEqual(await a.page.evaluate(() => [window.field.isConnected, document.activeElement === window.field]), [true, true]); alive(a, b);
  } finally { await end(all); }
});
