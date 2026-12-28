// The moments in which a navigator can do harm: a plan for another day, closing lifts, a wrong lift, breaks, poor reception.
const test = require('node:test'), assert = require('node:assert/strict'), { launch } = require('./helpers.cjs');
const at = (s) => Date.parse(`2026-12-28T${s}Z`), T = { timeout: 90000 };
/** Standing still, with the usual wandering of a position. */
const still = (p, from, secs, { every = 2, acc = 8 } = {}) => Array.from({ length: Math.floor(secs / every) }, (_, i) => ({ time: from + i * every * 1000, lon: p[0] + Math.sin(i) * 3e-5, lat: p[1] + Math.cos(i * 1.3) * 2e-5, accuracy: acc }));
const base = '(S, n) => { const l = S.net.lifts.find((x) => x.name === n), p = S.net.nodes[l.a]; return [p.lon, p.lat]; }';
const all = (out) => out.flatMap((x) => x.said);
async function with_(opts, job) { const app = await launch({ at: '2026-12-28T09:00:00Z', prefs: { intro: 1 }, ...opts }); try { await app.open(); await job(app, app.page); assert.deepEqual(app.errors, []); } finally { await app.close(); } }

test.describe('guidance', { concurrency: Number(process.env.TABS) || 3 }, () => {
test('a plan for tomorrow is planned again when it is started today', T, () => with_({ at: '2026-12-28T13:20:00Z' }, async (app, p) => {
  await app.plan('Selva', 'Arabba', () => p.selectOption('#day', { index: 2 })); assert.equal(await app.state('(S) => S.route.date'), '2026-12-29');
  await app.start(); const r = await app.state('(S) => ({ date: S.nav.route.date, depart: S.nav.route.depart })');
  assert.equal(r.date, '2026-12-28'); assert.ok(Math.abs(r.depart - 860) < 3, `${r.depart}`); assert.match(await p.textContent('#navWarn'), /15:30/);
}));
test('in the evening a plan for tomorrow does not start, and says why', T, () => with_({ at: '2026-12-28T17:31:00Z' }, async (app, p) => {
  await app.plan('Selva', 'Arabba'); await p.click('#startNav'); await p.waitForSelector('#startFail');
  assert.match(await p.textContent('#startFail'), /29 Dec at 09:00.*Right now: .*close/); assert.equal(await app.state('(S) => !!S.nav'), false); assert.equal(await app.state('(S) => S.route.date'), '2026-12-29');
}));

test('started somewhere else than planned: at once the way from there, and nobody is "off the route"', T, () => with_({}, async (app, p) => {
  const lift = await app.state(base, 'Dantercëpies I'), b = [lift[0] - 0.0039, lift[1] - 0.0009]; await p.evaluate((h) => { window.__here = { lon: h[0], lat: h[1] }; }, b);
  await p.click('#btnGps'); await app.until(() => app.state('(S) => !!S.pos'), Boolean); await app.plan('Dantercëpies I', 'Corvara'); assert.equal(await app.state('(S) => S.route.steps[0].k'), 'lift');
  await app.start(); const first = await app.state('(S) => ({ k: S.nav.route.steps[0].k, at: S.routeAt })'); assert.equal(first.k, 'reach'); assert.deepEqual(first.at, b); assert.match(await p.textContent('#toast'), /from where you are/);
  const out = await app.run(still(b, at('09:00:20'), 40)), said = all(out); assert.ok(!said.some((s) => /off the route|New route/i.test(s)), said.join(' | ')); assert.match(out.at(-1).card, /to the start/);
  // the same place as in the plan, although the first piste is some way off: started as it is
  await p.click('#navEnd'); await app.plan('', 'Corvara', async () => { await p.click('#from'); await p.click('#pickGps'); }); const r = await app.state('(S) => { window.__r = S.route; return S.route.steps[0].k; }'); assert.equal(r, 'reach');
  await app.start(); assert.ok(await app.state('(S) => S.nav.route === window.__r'), 'not planned again');
}));
test('started without a position: when the first one is somewhere else, silently the way from there', T, () => with_({}, async (app, p) => {
  const lift = await app.state(base, 'Dantercëpies I'), b = [lift[0] - 0.0039, lift[1] - 0.0009]; await app.plan('Dantercëpies I', 'Corvara'); await app.start(); assert.match(await p.textContent('#navCard'), /Take the gondola|Dantercëpies I/);
  await app.run(still(b, at('09:00:20'), 2)); await app.until(() => app.state('(S) => S.nav.route.steps[0].k'), (k) => k === 'reach'); assert.equal(await app.state('(S) => S.nav.route.steps[0].k'), 'reach');
  const said = all(await app.run(still(b, at('09:00:24'), 40))); assert.ok(said.length && !said.some((s) => /off the route|New route/i.test(s)), said.join(' | '));
}));
test('late at the lift: "turn back" stays, and a closed lift is never the instruction', T, () => with_({ at: '2026-12-28T14:20:00Z' }, async (app, p) => {
  const here = await app.state(base, 'Dantercëpies I'); await p.evaluate((h) => { window.__here = { lon: h[0], lat: h[1] }; }, here);
  await app.plan('Dantercëpies I', 'Corvara'); await app.start();
  const a = await app.run(still(here, at('14:21:00'), 60)), b = await app.run(still(here, at('14:41:00'), 60)), c = await app.run(still(here, at('15:40:00'), 60));
  for (const x of [a.at(-1), b.at(-1)]) { assert.match(x.warn, /might not cross the last pass by 15:30.*Turn back now/); assert.doesNotMatch(x.warn, /Go straight there/); }
  assert.match(c.at(-1).warn, /closed at 16:30\. Ask staff/); assert.match(c.at(-1).card, /closed since 16:30/); assert.doesNotMatch(c.at(-1).card, /Take the/);
  assert.ok(!all(c).some((x) => /Take the|straight there/.test(x)), all(c).join(' | '));
}));

test('noticed in the middle of a wrong lift: said once, then the new way from the next station', T, () => with_({}, async (app, p) => {
  const lift = await app.state('(S) => { const l = S.net.lifts.find((x) => x.name === "Ciampinoi"); return { line: l.line, min: l.min }; }');
  await app.plan('Selva', 'Corvara'); await app.start();
  const n = 120, pt = (f) => { const l = lift.line, k = f * (l.length - 1), i = Math.min(l.length - 2, Math.floor(k)); return [0, 1].map((j) => l[i][j] + (l[i + 1][j] - l[i][j]) * (k - i)); };
  const out = await app.run(Array.from({ length: n }, (_, i) => { const q = pt(0.3 + 0.69 * i / n); return { time: at('09:05:00') + i * lift.min * 60000 * 0.69 / n, lon: q[0], lat: q[1], accuracy: 12 }; }));
  const said = all(out); assert.equal(said.filter((x) => /You are on Ciampinoi/.test(x)).length, 1, said.join(' | ')); assert.ok(said.length <= 5, said.join(' | '));
  assert.match(out[60].card, /You are on Ciampinoi.*get off at the next station.*Then/); assert.ok(await app.state('(S) => S.nav.route.steps[0].k !== "lift"'));
}));

test('a lift further on is reported closed: at once another way without it', T, () => with_({}, async (app, p) => {
  const here = await app.state(base, 'Ciampinoi'); await app.plan('Ciampinoi', 'Corvara'); await app.start(); await app.run(still(here, at('09:01:00'), 20));
  const gone = await app.state('async (S) => { const l = S.nav.route.steps.filter((s) => s.k === "lift")[1].lift; S.shut.lifts.add(l); const m = await import(new URL("js/pages.js", document.baseURI).href); m.app.shutChanged(); return { id: l, name: S.net.lifts[l].name }; }');
  await app.until(() => app.state('(S, id) => S.nav.route.steps.some((s) => s.lift === id)', gone.id), (v) => !v);
  const said = await p.evaluate(() => window.__said.splice(0)); assert.ok(said.some((x) => /[Rr]eported closed/.test(x)), said.join(' | '));
  assert.ok(await app.state('(S, id) => S.nav.route.ok && !S.nav.route.steps.some((s) => s.lift === id)', gone.id)); assert.match(await p.textContent('#navText'), /Take the/);
  const later = all(await app.run(still(here, at('09:03:00'), 60))); assert.ok(!later.some((x) => /[Rr]eported closed/.test(x)), later.join(' | ')); // said once
}));

test('no way out: the reason is said once and can be read', T, () => with_({}, async (app, p) => {
  const top = await app.state('(S) => { const l = S.net.lifts.find((x) => x.name === "Ciampinoi"), q = S.net.nodes[l.b]; return [q.lon, q.lat]; }');
  await app.plan('Selva', 'Corvara'); await app.start(); const out = await app.run(still(top, at('16:05:00'), 300, { every: 5 })), said = all(out);
  assert.ok(said.filter((x) => /before you could get there/.test(x)).length === 1 && said.length <= 3, said.join(' | ')); assert.match(out.at(-1).text, /^No route from here$/); assert.match(out.at(-1).card, /lifts on the way close before you could get there/); assert.doesNotMatch(out.at(-1).card, /chosen time/);
  assert.match(await p.textContent('#navList'), /Arrival unknown/); assert.doesNotMatch(await p.textContent('#navList'), /\d\d:\d\d/);
  assert.ok(await p.evaluate(() => [...document.querySelectorAll('#navCard .words > *')].every((e) => e.scrollHeight <= e.clientHeight + 2)), 'text cut off');
}));

test('back on the way after "no route": the arrival is known again', T, () => with_({}, async (app, p) => {
  const here = await app.state(base, 'Ciampinoi'); await app.plan('Ciampinoi', 'Corvara'); await app.start(); await app.run(still(here, at('09:01:00'), 20)); assert.match(await p.textContent('#navList'), /\d\d:\d\d/);
  const k = Math.cos(here[1] * Math.PI / 180) * 111320, off = [here[0] - 400 / k, here[1] + 200 / 111195];
  await app.state('async (S) => { S.max = 1; S.nav.to = { ...S.nav.to, p: [10.9, 46.0], id: S.nav.to.id }; }'); // nothing leads there
  const out = await app.run(still(off, at('09:02:00'), 80)); assert.match(out.at(-1).text, /No route from here/); assert.match(await p.textContent('#navList'), /Arrival unknown/);
  await app.run(still(here, at('09:04:00'), 40)); assert.match(await p.textContent('#navText'), /Take the/); assert.match(await p.textContent('#navList'), /\d\d:\d\d/);
  // asked for by hand while on the way: the answer is written, not only spoken
  await p.click('#navList'); await p.click('#recalc'); await p.waitForFunction(() => /cannot be reached/.test(document.getElementById('toast')?.textContent)); // another short message may still be there
}));
test('hints at the start wait for the answer to a tap, and "new route" is answered even during a search', T, () => with_({ init: "Object.defineProperty(navigator, 'wakeLock', { value: undefined });" }, async (app, p) => {
  const here = await app.state(base, 'Ciampinoi'), shown = () => p.evaluate(() => window.__toasts.filter((x) => x.text)); await app.plan('Ciampinoi', 'Corvara');
  await p.evaluate(async () => { // writes down which short message was there and for how long; the first hint is pushed away at once
    const { toast } = await import(new URL('js/sheet.js', document.baseURI).href), list = window.__toasts = []; let done = false;
    setInterval(() => {
      const text = document.getElementById('toast')?.textContent || '', now = performance.now(), last = list.at(-1);
      if (last?.text === text) last.ms = now - last.from; else list.push({ text, from: now, ms: 0 });
      if (/screen off/.test(text) && !done) { done = true; toast('An answer', 1500); }
    }, 50);
  });
  await app.start(); await app.run(still(here, at('09:01:00'), 20));
  const first = await app.until(shown, (l) => l.length > 2); assert.deepEqual(first.slice(0, 3).map((x) => x.text.slice(0, 10)), ['This phone', 'An answer', 'This phone']);
  await app.state('async (S) => { S.max = 1; S.nav.to = { ...S.nav.to, p: [10.9, 46.0], id: S.nav.to.id }; const n = await import(new URL("js/nav.js", document.baseURI).href); n.reroute(); n.reroute(true); }');
  const all_ = await app.until(shown, (l) => { const i = l.findIndex((x) => /cannot be reached/.test(x.text)); return i >= 0 && i < l.length - 1; }), answer = all_.find((x) => /cannot be reached/.test(x.text));
  assert.ok(answer, all_.map((x) => x.text).join(' | ')); assert.ok(answer.ms > 7000, `the answer stayed for ${Math.round(answer.ms)} ms`);
}));
test('only a rough position: says what to switch on and goes on by hand', T, () => with_({}, async (app, p) => {
  const here = await app.state(base, 'Ciampinoi'); await app.plan('Ciampinoi', 'Corvara'); await app.start(); await app.run(still(here, at('09:01:00'), 40, { acc: 3000 }));
  assert.match(await p.textContent('#navCard'), /Precise Location/); await p.click('#navNext'); assert.equal(await app.state('(S) => S.nav.step'), 1);
  await app.run(still(here, at('09:02:00'), 30, { acc: 3000 })); assert.equal(await app.state('(S) => S.nav.step'), 1); assert.ok(await p.isVisible('#navPrev'));
}));

test('a long break beside the piste is quiet', T, () => with_({}, async (app) => {
  await app.plan('Dantercëpies I', 'Corvara'); await app.start();
  const line = await app.state('(S) => S.nav.route.steps.find((s) => s.k === "piste" && s.len > 500).line'), i = await app.state('(S) => S.nav.route.steps.findIndex((s) => s.k === "piste" && s.len > 500)');
  await app.state('async (S, i) => { const n = await import(new URL("js/nav.js", document.baseURI).href); n.goStep(i); }', i);
  const mid = Math.floor(line.length / 2), k = Math.cos(line[mid][1] * Math.PI / 180), dx = (line[mid][0] - line[mid - 1][0]) * k, dy = line[mid][1] - line[mid - 1][1], L = Math.hypot(dx, dy);
  await app.run(line.slice(0, mid + 1).map((q, j) => ({ time: at('09:20:00') + j * 6000, lon: q[0], lat: q[1], accuracy: 6 })));
  const hut = [line[mid][0] + dy / L * 135 / 111195 / k, line[mid][1] - dx / L * 135 / 111195], said = all(await app.run(still(hut, at('09:45:00'), 900, { every: 5 })));
  assert.ok(said.length <= 3, `${said.length}: ${said.join(' | ')}`);
}));

test('after the arrival nobody is sent back, and the guide ends by itself', T, () => with_({}, async (app, p) => {
  const { drive } = await import('../drive.js'); await app.plan('Dantercëpies I', 'Selva'); await app.start();
  const steps = await app.state('(S) => S.route.steps.map((s) => ({ k: s.k, line: s.line, foot: s.foot, ride: s.ride, len: s.len }))'), end = await app.state('(S) => S.routeTo.p');
  const out = await app.run(drive(steps, { seed: 5, start: at('09:01:00'), rate: 0.4, end })); assert.match(out.at(-1).text, /You have arrived/);
  const t0 = out.at(-1).time, near = await app.run(still([end[0] + 0.0008, end[1]], t0 + 5000, 60)); assert.match(near.at(-1).text, /You have arrived/); assert.deepEqual(all(near), []);
  const away = await app.run(still([end[0] + 0.004, end[1]], t0 + 90000, 20)); assert.deepEqual(all(away), []); assert.equal(await app.state('(S) => !!S.nav'), false); assert.ok(await p.isVisible('#tabRoute')); assert.equal(await p.$('#resume'), null);
}));

test('too late for the whole circuit: one tap leads home instead', T, () => with_({ at: '2026-12-28T13:10:00Z', here: { lon: 11.8738, lat: 46.4983 } }, async (app, p) => {
  await app.home('Selva'); await p.click('#tabSr'); await p.click('#find'); await p.waitForSelector('#noRoute'); assert.match(await p.textContent('#noRoute'), /full circuit is not possible/);
  await p.click('#findRest'); await p.waitForSelector('#startNav'); const r = await app.state('(S) => ({ ok: S.route.ok, arrive: S.route.arrive, lifts: S.route.lifts })'); assert.ok(r.ok && r.lifts >= 3 && r.arrive < 17 * 60, JSON.stringify(r));
}));
test('ended by a glove, and half way round after a restart: one tap goes on', T, () => with_({ prefs: { intro: 1, dest: { date: '2026-12-28', tour: 'cw' } }, at: '2026-12-28T12:00:00Z' }, async (app, p) => {
  const here = await app.state(base, 'Sole'); await p.evaluate((h) => { window.__here = { lon: h[0], lat: h[1] }; }, here); await app.home('Corvara');
  await p.click('#resume .btn'); await p.waitForSelector('#startNav'); assert.ok(await app.state('(S) => S.route.ok && S.route.lifts >= 5 && S.route.lifts < 14'));
  await app.start(); await p.click('#navEnd'); assert.match(await p.textContent('#resume'), /Continue to Sellaronda/); await p.click('#resume .btn:last-child'); assert.equal(await p.$('#resume'), null);
}));
});
