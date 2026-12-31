// Two phones in one group, with the relays played by the test: what they see of each other, what leaves the phone, and how it ends.
const test = require('node:test'), assert = require('node:assert/strict'), { launch, relay } = require('./helpers.cjs');
const ANNA = { lon: 11.75106, lat: 46.53199, ele: 2190.4 }, BRUNO = { lon: 11.84434, lat: 46.48815, ele: 2100 }, AT = '2026-12-28T09:00Z', PREFS = { intro: 1, lang: 'en' };
const text = (a, s) => a.page.$eval(s, (e) => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => '');
const pals = (a) => a.page.$$eval('.pal', (l) => l.map((e) => `${[...e.querySelectorAll('i')].map((x) => `${x.children[0].textContent}, ${x.children[1].textContent}`).join(' + ')}${e.classList.contains('old') ? ', old' : ''}`));
const move = (a, f, at) => a.page.evaluate(([f, at]) => { if (at) window.__clock(at); window.__fix(f); }, [f, at && Date.parse(at)]);
async function group(a, name) { await a.page.click('#btnFriends'); await a.page.fill('#myName', name); await a.page.click('#newGroup'); await a.page.waitForSelector('#shareOk'); return (await text(a, '#groupCode')).trim(); }

test('a group: made on one phone, joined on the other, both see each other; nothing readable leaves the phone; stop removes it', async () => {
  const hub = relay(), a = await launch({ at: AT, here: ANNA, prefs: PREFS, relay: hub }), b = await launch({ at: AT, here: BRUNO, prefs: PREFS, relay: hub });
  try {
    await Promise.all([a.open(), b.open()]); assert.equal(hub.log.length, 0, 'nothing is sent before it is switched on');
    assert.ok(!a.requests.some((u) => /secp256k1/.test(u)), 'the signing code is loaded only when it is needed');
    const code = await group(a, ' Anna  '); assert.match(code, /^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/); assert.match(await text(a, '#shareOk'), /until 17:00/);
    // the friend types the code in small letters, once wrong
    await b.page.click('#btnFriends'); await b.page.fill('#myName', 'Bruno'); await b.page.fill('#code', code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A')); await b.page.click('#join'); assert.match(await text(b, '#toast'), /not right/);
    await b.page.fill('#code', code.toLowerCase()); await b.page.click('#join'); await b.page.waitForSelector('#shareOk');
    assert.deepEqual(await a.until(() => pals(a), (x) => x.length), ['Bruno, now']); assert.deepEqual(await b.until(() => pals(b), (x) => x.length), ['Anna, now']);
    assert.match(await a.until(() => text(a, '#sheet .cells .item:has(.friend)'), (x) => /km/.test(x)), /Bruno.*Now.*\d(\.\d)? km/);
    // what the relays get: right signatures, one room, no name and no place, always the same size, gone after three hours
    assert.ok(hub.log.every((x) => x.good)); assert.equal(new Set(hub.log.map((x) => x.host)).size, 4); const raw = JSON.stringify(hub.log); assert.ok(!raw.includes(code.replace(/-/g, '')));
    // The sealed part is looked at as the bytes it is: written in letters for the journey, it spells "anna" by chance once in some fifty runs.
    for (const s of [JSON.stringify(hub.log.map((x) => ({ ...x, e: { ...x.e, content: '' } }))), ...hub.log.map((x) => Buffer.from(x.e.content, 'base64').toString('latin1'))]) assert.ok(!/anna|bruno|11\.75|11\.8|46\.53|46\.4/i.test(s), s);
    assert.equal(new Set(hub.log.map((x) => x.e.content.length)).size, 2, 'one size for positions, one for names'); assert.equal(new Set(hub.log.map((x) => x.e.tags[0][1])).size, 2); for (const { e } of hub.log) { const s = +e.tags.find((x) => x[0] === 'expiration')[1] - e.created_at; assert.ok(e.content.length < 550 ? s > 10700 && s <= 10800 : s === 30 * 86400, `${s}`); assert.equal(e.tags.length, 2); }
    // a friend moves on: seen after the pause between two notes
    const n = hub.log.length; await move(a, { ...ANNA, lat: 46.5325 }, '2026-12-28T09:00:05Z'); await a.page.waitForTimeout(400); assert.equal(hub.log.length, n, 'not more often than every 20 seconds');
    await move(a, { ...ANNA, lat: 46.53289 }, '2026-12-28T09:00:40Z'); await b.until(async () => { await b.page.click('#btnClose').catch(() => {}); return b.state('async () => { const { friends } = await import(new URL("js/friends.js", document.baseURI).href); return [...friends.list.values()][0].p[1]; }'); }, (x) => x === 46.53289);
    // directions to where the friend is, and the place is not written down
    await b.page.click('.pal'); await b.page.waitForSelector('#goHere'); assert.match(await text(b, '#sheet'), /Anna.*2190 m/); await b.page.click('#goHere'); if (await b.page.waitForSelector('#find, #startNav').then((e) => e.getAttribute('id')) === 'find') await b.page.click('#find');
    await b.page.waitForSelector('#startNav'); assert.match(await text(b, '#sheetTitle'), /^Anna, 10:00/); await b.start(); assert.equal(await b.page.evaluate(() => localStorage.getItem('ski.dest')), null);
    const stored = await b.page.evaluate(() => JSON.stringify({ ...localStorage })); assert.ok(!/46\.5|11\.7|Anna/.test(stored), stored);
    // stop: the note is replaced by an empty one, the friend disappears
    await a.page.click('#shareOn'); await a.page.waitForFunction(() => !document.querySelector('.pal')); assert.deepEqual(await b.until(() => pals(b), (x) => !x.length), []);
    const end = hub.log.length; await move(a, { ...ANNA, lat: 46.54 }, '2026-12-28T09:10:00Z'); await a.page.waitForTimeout(500); assert.equal(hub.log.length, end, 'nothing after stop');
    assert.deepEqual([...a.errors, ...b.errors], []);
  } finally { await Promise.all([a.close(), b.close()]); }
});

test('without signal the last position stays, with its age; it goes on by itself, and after a restart of the app too; in the evening it ends', async () => {
  const hub = relay(), a = await launch({ at: AT, here: ANNA, prefs: PREFS, relay: hub }); let b;
  try {
    await a.open(); const code = await group(a, 'Anna'); hub.down = true; hub.cut(); await move(a, { ...ANNA, lat: 46.535 }, '2026-12-28T09:12:00Z'); await a.page.waitForSelector('#shareQuiet', { timeout: 20000 }); assert.match(await text(a, '#shareQuiet'), /10:00/);
    hub.down = false; b = await launch({ at: '2026-12-28T09:12:00Z', here: BRUNO, prefs: { ...PREFS, group: { code: code.replace(/-/g, ''), me: 'c'.repeat(32), name: 'Bruno', until: Date.parse('2026-12-28T19:00Z') } }, relay: hub });
    await b.open(); // the app opens again and goes on until the time that was said
    assert.match((await b.until(() => pals(b), (x) => x.length))[0], /^Anna, (now|1[12] min ago, old)$/); await a.until(() => pals(a), (x) => x.length === 1); await a.page.waitForSelector('#shareOk');
    await a.until(() => pals(b), (x) => /now/.test(x[0]));
    await b.page.evaluate(() => window.__clock(Date.parse('2026-12-28T09:40:00Z'))); assert.match((await b.until(() => pals(b), (x) => /old/.test(x[0]), 15000))[0], /28 min ago, old/);
    await b.page.evaluate(() => window.__clock(Date.parse('2026-12-28T19:00:30Z'))); await b.page.waitForFunction(() => !document.querySelector('.fab.friends.on'), null, { timeout: 15000 }); assert.equal(JSON.parse(await b.page.evaluate(() => localStorage.getItem('ski.group'))).until, 0);
    assert.deepEqual([...a.errors, ...b.errors], []);
  } finally { await Promise.all([a.close(), b?.close()]); }
});

test('links: an invitation opens the group page, a sent place is shown with directions; the address is cleaned at once', async () => {
  const hub = relay(), a = await launch({ at: AT, here: ANNA, prefs: PREFS, relay: hub, init: 'navigator.share = async (x) => { window.__shared = x.text; };' });
  try {
    await a.open(); await a.page.click('#tabSos'); await a.page.click('#sosSend'); const msg = await a.until(() => a.page.evaluate(() => window.__shared), Boolean); assert.match(msg, /I am here: 46\.53199, 11\.75106 \(within 8 m\), at 10:00\./); assert.match(msg, /#p=46\.53199,11\.75106,\d{10}$/); await a.page.click('#btnClose');
    const url = msg.match(/http\S+/)[0]; await a.page.evaluate((h) => { location.hash = h; }, `${url.split('#')[1]},Bj%C3%B6rn%20%3Cb%3E`); await a.page.waitForSelector('#goHere'); assert.equal((await text(a, '#sheetTitle')).slice(0, 9), 'Björn <b>'); assert.ok(!a.page.url().includes('#')); assert.equal((await pals(a)).length, 1); await a.page.click('#btnClose');
    await a.page.evaluate(() => { location.hash = '#g=ABCDABCDABCD'; }); assert.match(await a.until(() => text(a, '#toast'), Boolean), /not right/);
    const code = await a.page.evaluate(async () => (await (await import(new URL('js/relay.js', document.baseURI).href)).newGroup()).code); await a.page.evaluate((c) => { location.hash = `#g=${c}`; }, code); await a.page.waitForSelector('#join'); assert.match(await text(a, '#sheetTitle'), new RegExp(`Invitation.*${code.slice(0, 4)}-`)); assert.ok(await a.page.$('#copyInvite')); assert.equal(hub.log.length, 0, 'opening a link shares nothing');
    await a.page.fill('#myName', 'Anna'); await a.page.click('#join'); await a.page.waitForSelector('#shareOk'); await a.page.click('#invite'); assert.ok((await a.page.evaluate(() => window.__shared)).endsWith(`#g=${code}`));
    await a.page.click('#leaveGroup'); assert.match(await text(a, '#leaveGroup'), /again/); assert.ok(await a.page.$('#groupCode'), 'one tap by mistake does not leave'); await a.page.click('#leaveGroup'); await a.page.waitForSelector('#newGroup'); assert.equal(await a.page.evaluate(() => localStorage.getItem('ski.group')), null); assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

const seen = async (hub, at, code, more = {}) => { const c = await launch({ at, here: BRUNO, prefs: { ...PREFS, group: { code: code.replace(/-/g, ''), me: 'd'.repeat(32), name: 'Carla', until: Date.parse(at) + 3600000, ...more } }, relay: hub }); await c.open(); return c; };
test('an old position is never shown as new: not after the app was opened again without a position, not after stop, not after eight in the evening', async () => {
  const hub = relay(), a = await launch({ at: AT, here: ANNA, prefs: PREFS, relay: hub }), open = [a];
  try {
    await a.open(); const code = await group(a, 'Anna'), g = JSON.parse(await a.page.evaluate(() => localStorage.getItem('ski.group'))); hub.down = true; hub.cut(); await a.close();
    // 40 minutes later in a hut: the app opens again and finds no position
    hub.down = false; const again = await launch({ at: '2026-12-28T09:40Z', here: null, prefs: { ...PREFS, group: g }, relay: hub }); open.push(again); await again.open(); await again.until(() => again.page.$('.fab.friends.on'), Boolean); await again.page.waitForTimeout(1500);
    const c = await seen(hub, '2026-12-28T09:41Z', code); open.push(c); assert.match((await c.until(() => pals(c), (x) => x.length))[0], /^Anna, 4[01] min ago, old$/);
    // one relay is out of reach at the moment of the stop: it still has the old position and hands it out later
    await move(again, { ...ANNA, lat: 46.534 }, '2026-12-28T09:42Z'); await c.until(() => pals(c), (x) => /now/.test(x[0])); hub.out.add('nos.lol'); hub.cut('nos.lol');
    await again.page.click('#btnFriends'); await again.page.click('#shareOn'); assert.deepEqual(await c.until(() => pals(c), (x) => !x.length), []); hub.out.delete('nos.lol'); await c.page.evaluate(() => dispatchEvent(new Event('online'))); await c.page.waitForTimeout(1500); assert.deepEqual(await pals(c), [], 'a relay that missed the stop brings nobody back');
    // position switched off in the menu: nobody is told where one is afterwards, whatever is tapped
    await again.page.click('#shareOn'); await c.until(() => pals(c), (x) => x.length); await again.page.click('#btnClose'); await again.page.click('#btnMenu'); await again.page.click('#gpsUse'); assert.deepEqual(await c.until(() => pals(c), (x) => !x.length), []); await again.page.click('#btnClose'); const n = hub.log.length; await again.page.click('#btnGps'); await move(again, { ...ANNA, lat: 46.536 }, '2026-12-28T09:50Z'); await again.page.waitForTimeout(600); assert.ok(!hub.log.slice(n).some((x) => x.e.pubkey !== hub.log[0].e.pubkey) && !(await pals(c)).length);
    // ten to eight the last position, then the phone goes into the pocket: nobody sees after eight where the evening is spent
    await again.page.click('#btnFriends'); await again.page.click('#shareOn'); await again.page.waitForSelector('#shareOk'); await move(again, { ...ANNA, lat: 46.541 }, '2026-12-28T15:50Z'); await again.page.waitForTimeout(800); hub.down = true; hub.cut(); await again.page.waitForTimeout(100); hub.down = false; const late = await seen(hub, '2026-12-28T15:55Z', code, { me: 'e'.repeat(32) }); open.push(late); assert.match((await late.until(() => pals(late), (x) => x.length))[0], /^Anna/); await late.page.evaluate(() => window.__clock(Date.parse('2026-12-28T16:05Z'))); assert.deepEqual(await late.until(() => pals(late), (x) => !x.length), []);
    assert.deepEqual([...again.errors, ...c.errors], []);
  } finally { await Promise.all(open.map((x) => x.close().catch(() => {}))); }
});
test('a slow first position: the page follows, and a message goes out with a second tap; places from yesterday or without a time are not taken for new', async () => {
  const hub = relay(), a = await launch({ at: AT, here: null, prefs: PREFS, relay: hub, init: `window.__tap = 0; addEventListener('click', () => { window.__tap = performance.now(); }, true); navigator.share = async (x) => { if (performance.now() - window.__tap > 1000) throw new DOMException('no tap', 'NotAllowedError'); window.__shared = x.text; }; navigator.clipboard.writeText = async () => { throw new DOMException('no tap', 'NotAllowedError'); };` });
  try {
    await a.open(); await a.page.click('#tabSos'); await a.page.click('#sosSend'); await a.page.waitForTimeout(1800); await move(a, ANNA); await a.page.waitForSelector('#sendNow'); assert.equal(await a.page.evaluate(() => window.__shared), undefined); await a.page.click('#sendNow'); assert.match(await a.until(() => a.page.evaluate(() => window.__shared), Boolean), /^I am here: 46\.53199, 11\.75106/);
    await a.page.click('#btnBack'); await a.page.evaluate(() => window.__clock(Date.parse('2026-12-28T09:44Z'))); await a.page.click('#sosSend'); await a.page.waitForSelector('#sendNow', { timeout: 20000 }); assert.match(await text(a, '#sheet .words'), /^I was here at 10:00/); await a.page.click('#btnClose');
    for (const [h, want] of [['#p=46.53199,11.75106,1798361700,Bruno', /Position received, .*27 Dec.*Not a fresh position/], ['#p=46.53199,11.75106', /time unknown.*Not a fresh position/], ['#p=46.53199,11.75106,9999999999,Bruno', /time unknown/], ['#p=45.46,9.19,1798361700,Bruno', /Outside the area/]]) { await a.page.evaluate((h) => { location.hash = h; }, h); assert.match(await a.until(() => text(a, '#sheet'), (x) => want.test(x), 8000), want); }
    await a.page.click('#spotGone'); assert.deepEqual(await pals(a), []); assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

/** One run of 1100 m with a known top speed, then a stop. */
async function descent(a) {
  const line = await a.state('(S) => S.net.edges.find((e) => !e.freeride && !e.foot && e.len > 1200 && S.net.nodes[e.a].ele - S.net.nodes[e.b].ele > 200).line');
  return a.page.evaluate(async (line) => { const { metres } = await import(new URL('js/net.js', document.baseURI).href), out = []; let m = 0, i = 1, before = 0; const at = [0]; for (let k = 1; k < line.length; k++) at.push(at[k - 1] + metres(...line[k - 1], ...line[k])); for (let s = 0; m < Math.min(1100, at.at(-1) - 5); s++) { while (at[i] < m) i++; const f = (m - at[i - 1]) / (at[i] - at[i - 1]), v = 5 + 10 * Math.sin(Math.PI * m / 1200); out.push({ lon: line[i - 1][0] + f * (line[i][0] - line[i - 1][0]), lat: line[i - 1][1] + f * (line[i][1] - line[i - 1][1]), accuracy: 5, speed: v, time: Date.parse('2026-12-28T09:01:00Z') + s * 1000 }); m += v; } const z = out.at(-1); for (let s = 1; s < 40; s++) out.push({ ...z, speed: 0, time: z.time + s * 1000 }); return out; }, line);
}
test('my day: the top speed of a run, kept as numbers only; the dark screen for the pocket', async () => {
  const a = await launch({ at: AT, here: null, prefs: PREFS });
  try {
    await a.open(); await a.page.click('#btnMenu'); await a.page.click('#menuDay'); await a.page.click('#dayGo'); await a.page.waitForSelector('#sheet', { state: 'detached' }); await a.page.click('#trkOpen');
    const fixes = await descent(a);
    await a.run(fixes); await a.page.waitForTimeout(200); const top = await a.until(() => text(a, '#topSpeed'), (x) => /\d/.test(x)); assert.ok(/^5[1-4] km\/h$/.test(top), top); assert.match(await text(a, '#sheet .facts'), /1\.\d km/);
    const kept = JSON.parse(await a.page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); return localStorage.getItem('ski.day'); })); assert.deepEqual(Object.keys(kept).sort(), ['date', 'dist', 'down', 'lifts', 'part', 'partAt', 'rode', 'runs', 'ski', 'top', 'topAt']); assert.ok(Object.entries(kept).every(([k, v]) => k === 'date' || typeof v === 'number'));
    await a.page.click('#pocketDay'); await a.page.waitForSelector('#pocket'); assert.match(await text(a, '#pocketText'), /10:0\d.*Recording my day.*5\d km\/h/); const box = await a.page.locator('#pocketOff').boundingBox(); await a.page.mouse.move(box.x + 60, box.y + 30); await a.page.mouse.down(); await a.page.waitForTimeout(1100); await a.page.mouse.up(); await a.page.waitForSelector('#pocket', { state: 'detached' });
    await a.page.click('#btnMenu'); await a.page.click('#menuDay'); await a.page.click('#dayReset'); assert.match(await text(a, '#topSpeed'), /5\d/); await a.page.click('#dayReset'); assert.equal(await text(a, '#topSpeed'), '–'); assert.equal(await a.page.evaluate(() => localStorage.getItem('ski.day')), null); assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('the tracker: one tap without a destination, figures and the way done on the map, nothing of it stored', async () => {
  const a = await launch({ at: AT, here: null, prefs: PREFS, relay: null }), line = () => a.state('async (S) => { const d = await S.map.map.getSource("trace").getData(); return d.features.map((f) => f.geometry.coordinates.length); }');
  try {
    await a.open(); assert.equal(await a.state('(S) => S.gps'), 'off'); await a.page.click('#btnTrack'); await a.page.waitForSelector('#trkStop'); assert.match(await text(a, '#trkOpen'), /–.*km\/h/); assert.equal(await a.page.$('#btnTrack'), null);
    const fixes = await descent(a); await a.run(fixes.slice(0, 60)); assert.match(await text(a, '#trkOpen'), /^(3\d|4\d|5\d) km\/h/); assert.equal(await a.state('(S) => S.follow'), true);
    assert.ok(await a.page.$('#tabSos'), 'SOS stays'); await a.run(fixes.slice(60)); assert.match(await a.until(() => text(a, '#trkOpen'), (x) => /max/.test(x)), /^0 km\/h ?max 5[1-4] ?1\.\d km$/); assert.ok((await a.until(line, (x) => x[0] > 40))[0] > 40);
    // Directions may start and end while it runs: the tracker goes on. The dark screen too.
    await a.page.click('#trkPocket'); await a.page.waitForSelector('#pocket'); assert.match(await text(a, '#pocketText'), /Recording my day.*5\d km\/h/); const box = await a.page.locator('#pocketOff').boundingBox(); await a.page.mouse.move(box.x + 60, box.y + 30); await a.page.mouse.down(); await a.page.waitForTimeout(1100); await a.page.mouse.up(); await a.page.waitForSelector('#pocket', { state: 'detached' });
    await a.page.click('#tabRoute'); assert.equal(await a.page.$('#toTrack'), null); await a.page.click('#btnClose');
    // The speed changes under the finger: the buttons are still the same ones.
    await a.page.evaluate(() => { window.stop0 = document.querySelector('#trkStop'); window.open0 = document.querySelector('#trkOpen'); }); const before = await text(a, '#trkOpen'), z = fixes.at(-1); await a.run([1, 2, 3, 4, 5, 6].map((i) => ({ ...z, lat: z.lat - i * 0.00008, speed: 9, time: z.time + 2000 + i * 1000 }))); assert.notEqual(await text(a, '#trkOpen'), before); assert.ok(await a.page.evaluate(() => window.stop0 === document.querySelector('#trkStop') && window.open0 === document.querySelector('#trkOpen')));
    // Without new positions there is no speed now, neither on the map nor on the page.
    await a.page.click('#trkOpen'); assert.match(await text(a, '#sheet .facts'), /Now ?\d+ km\/h/); await a.page.evaluate((at) => window.__clock(at), z.time + 40000); assert.doesNotMatch(await a.until(() => text(a, '#sheet .facts'), (x) => !/Now ?\d/.test(x), 9000), /Now ?\d/); await a.page.click('#btnClose'); assert.match(await text(a, '#trkOpen'), /^– km/);
    // Directions end by themselves after the arrival, with the phone in the pocket: the dark screen stays, because the display stays lit.
    await a.page.evaluate((at) => window.__clock(at), z.time + 200000); await a.page.click('#trkPocket'); await a.page.waitForSelector('#pocket'); await a.state('async (S) => { S.nav = { done: true }; (await import(new URL("js/nav.js", document.baseURI).href)).endNav(); }'); assert.ok(await a.page.$('#pocket')); assert.match(await text(a, '#pocketText'), /Waiting for/); await a.page.mouse.move(box.x + 60, box.y + 30); await a.page.mouse.down(); await a.page.waitForTimeout(1100); await a.page.mouse.up(); await a.page.waitForSelector('#pocket', { state: 'detached' });
    // Nothing of the way is kept: only the numbers of the day.
    const kept = await a.page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); return Object.entries(localStorage).map(([k, v]) => `${k} ${v}`).join('\n'); }), p = fixes[30]; assert.ok(!kept.includes(String(p.lat).slice(0, 6)) && !kept.includes(String(p.lon).slice(0, 6)), kept); assert.match(kept, /^ski\.track \{"date":"2026-12-28","until":\d+\}$/m, 'that it runs, on which day and until when'); assert.ok(!/trace|track/i.test(kept.replace('ski.track', ''))); assert.ok(a.requests.every((u) => !u.includes(String(p.lat).slice(0, 6))));
    await a.page.click('#trkStop'); assert.match(await text(a, '#sheet'), /My day.*5[1-4] km\/h/); assert.equal(await a.state('(S) => [S.gps, !!S.track, S.pos].join()'), 'off,false,'); assert.equal((await line()).length, 1, 'the line stays until it is taken away');
    await a.page.click('#trackClear'); assert.deepEqual(await line(), []); assert.match(await text(a, '#topSpeed'), /5\d/); await a.page.click('#btnClose');
    // With the position already on: stopping leaves it on.
    await a.page.click('#btnGps'); await a.run([{ ...fixes[0], time: fixes.at(-1).time + 400000 }]); await a.page.click('#btnTrack'); await a.page.waitForSelector('#trkStop'); assert.equal(await a.page.$('#sheet'), null); await a.page.click('#trkStop'); assert.equal(await a.state('(S) => [S.gps, !!S.track].join()'), 'on,false'); assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test('a friend stands exactly on the place at every zoom: nothing is moved aside, no line, one mark for friends who are together', async () => {
  const a = await launch({ at: '2026-12-28T10:00Z', here: { lon: 11.7600, lat: 46.5560, ele: 1600 }, prefs: { intro: 1 } });
  try {
    await a.open(); await a.page.click('#btnGps'); await a.page.waitForSelector('.me'); await a.page.click('#btnClose').catch(() => {});
    const put = (list) => a.state((_, l) => { window.tapped = null; S.map.setFriends(l.map(([id, p]) => ({ id, name: id, p, old: false, text: 'now', color: '#8a1c1c' })), (ids) => { window.tapped = ids; }); }, list);
    const at = (zoom, c) => a.state(async (_, [z, p]) => { const m = S.map.map; m.jumpTo({ center: p, zoom: z, pitch: 0, bearing: 0 }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return [...document.querySelectorAll('.pal')].map((e) => { const r = e.getBoundingClientRect(), names = [...e.querySelectorAll('strong')].map((x) => x.textContent), f = S.map.friends.find((x) => x.name === names[0]), q = m.project(f.p), o = m.getContainer().getBoundingClientRect(); return { names, off: Math.hypot(r.left + r.width / 2 - o.left - q.x, r.bottom - o.top - q.y) }; }); }, [zoom, c]);
    // 10 m from here, as two people at the same table
    await put([['Carla', [11.76013, 46.5560]]]); for (const z of [9, 10.5, 12, 14, 16, 17.5]) { const [x] = await at(z, [11.7600, 46.5560]); assert.ok(x.off < 1.5, `zoom ${z}: ${x.off} px away from the place`); }
    assert.equal(await a.page.evaluate(() => getComputedStyle(document.querySelector('.pal b'), '::before').content), 'none', 'no line');
    // two friends 300 m apart: one mark from far, with both names; two from close by
    await put([['Carla', [11.7601, 46.5560]], ['Dario', [11.7640, 46.5560]]]); assert.deepEqual((await at(10, [11.762, 46.556])).map((x) => x.names), [['Carla', 'Dario']]); await a.page.evaluate(() => document.querySelector('.pal').click()); assert.deepEqual(await a.page.evaluate(() => window.tapped), ['Carla', 'Dario']);
    const near = await at(16, [11.762, 46.556]); assert.deepEqual(near.map((x) => x.names), [['Carla'], ['Dario']]); assert.ok(near.every((x) => x.off < 1.5)); a.clean?.(); assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});
