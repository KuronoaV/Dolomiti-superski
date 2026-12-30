// The administrator of a group: name, people, a new code, the end. Several phones, with the relays played by the test.
const test = require('node:test'), assert = require('node:assert/strict'), { launch, relay } = require('./helpers.cjs');
const AT = '2026-12-28T09:00Z', PREFS = { intro: 1, lang: 'en' }, HERE = { Anna: { lon: 11.75106, lat: 46.53199 }, Bruno: { lon: 11.84434, lat: 46.48815 }, Carla: { lon: 11.87, lat: 46.55 } };
const text = (a, s) => a.page.$eval(s, (e) => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => ''), pals = (a) => a.page.$$eval('.pal strong', (l) => l.map((e) => e.textContent).sort().join());
const kept = (a) => a.page.evaluate(() => JSON.parse(localStorage.getItem('ski.group'))), sees = (a, want) => a.until(() => pals(a), (x) => x === want), to = (a, id) => a.page.click(id);
const open = async (hub, name, more = {}) => { const a = await launch({ at: AT, here: HERE[name], relay: hub, ...more, prefs: { ...PREFS, ...more.prefs } }); await a.open(); a.name = name; return a; };
const found = async (a, title) => { await to(a, '#btnFriends'); await a.page.fill('#myName', a.name); if (title) await a.page.fill('#groupName', title); await to(a, '#newGroup'); await a.page.waitForSelector('#shareOk'); return (await text(a, '#groupCode')).trim(); };
const join = async (a, code) => { await to(a, '#btnFriends'); await a.page.fill('#myName', a.name); await a.page.fill('#code', code); await to(a, '#join'); await a.page.waitForSelector('#shareOk'); };
/** What the notes in a room say, read with the code: nobody else can. */
const read = async (code, notes, day = '2026-12-28') => { const { openRoom, unseal, readCode } = await import('../../docs/js/relay.js'), room = await openRoom(readCode(code), 'x', day); return (await Promise.all(notes.map(({ e }) => (e.tags[0][1] === room.room ? unseal(room, e.pubkey, e.content) : null)))).filter(Boolean); };
const alive = (...all) => { for (const a of all) assert.deepEqual(a.errors, [], a.name); }, end = (all) => Promise.all(all.map((x) => x.close().catch(() => {})));

test('names: the administrator names the group, everybody changes their own name, and all the others see it', async () => {
  const hub = relay(), all = []; try {
    const [a, b] = all.push(...await Promise.all([open(hub, 'Anna'), open(hub, 'Bruno')])) && all, code = await found(a, 'Ski 2026'); assert.match(await text(a, '#sheetTitle'), /^Ski 2026/); assert.match(await text(a, '#sheet'), /You are Anna, admin/);
    await join(b, code); assert.match(await b.until(() => text(b, '#sheetTitle'), (x) => /Ski/.test(x)), /^Ski 2026/); assert.match(await b.until(() => text(b, '#sheet .item:has(.friend)'), (x) => /admin/.test(x)), /Anna.*admin/); assert.equal(await b.page.$('#manage'), null, 'only the administrator manages');
    // one's own name, on both phones
    await to(b, '#editName'); assert.equal(await b.page.inputValue('#newName'), 'Bruno'); await b.page.fill('#newName', '   '); await to(b, '#saveName'); assert.match(await text(b, '#toast'), /name first/); await b.page.fill('#newName', ' Bruno  B. '); await to(b, '#saveName'); assert.match(await text(b, '#sheet'), /You are Bruno B\./); await sees(a, 'Bruno B.');
    await to(a, '#editName'); await a.page.fill('#newName', 'Anna Maria'); await to(a, '#saveName'); assert.equal(await sees(b, 'Anna Maria'), 'Anna Maria');
    // the name of the group
    await to(a, '#manage'); assert.match(await a.until(() => text(a, '#sheet'), (x) => /Bruno B\./.test(x)), /Bruno B\..*Sharing now/); await to(a, '#editTitle'); await a.page.fill('#newName', 'Sellaronda <b>&'); await to(a, '#saveName'); await a.page.waitForSelector('#editTitle'); assert.match(await text(a, '#editTitle'), /Sellaronda <b>&/);
    assert.match(await b.until(() => text(b, '#sheetTitle'), (x) => /Sella/.test(x)), /^Sellaronda <b>&/); assert.equal((await kept(b)).title, 'Sellaronda <b>&'); assert.equal((await kept(b)).adm, undefined, 'the key stays with the administrator');
    // it is still there for somebody who comes when nobody shares any more
    await to(a, '#btnClose'); await to(a, '#btnFriends'); await to(a, '#shareOn'); await to(b, '#shareOn'); const c = await open(hub, 'Carla'); all.push(c); await join(c, code); assert.match(await c.until(() => text(c, '#sheetTitle'), (x) => /Sella/.test(x)), /^Sellaronda <b>&/); assert.match(await c.until(() => text(c, '#sheet'), (x) => /not sharing now: Anna Maria, Bruno/.test(x)), /not sharing now: Anna Maria, Bruno B\./, 'both names, one after the other'); assert.equal(await pals(c), '');
    alive(a, b, c);
  } finally { await end(all); }
});

test('taken out: the others get the new code by themselves, at once or when they come back; whoever was taken out sees nobody and is seen by nobody', async () => {
  const hub = relay(), all = []; try {
    const [a, b, c] = all.push(...await Promise.all([open(hub, 'Anna'), open(hub, 'Bruno'), open(hub, 'Carla')])) && all, code = await found(a, 'Ski'); await join(b, code); await join(c, code); await sees(a, 'Bruno,Carla'); await sees(b, 'Anna,Carla');
    // Bruno closes the app for lunch; Carla is taken out
    const bruno = await kept(b); await b.close(); await to(a, '#manage'); await a.page.waitForSelector('[data-member=Bruno]'); await to(a, '[data-member=Carla]'); const start = hub.log.length; assert.ok((await read(code, hub.log)).some((x) => x.p), 'the old room can be read here'); assert.match(await text(a, '#sheet'), /Remove Carla\?.*will not see the group any more/); await to(a, '#doIt'); await a.until(() => text(a, '#toast'), (x) => /out/.test(x));
    const fresh = (await a.until(() => text(a, '#groupCode'), (x) => x && x !== code)).trim(); assert.notEqual(fresh, code); assert.equal(await sees(a, ''), ''); const n = hub.log.length;
    assert.match(await c.until(() => text(c, '#groupOut'), Boolean), /code of this group has changed.*no longer valid/); assert.equal(await pals(c), ''); assert.equal(await c.page.$('#invite'), null); assert.equal(await c.state('async () => (await import(new URL("js/friends.js", document.baseURI).href)).sharing()'), false); assert.ok(!JSON.stringify(await c.page.evaluate(() => ({ ...localStorage }))).includes(fresh.replace(/-/g, '')));
    // trying again with the old code: still out, and no place goes out
    const before = hub.log.length, share = (k) => c.state(`async () => { (await import(new URL('js/friends.js', document.baseURI).href)).${k}(); }`); assert.equal(await c.page.isVisible('#shareOn'), false, 'only what still works is offered'); await share('begin'); await c.page.waitForTimeout(1500); await share('stop'); await share('begin'); /* off and on in impatience: told all the same */ await c.page.waitForTimeout(800); await c.page.evaluate(() => window.__fix({ lon: 11.88, lat: 46.551 })); await c.page.waitForSelector('#groupOut', { timeout: 30000 }); assert.deepEqual((await read(code, hub.log.slice(before))).filter((x) => x.p || x.n), [], 'nothing but empty notes'); assert.equal(await pals(a), '');
    await to(c, '#newCodeHere'); await c.page.fill('#code', 'AB12-'); const typing = Date.now(); await c.page.evaluate(() => { window.field = document.querySelector('#code'); window.told = 0; new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.id === 'toast') window.told++; }).observe(document.body, { subtree: true, childList: true }); });
    // Bruno comes back an hour later, still with the old code, and lands in the group
    const again = await open(hub, 'Bruno', { at: '2026-12-28T10:00Z', prefs: { group: bruno } }); all.push(again); await again.until(() => kept(again), (g) => g.code === fresh.replace(/-/g, '')); assert.equal((await kept(again)).code, fresh.replace(/-/g, '')); await a.page.evaluate(() => window.__clock(Date.parse('2026-12-28T10:00:20Z'))); await a.page.evaluate(() => window.__fix({ lon: 11.7511, lat: 46.5321 })); assert.equal(await sees(again, 'Anna'), 'Anna'); assert.equal(await sees(a, 'Bruno'), 'Bruno'); assert.equal((await kept(again)).name, 'Bruno');
    const old = await read(code, hub.log.slice(start)); assert.ok(old.length > 0); assert.deepEqual(old.filter((x) => x.off !== 1), [], 'after that no place and no name lies where the old code opens'); await c.page.waitForTimeout(Math.max(0, 17000 - (Date.now() - typing))); assert.deepEqual(await c.page.evaluate(() => [window.field === document.querySelector('#code'), window.field.value, window.told]), [true, 'AB12-', 0], 'told once, and left in peace while typing'); assert.ok((await read(fresh, hub.log.slice(n))).some((x) => x.n === 'Bruno' && x.p)); alive(a, c, again);
    // Five weeks later, with a phone that has not been there since: the word is still there, although names have expired
    const last = hub.log.length; hub.now = Date.parse('2027-02-02T09:00Z') / 1000; const late = await open(hub, 'Bruno', { at: '2027-02-02T09:00Z', prefs: { group: { ...bruno, until: Date.parse('2027-02-02T19:00Z') } } }); all.push(late); await late.until(() => kept(late), (g) => g.code === fresh.replace(/-/g, '')); assert.equal((await kept(late)).code, fresh.replace(/-/g, '')); assert.deepEqual((await read(code, hub.log.slice(last), '2027-02-02')).filter((x) => x.off !== 1), []);
  } finally { await end(all); }
});

test('a new code and the end of the group, decided without signal: they hold here at once and reach the others as soon as there is some, also after a restart', async () => {
  const hub = relay(), all = []; try {
    const [a, b] = all.push(...await Promise.all([open(hub, 'Anna'), open(hub, 'Bruno')])) && all, code = await found(a); await join(b, code); await sees(a, 'Bruno'); await to(b, '#shareOn'); assert.equal(await sees(a, ''), '');
    hub.down = true; hub.cut(); await to(a, '#manage'); assert.match(await a.until(() => text(a, '#sheet'), (x) => /Bruno/.test(x)), /Bruno.*Not sharing now/); await to(a, '#changeCode'); await to(a, '#doIt'); const fresh = (await a.until(() => text(a, '#groupCode'), (x) => x && x !== code)).trim(); assert.match(await text(a, '#sendAll'), /whoever joined lately/, 'nobody could be read'); assert.match(await a.until(() => text(a, '#sheet'), (x) => /not sharing now/.test(x)), /not sharing now: Bruno/); await to(a, '#manage'); await a.page.waitForSelector('#waitNet', { timeout: 15000 });
    const store = await a.page.evaluate(() => Object.fromEntries(['group', 'post'].map((k) => [k, JSON.parse(localStorage.getItem(`ski.${k}`))]))); assert.ok(store.post.length >= 2); assert.ok(!/46\.5|11\.7|Anna|Bruno/.test(JSON.stringify(store.post)), 'only sealed notes wait'); await a.close();
    hub.down = false; const later = await open(hub, 'Anna', { at: '2026-12-28T09:20Z', prefs: { group: store.group, post: store.post } }); all.push(later); await later.until(() => later.page.evaluate(() => localStorage.getItem('ski.post')), (x) => x === null); assert.equal(await later.page.evaluate(() => localStorage.getItem('ski.post')), null, 'every relay has them');
    await to(b, '#shareOn'); await b.until(() => kept(b), (g) => g.code === fresh.replace(/-/g, '')); await b.page.waitForSelector('#shareOk'); assert.match(await text(b, '#groupCode'), new RegExp(fresh)); assert.equal(await sees(later, 'Bruno'), 'Bruno');
    // while the relays do not answer another page is opened: it stays
    await to(later, '#btnFriends'); await to(later, '#shareOn'); hub.mute = true; await to(later, '#manage'); await to(later, '#editTitle'); await later.page.fill('#newName', 'Marmolada'); await to(later, '#saveName'); await later.page.waitForSelector('#editTitle'); await to(later, '#changeCode'); await to(later, '#doIt'); await to(later, '#btnClose'); await to(later, '#tabSos'); const sos = await text(later, '#sheetTitle'); await later.until(() => kept(later), (g) => g.code !== fresh.replace(/-/g, '')); await later.page.waitForTimeout(700); assert.equal(await text(later, '#sheetTitle'), sos); assert.match(sos, /Emergency/);
    hub.mute = false; hub.cut(); const third = (await kept(later)).code; await later.page.evaluate(() => dispatchEvent(new Event('online'))); await to(later, '#btnClose'); await b.until(() => kept(b), (g) => g.code === third); assert.equal((await kept(b)).code, third); await to(later, '#btnFriends'); await to(later, '#shareOn'); await b.until(() => text(b, '#sheetTitle'), (x) => /Marmolada/.test(x)); assert.equal(await sees(b, 'Anna'), 'Anna'); await to(later, '#btnClose');
    // the end, for everybody
    await to(later, '#btnFriends'); await to(later, '#manage'); await to(later, '#endGroup'); assert.match(await text(later, '#sheet'), /cannot be undone/); await to(later, '#doIt'); await later.page.waitForSelector('#newGroup'); assert.equal(await kept(later), null); assert.match(await b.until(() => text(b, '#toast'), (x) => /closed/.test(x)), /admin has closed the group “Marmolada”/); assert.equal(await kept(b), null); await b.page.waitForSelector('#newGroup'); assert.equal(await b.page.inputValue('#myName'), 'Bruno'); assert.equal(await pals(b), '');
    // an old invitation leads nowhere
    const c = await open(hub, 'Carla'); all.push(c); await to(c, '#btnFriends'); await c.page.fill('#myName', 'Carla'); await c.page.fill('#code', third); await to(c, '#join'); await c.until(() => kept(c), (g) => g === null); assert.equal(await kept(c), null); alive(b, later, c);
  } finally { await end(all); }
});

test('groups from before there were administrators go on as they were; whoever leaves is not waited for', async () => {
  const hub = relay(), all = [], OLD = 'ABCDABCDABC'; try {
    const code = await (async () => { const { spell } = await import('../../docs/js/relay.js'); return spell(new Uint8Array(11).fill(OLD.length)); })(), g = (me, name) => ({ code, me: me.repeat(32), name, until: Date.parse('2026-12-28T19:00Z') });
    const [a, b] = all.push(...await Promise.all([open(hub, 'Anna', { prefs: { group: g('a', 'Anna') } }), open(hub, 'Bruno', { prefs: { group: g('b', 'Bruno') } })])) && all; assert.equal(await sees(a, 'Bruno'), 'Bruno'); assert.equal(await sees(b, 'Anna'), 'Anna'); await to(a, '#btnFriends'); assert.equal(await a.page.$('#manage'), null); assert.match(await a.until(async () => { await a.page.evaluate(async () => (await import(new URL('js/friends.js', document.baseURI).href)).show()); return text(a, '#sheet'); }, (x) => /no admin/.test(x), 25000), /no admin/); await to(a, '#editName'); await a.page.fill('#newName', 'Anni'); await to(a, '#saveName'); assert.equal(await sees(b, 'Anni'), 'Anni');
    // Anna leaves: Bruno does not see the name any more, neither on the map nor in the list
    await to(b, '#btnFriends'); await to(a, '#leaveGroup'); await to(a, '#leaveGroup'); assert.equal(await sees(b, ''), ''); await b.page.waitForTimeout(800); assert.ok(!/Ann/.test(await text(b, '#sheet')), await text(b, '#sheet')); alive(a, b);
  } finally { await end(all); }
});

test('in a hurry and with a bad signal: two taps, the own code typed in, letters that come late, switched off in a tunnel', async () => {
  const hub = relay(), all = []; try {
    const [a, b] = all.push(...await Promise.all([open(hub, 'Anna'), open(hub, 'Bruno')])) && all, code = await found(a, 'Ski'); await join(b, code); await sees(a, 'Bruno');
    // the switch, twice at once: it goes on, and is not left hanging
    await to(b, '#shareOn'); await sees(a, ''); await b.page.waitForTimeout(500); await b.page.evaluate(() => { const x = document.querySelector('#shareOn'); x.click(); x.click(); }); await b.page.waitForSelector('#shareOk'); assert.equal(await sees(a, 'Bruno'), 'Bruno');
    // the admin joins the own group once more: still the admin, and only once in the list of the others
    const me = (await kept(a)).adm; await to(a, '#otherCode'); await a.page.fill('#code', code); await to(a, '#join'); await a.page.waitForSelector('#manage'); assert.equal((await kept(a)).adm, me); assert.equal(await sees(b, 'Anna'), 'Anna');
    // the relays take the word that the code has changed, but refuse the letters at first: Bruno waits for his, without a place going out
    const door = hub.log.find((x) => x.e.content.length > 550).e.tags[0][1], refused = []; hub.no = (e) => { const letter = e.content.length > 550 && e.tags[0][1] !== door && !refused.done; if (letter) refused.push(e); return letter; };
    await to(a, '#manage'); await to(a, '#changeCode'); await to(a, '#doIt'); const fresh = (await a.until(() => text(a, '#groupCode'), (x) => x && x !== code)).trim(); await a.until(async () => refused.length, (x) => x >= 4); assert.equal((await kept(b)).code, code.replace(/-/g, '')); await b.page.waitForSelector('#shareOk', { state: 'detached' }); assert.match(await text(b, '#sheet'), /Connecting/); refused.done = true;
    await b.until(() => kept(b), (g) => g.code === fresh.replace(/-/g, ''), 25000); assert.equal((await kept(b)).code, fresh.replace(/-/g, '')); assert.equal(await sees(a, 'Bruno'), 'Bruno'); assert.equal(await b.page.$('#groupOut'), null); hub.no = null;
    // and once more, so late that Bruno has been told already that he is out: the letter still finds him
    refused.length = 0; refused.done = false; const two = hub.log.filter((x) => x.e.content.length > 550).at(-1).e.tags[0][1]; hub.no = (e) => { const letter = e.content.length > 550 && e.tags[0][1] !== two && !refused.done; if (letter) refused.push(e); return letter; };
    await to(a, '#manage'); await to(a, '#changeCode'); await to(a, '#doIt'); const third = (await a.until(() => text(a, '#groupCode'), (x) => x && x !== fresh)).trim(); await b.page.waitForSelector('#groupOut', { timeout: 30000 }); refused.done = true; await a.page.evaluate(() => dispatchEvent(new Event('online'))); await b.until(() => kept(b), (g) => g.code === third.replace(/-/g, ''), 25000); assert.equal((await kept(b)).code, third.replace(/-/g, '')); hub.no = null; await b.page.waitForSelector('#groupOut', { state: 'detached' }); await to(b, '#shareOn'); assert.equal(await sees(a, 'Bruno'), 'Bruno');
    // switched off in a tunnel, where the lines still look open, then the phone stops the app at once: the place is taken back at the next start
    hub.mute = true; const { openRoom } = await import('../../docs/js/relay.js'), { room } = await openRoom(third.replace(/-/g, ''), 'x', '2026-12-28');
    const store = await b.page.evaluate(async (d) => { const from = performance.now(), get = (k) => JSON.parse(localStorage.getItem(`ski.${k}`)); document.querySelector('#shareOn').click(); while (performance.now() - from < 20000 && !get('post')?.some((x) => x.e.tags[0][1] === d)) await new Promise((r) => setTimeout(r, 10)); return { ms: performance.now() - from, group: get('group'), post: get('post') }; }, room);
    assert.ok(store.ms < 3000, `written down at once, not only when no relay answers: ${store.ms} ms`); assert.ok(!/46\.4|11\.8|Bruno/.test(JSON.stringify(store.post))); await b.close(); hub.mute = false; hub.cut(); await a.page.evaluate(() => dispatchEvent(new Event('online'))); assert.equal(await sees(a, 'Bruno'), 'Bruno', 'the last place still lies on the relays');
    const later = await open(hub, 'Bruno', { at: '2026-12-28T09:05Z', prefs: { group: store.group, post: store.post } }); all.push(later); assert.equal(await sees(a, ''), ''); assert.equal(await later.state('async () => (await import(new URL("js/friends.js", document.baseURI).href)).sharing()'), false); alive(a, later);
  } finally { await end(all); }
});

test('whoever joins says so, also when the name of the group arrives, or the own name is changed, while the note is being made', async () => {
  const hub = relay(), all = [], slow = () => { const real = crypto.subtle.encrypt.bind(crypto.subtle); crypto.subtle.encrypt = async (a, k, data) => { if (data.byteLength === 448) await new Promise((r) => setTimeout(r, 2500)); return real(a, k, data); }; }; // a note about the group takes long, as on an old phone
  const said = async (code) => { const { openRoom, unseal, readCode } = await import('../../docs/js/relay.js'), { door } = await openRoom(readCode(code), 'x', '2026-12-28'), last = new Map(); for (const { e } of hub.log) if (e.tags[0][1] === door.room) { const n = await unseal(door, e.pubkey, e.content); if (n?.h) last.set(e.pubkey, n.n); } return [...last.values()].sort().join(); };
  try {
    const [a, b] = all.push(...await Promise.all([open(hub, 'Anna'), open(hub, 'Bruno', { init: slow })])) && all, code = await found(a, 'Ski'); await a.until(() => said(code), (x) => x === 'Anna'); await join(b, code);
    assert.match(await b.until(() => text(b, '#sheetTitle'), (x) => /Ski/.test(x)), /^Ski/); assert.equal((await kept(b)).said, undefined, 'the title is here before the note has gone out'); assert.equal(await a.until(() => said(code), (x) => /Bruno/.test(x), 12000), 'Anna,Bruno');
    await to(b, '#otherCode'); await to(a, '#btnClose'); const c = await open(hub, 'Carla', { init: slow }); all.push(c); await join(c, code); await to(c, '#editName'); await c.page.fill('#newName', 'Carlotta'); await to(c, '#saveName'); assert.equal(await a.until(() => said(code), (x) => /Carlotta/.test(x), 15000), 'Anna,Bruno,Carlotta'); alive(a, b, c);
  } finally { await end(all); }
});

test('friends in one mark: a tap comes closer; a place sent by hand can be opened and removed there; names do not lie under the buttons; an old app gets the code by hand', async () => {
  const hub = relay(), all = []; try {
    const [a, b, c] = all.push(...await Promise.all([open(hub, 'Anna'), open(hub, 'Bruno', { here: { lon: 11.78, lat: 46.55 } }), open(hub, 'Carla', { here: { lon: 11.7808, lat: 46.55 } })])) && all, code = await found(a, 'Ski'); await join(b, code); await join(c, code); await sees(a, 'Bruno,Carla'); await to(a, '#btnClose');
    const look = (z, p) => a.state(async (S, [zoom, center]) => { S.follow = false; S.map.map.jumpTo({ zoom, center, pitch: 0, bearing: 0 }); await new Promise((r) => setTimeout(r, 500)); }, [z, p]), zoom = () => a.state((S) => S.map.map.getZoom()), marks = () => a.page.$$eval('.pal', (l) => l.length);
    await look(11, [11.78, 46.55]); assert.equal(await marks(), 1); await a.page.click('.pal b'); assert.ok(await a.until(zoom, (z) => z > 15) > 15, 'closer'); assert.equal(await a.until(marks, (n) => n === 2), 2); assert.equal(await a.page.$('#sheet'), null, 'no list over the map');
    // the name goes to the free side, also when the buttons move
    const covered = () => a.page.evaluate(() => { const hit = (x, y) => x.left < y.right && x.right > y.left && x.top < y.bottom && x.bottom > y.top, tag = [...document.querySelectorAll('.pal')].find((e) => /Bruno/.test(e.textContent)); return { left: tag.classList.contains('left'), bare: tag.classList.contains('bare'), hit: [...document.querySelectorAll('#side > *')].some((e) => hit(e.getBoundingClientRect(), tag.lastChild.getBoundingClientRect())) }; });
    await a.state(async (S) => { const m = S.map.map, r = document.querySelector('#side > *').getBoundingClientRect(); m.jumpTo({ zoom: 16.5, center: [11.78, 46.55] }); m.panBy([innerWidth / 2 - (r.left - 30), innerHeight / 2 - (r.top + r.height / 2 + 29)], { duration: 0 }); await new Promise((x) => setTimeout(x, 600)); }); assert.deepEqual(await covered(), { left: true, bare: false, hit: false });
    // Bruno also sends the place in a message: both lie in one mark
    await a.page.evaluate((x) => { location.hash = x; }, `#p=46.55,11.78,${Date.parse('2026-12-28T09:00Z') / 1000},Bruno`); await a.page.waitForSelector('#spotGone'); await to(a, '#btnClose'); await look(16.5, [11.78, 46.55]); assert.equal(await marks(), 2); await a.page.click('.pal.many b'); await to(a, '#spotHere'); await to(a, '#spotGone'); assert.equal(await a.until(() => a.page.$$eval('.pal.many', (l) => l.length), (n) => n === 0), 0);
    // Dario's app is from before there were administrators: no letter can reach it
    const { openRoom, seal, readCode } = await import('../../docs/js/relay.js'), secp = await import('../../docs/vendor/secp256k1.js'), hex = (x) => Buffer.from(x).toString('hex');
    const dario = async (of, note, at) => { const room = await openRoom(readCode(of), 'd'.repeat(32), '2026-12-28'), pubkey = hex(secp.schnorr.getPublicKey(room.secret)), e = { pubkey, created_at: Date.parse(at) / 1000, kind: hub.log[0].e.kind, tags: [['d', room.room], ['expiration', String(Date.parse('2026-12-28T12:00Z') / 1000)]], content: await seal(room, pubkey, note) }, id = require('node:crypto').createHash('sha256').update(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content])).digest(); hub.give({ ...e, id: hex(id), sig: hex(await secp.schnorr.signAsync(id, room.secret)) }); }, here = { v: 1, n: 'Dario', t: Date.parse('2026-12-28T09:00Z') / 1000, u: Date.parse('2026-12-28T19:00Z') / 1000, p: [11.8, 46.55, 9, null] };
    await dario(code, here, '2026-12-28T09:01:00Z'); assert.equal(await sees(a, 'Bruno,Carla,Dario'), 'Bruno,Carla,Dario'); await to(a, '#btnFriends'); await to(a, '#manage'); await to(a, '#changeCode'); await to(a, '#doIt'); const fresh = (await a.until(() => text(a, '#groupCode'), (x) => x && x !== code)).trim(); assert.match(await text(a, '#sendNew'), /new code to Dario/); assert.equal(await a.page.$('#sendAll'), null, 'the relays could be read');
    const later = await open(hub, 'Anna', { at: '2026-12-28T09:10Z', prefs: { group: await kept(a) } }); all.push(later); await a.close(); await to(later, '#btnFriends'); assert.match(await text(later, '#sendNew'), /Dario/, 'still there after a restart');
    await dario(fresh, here, '2026-12-28T09:11:00Z'); await later.page.waitForSelector('#sendNew', { state: 'detached' }); await dario(fresh, { v: 1, off: 1 }, '2026-12-28T09:12:00Z'); await sees(later, 'Bruno,Carla'); assert.equal(await later.page.$('#sendNew'), null, 'has the code, also without sharing'); alive(b, c, later);
  } finally { await end(all); }
});

test('two friends with one name are two friends, also with one phone locked for a while; a name keeps its emoji whole', async () => {
  const hub = relay(), all = []; try {
    const [a, b, c] = all.push(...await Promise.all([open(hub, 'Marco', { here: HERE.Anna }), open(hub, 'marco', { here: HERE.Bruno }), open(hub, 'Clara', { here: HERE.Carla })])) && all, code = await found(a); await join(b, code); await join(c, code); await sees(a, 'Clara,marco'); await sees(c, 'Marco,marco');
    // the second one puts the phone away, locked: no news from it for a quarter of an hour
    for (const [x, at] of [[a, HERE.Anna], [c, HERE.Carla]]) { await x.page.evaluate((f) => { window.__clock(Date.parse('2026-12-28T09:15:00Z')); window.__fix(f); }, { ...at, lat: at.lat + 0.001 }); await x.page.waitForTimeout(5400); }
    assert.equal(await sees(c, 'Marco,marco'), 'Marco,marco'); assert.equal(await sees(a, 'Clara,marco'), 'Clara,marco');
    // seventeen half signs: the ski at the end is cut off as a whole, and the message goes out
    await to(a, '#editName'); await a.page.evaluate(() => { const e = document.getElementById('newName'); e.removeAttribute('maxlength'); e.value = 'Christoph Ross \u{1F3BF}'; e.dispatchEvent(new Event('input')); }); await to(a, '#saveName'); assert.equal((await kept(a)).name, 'Christoph Ross'); alive(a, b, c);
  } finally { await end(all); }
});
test('the old invitation in the chat still opens the own group after the code was changed', async () => {
  const hub = relay(), all = []; try {
    const [a, b, c] = all.push(...await Promise.all([open(hub, 'Anna'), open(hub, 'Bruno'), open(hub, 'Carla')])) && all, code = await found(a, 'Ski'); await join(b, code); await join(c, code); await sees(a, 'Bruno,Carla');
    await to(a, '#manage'); await a.page.waitForSelector('[data-member=Carla]'); await to(a, '[data-member=Carla]'); await to(a, '#doIt'); const fresh = (await b.until(() => kept(b), (g) => g.code !== code.replace(/-/g, ''))).code; assert.notEqual(fresh, code.replace(/-/g, ''));
    await b.page.evaluate((x) => { location.hash = `#g=${x}`; }, code.replace(/-/g, '')); await b.page.waitForSelector('#shareOn'); assert.equal((await kept(b)).code, fresh); assert.equal(await b.page.isVisible('#join'), false); alive(a, b);
  } finally { await end(all); }
});
test('a second window of the app sends nothing more to a group that was left', async () => {
  const hub = relay(), all = []; try {
    const [a, b, c] = all.push(...await Promise.all([open(hub, 'Anna'), open(hub, 'Bruno'), open(hub, 'Carla')])) && all, one = await found(a), two = await found(c); await join(b, one); await sees(a, 'Bruno');
    const other = await b.context.newPage(); await other.goto(b.srv.url); await other.waitForSelector('#btnFriends'); await other.evaluate(([code]) => { const g = JSON.parse(localStorage.getItem('ski.group')); localStorage.setItem('ski.group', JSON.stringify({ ...g, code, me: g.me.split('').reverse().join(''), until: g.until, title: '', adm: undefined })); }, [two.replace(/-/g, '')]); await other.close();
    const n = hub.log.length; await b.page.waitForTimeout(1500); await b.page.evaluate(() => { window.__clock(Date.parse('2026-12-28T09:05:00Z')); window.__fix({ lon: 11.845, lat: 46.489 }); }); assert.equal(await sees(c, 'Bruno'), 'Bruno'); await a.page.waitForTimeout(800);
    assert.deepEqual((await read(one, hub.log.slice(n))).filter((x) => x.p), [], 'no place in the old group'); assert.equal(await sees(a, ''), ''); alive(a, c);
  } finally { await end(all); }
});
test('the administrator can open the own old invitation too; a change of code says nothing about sharing; names of the second day', async () => {
  const hub = relay(), all = []; try {
    const [a, b, c] = all.push(...await Promise.all([open(hub, 'Anna'), open(hub, 'Bruno'), open(hub, 'Carla')])) && all, code = await found(a, 'Ski'); await join(b, code); await join(c, code); await sees(a, 'Bruno,Carla'); await sees(b, 'Anna,Carla');
    // Bruno is on the way to Anna while she changes the code
    await to(b, '#btnClose'); await b.page.click('.pal:has(strong:text-is("Anna"))'); await b.page.click('#goHere'); if (await b.page.waitForSelector('#find, #startNav').then((e) => e.getAttribute('id')) === 'find') await b.page.click('#find'); await b.page.waitForSelector('#startNav'); await b.start(); await b.page.evaluate(() => { window.__said.splice(0); });
    await to(a, '#manage'); await a.page.waitForSelector('[data-member=Carla]'); await to(a, '[data-member=Carla]'); await to(a, '#doIt'); await b.until(() => kept(b), (g) => g.code !== code.replace(/-/g, '')); await b.page.waitForTimeout(2500); assert.ok(!(await b.page.evaluate(() => window.__said)).some((x) => /no longer shares/.test(x)));
    const fresh = (await kept(a)).code; await a.page.evaluate((x) => { location.hash = `#g=${x}`; }, code.replace(/-/g, '')); await a.page.waitForSelector('#shareOn'); assert.equal((await kept(a)).code, fresh); assert.ok((await kept(a)).adm, 'still the administrator'); assert.equal(await a.page.isVisible('#join'), false); alive(a, b);
  } finally { await end(all); }
});
test('guided to somebody who is taken out of the group: said, once it is clear that nobody comes back under the new code', async () => {
  const hub = relay(), all = []; try {
    const [a, b, c] = all.push(...await Promise.all([open(hub, 'Anna'), open(hub, 'Bruno'), open(hub, 'Carla')])) && all, code = await found(a, 'Ski'); await join(b, code); await join(c, code); await sees(b, 'Anna,Carla');
    await to(b, '#btnClose'); await b.page.click('.pal:has(strong:text-is("Carla"))'); await b.page.click('#goHere'); if (await b.page.waitForSelector('#find, #startNav').then((e) => e.getAttribute('id')) === 'find') await b.page.click('#find'); await b.page.waitForSelector('#startNav'); await b.start(); await b.page.evaluate(() => { window.__said.splice(0); });
    await to(a, '#manage'); await to(a, '[data-member=Carla]'); await to(a, '#doIt'); await b.until(() => kept(b), (g) => g.code !== code.replace(/-/g, '')); await sees(b, 'Anna'); const v = await b.until(() => b.page.evaluate(() => window.__said.join(' | ')), (x) => /Carla no longer shares/.test(x), 70000); assert.match(v, /Carla no longer shares/); assert.ok(await b.page.isVisible('#navCard')); alive(a, b);
  } finally { await end(all); }
});
test('another group joined in a second window: the first one goes along', async () => {
  const hub = relay(), all = []; try {
    const [a, b, c] = all.push(...await Promise.all([open(hub, 'Anna'), open(hub, 'Bruno'), open(hub, 'Carla')])) && all, code = await found(a, 'Ski'), other = await found(c, 'Due'); await join(b, code); await sees(b, 'Anna');
    const tab = await b.context.newPage(); await tab.goto(`${b.srv.url}#g=${other.replace(/-/g, '')}`); await tab.waitForSelector('#join'); await tab.click('#join'); await tab.waitForSelector('#shareOk'); await sees(b, 'Carla'); assert.equal((await kept(b)).code, other.replace(/-/g, '')); assert.ok(await b.page.isVisible('#shareOk')); await tab.close(); alive(a, b, c);
  } finally { await end(all); }
});
