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
  assert.match(await p.textContent('#startFail'), /29 Dec at 09:00: start it then/); assert.equal(await app.state('(S) => !!S.nav'), false); assert.equal(await app.state('(S) => S.route.date'), '2026-12-29');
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
  assert.equal(c.at(-1).warn, '', 'said once, on the card'); assert.match(c.at(-1).card, /Closed since 16:30\. Ask the lift staff/); assert.ok(all(c).some((x) => /closed at 16:30\. Ask staff/.test(x)), 'and by the voice'); assert.doesNotMatch(c.at(-1).card, /Take the/);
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
/** The position is on, and somebody stands at `f` of the way (0 to 1), in the middle of a piste. */
const along = async (app, f, time) => {
  const p = await app.state('(S, f) => { const all = S.route.steps.filter((s) => s.k === "piste" && s.len > 400), l = all[Math.floor(all.length * f)].line; return l[Math.floor(l.length / 2)]; }', f);
  await app.page.evaluate((h) => { window.__here = { lon: h[0], lat: h[1] }; }, p); if (!await app.state('(S) => !!S.pos')) { await app.state('async () => { const g = await import(new URL("js/gps.js", document.baseURI).href); g.startGps(); }'); await app.until(() => app.state('(S) => !!S.pos'), Boolean); }
  await app.fixes([{ time: at(time), lon: p[0], lat: p[1], accuracy: 8 }]); return p;
};
const metresTo = '(S, p) => { const s = S.nav.route.steps, l = s.find((x) => x.line.length).line[0]; return { m: Math.hypot((l[0] - p[0]) * 76500, (l[1] - p[1]) * 111195), lifts: S.nav.route.lifts, tour: S.nav.route.tour, rest: S.routeRest }; }';
test('started half way along: the way from there, and for the Sellaronda the rest of it', T, () => with_({}, async (app, p) => {
  await app.plan('Selva', 'Arabba'); const all_ = await app.state('(S) => S.route.lifts'), spot = await along(app, 0.7, '09:50:00'); await app.start();
  const r = await app.state(metresTo, spot); assert.ok(r.m < 300, `begins ${Math.round(r.m)} m away`); assert.ok(r.lifts < all_); assert.match(await p.textContent('#toast'), /from where you are/);
  const said = all(await app.run(still(spot, at('09:50:10'), 40))); assert.ok(!said.some((s) => /off the route|New route/i.test(s)), said.join(' | ')); await p.click('#navEnd');
  await app.home('Selva'); await p.click('#tabSr'); await p.click('#srFrom'); await p.fill('#q', 'Selva'); await p.waitForTimeout(120); await p.click('#results li:first-child button'); await p.click('#find'); await p.waitForSelector('#startNav');
  const round = await app.state('(S) => S.route.lifts'), mid = await along(app, 0.5, '11:15:00'); await app.start(); const x = await app.state(metresTo, mid);
  assert.ok(x.m < 400, `begins ${Math.round(x.m)} m away`); assert.ok(x.lifts > 3 && x.lifts < round - 3, `${x.lifts} of ${round} lifts`); assert.equal(x.rest, true);
}));
test('a plan of some hours ago begins where somebody stands now', T, () => with_({ at: '2026-12-28T10:40:00Z' }, async (app, p) => {
  await app.plan('Selva', 'Arabba'); const spot = await along(app, 0.7, '12:30:00'); await app.start(); assert.ok((await app.state(metresTo, spot)).m < 300); assert.match(await p.textContent('#toast'), /for now/);
}));
test('no way from here: no guidance that leads nowhere, the page says why', T, () => with_({}, async (app, p) => {
  await app.plan('Selva', 'Corvara'); await along(app, 0.5, '09:01:00'); await app.fixes([{ time: at('09:02:00'), lon: 11.657, lat: 46.715, accuracy: 10 }]); await p.click('#startNav'); await p.waitForSelector('#startFail');
  assert.match(await p.textContent('#startFail'), /No route from here.*too far from the pistes and lifts/); assert.equal(await app.state('(S) => !!S.nav'), false); assert.ok(await p.isVisible('#startNav'));
  // begun without a position, and then it is a long way off: the plan comes back and says why
  await app.state('async (S) => { const g = await import(new URL("js/gps.js", document.baseURI).href); g.stopGps(); window.__here = null; }'); await app.start(); await app.run(still([11.657, 46.715], at('09:03:00'), 4));
  await p.waitForSelector('#startFail'); assert.match(await p.textContent('#startFail'), /No route from here.*too far/); assert.equal(await app.state('(S) => !!S.nav'), false); assert.match(await p.textContent('#sheetTitle'), /Corvara/);
}));
test('the Sellaronda ended right after the start: going on means all of it, later the rest of it', T, () => with_({ at: '2026-12-28T08:00:00Z' }, async (app, p) => {
  await app.home('Selva'); await p.click('#tabSr'); await p.click('#srFrom'); await p.fill('#q', 'Selva'); await p.waitForTimeout(120); await p.click('#results li:first-child button'); await p.click('#find'); await p.waitForSelector('#startNav');
  const round = await app.state('(S) => S.route.lifts'), begin = await app.state('(S) => S.routeAt'); await p.evaluate((h) => { window.__here = { lon: h[0], lat: h[1] }; }, begin); await app.start(); await app.run(still(begin, at('08:00:30'), 10)); await p.click('#navEnd');
  await p.click('#resume .btn'); await p.waitForSelector('#navCard'); assert.ok(await app.state('(S) => S.nav.route.lifts') >= round - 1);
  const step = await app.state('(S) => { const s = S.nav.route.steps, i = s.findIndex((x, j) => j > s.findIndex((y) => y.k === "lift") && x.k === "piste" && x.len > 300); return { i, line: s[i].line }; }');
  await app.state('async (S, i) => { const n = await import(new URL("js/nav.js", document.baseURI).href); n.goStep(i - 1); }', step.i); await app.run(step.line.map((q, j) => ({ time: at('08:20:00') + j * 5000, lon: q[0], lat: q[1], accuracy: 6 })));
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('ski.dest')).rest), true); await p.click('#navEnd'); await p.click('#resume .btn'); await p.waitForSelector('#navCard'); assert.equal(await app.state('(S) => S.routeRest'), true);
}));
test('sitting on a lift: the way begins at its next station, and nobody is told to walk or that there is no way', T, () => with_({ at: '2026-12-28T08:50:00Z' }, async (app, p) => {
  await app.home('Corvara'); const line = await app.state('(S) => S.net.lifts.find((x) => x.name === "Dantercëpies I").line'), a = line[0], b = line.at(-1), up = (f, t) => ({ time: t, lon: a[0] + (b[0] - a[0]) * f, lat: a[1] + (b[1] - a[1]) * f, accuracy: 8, speed: 5 }), t0 = at('09:00:10');
  await p.evaluate((h) => { window.__here = h; }, up(0.3, t0)); await p.click('#btnGps'); await app.until(() => app.state('(S) => !!S.pos'), Boolean); await app.run(Array.from({ length: 20 }, (_, i) => up(0.3 + i * 0.0025, t0 + i * 1000)));
  assert.match(await app.state('(S) => S.ride.lift.name'), /Dantercëpies I/); assert.match(await p.textContent('#notes'), /[Ll]eave by|last pass/); assert.doesNotMatch(await p.textContent('#notes'), /may not/);
  await app.plan(null, 'Corvara'); assert.match(await p.textContent('#fromLift'), /Dantercëpies I.*next station/); assert.notEqual(await app.state('(S) => S.route.steps[0].k'), 'reach');
  await p.click('#startNav'); await p.waitForSelector('#navCard'); const out = await app.run(Array.from({ length: 30 }, (_, i) => up(0.35 + i * 0.0025, t0 + (20 + i) * 1000))), said = all(out);
  assert.match(out.at(-1).text, /You are on Dantercëpies I.*next station/); assert.ok(said.length <= 1 && !said.some((x) => /walk|off the route/i.test(x)), said.join(' | '));
  await p.click('#navList'); await p.click('#recalc'); await p.waitForFunction(() => !document.querySelector('#recalc')); await p.waitForTimeout(2500);
  const asked = await app.run([up(0.43, t0 + 53000), up(0.4325, t0 + 54000)]); assert.match(asked.at(-1).text, /You are on Dantercëpies I.*next station/); assert.notEqual(await app.state('(S) => S.nav.route.steps[0].k'), 'reach');
  const top = await app.run(Array.from({ length: 30 }, (_, i) => up(Math.min(1, 0.93 + i * 0.0025), t0 + (300 + i) * 1000))); assert.doesNotMatch(top.at(-1).text, /You are on Dantercëpies I:/); assert.ok(!all(top).some((x) => /walk|off the route/i.test(x)), all(top).join(' | '));
}));
/** Positions along the cable of a lift, one a second: from the share f0 of the way at v metres a second (negative = the other way round). */
const cable = (app, name, f0, v, n, t0) => app.state(`(S, a) => {
  const l = S.net.lifts.find((x) => x.name.startsWith(a.name)), line = l.line, m = (p, q) => Math.hypot((q[0] - p[0]) * 76500, (q[1] - p[1]) * 111195), at = [0]; for (let i = 1; i < line.length; i++) at.push(at[i - 1] + m(line[i - 1], line[i]));
  return Array.from({ length: a.n }, (_, k) => { const x = Math.max(0, Math.min(at.at(-1), a.f0 * at.at(-1) + a.v * k)); let i = 1; while (i < line.length - 1 && at[i] < x) i++; const f = (x - at[i - 1]) / (at[i] - at[i - 1] || 1); return { time: a.t0 + k * 1000, lon: line[i - 1][0] + (line[i][0] - line[i - 1][0]) * f, lat: line[i - 1][1] + (line[i][1] - line[i - 1][1]) * f, accuracy: 6, speed: Math.abs(a.v) }; });
}`, { name, f0, v, n, t0 });
const switchOn = async (app, f) => { await app.page.evaluate((x) => { window.__here = x; }, f); await app.state('async () => { const g = await import(new URL("js/gps.js", document.baseURI).href); g.startGps(true); }'); await app.until(() => app.state('(S) => !!S.pos'), Boolean); };
test('in the queue beside another cable nobody is told to sit on that lift', T, () => with_({ at: '2026-12-28T08:50:00Z' }, async (app, p) => { // skied down to Corvara along the first metres of the Boè, now waiting
  const in_ = await cable(app, 'Boè', 0.05, -8, 14, at('09:00:00')); await switchOn(app, in_[0]); await app.run(in_); const end = in_.at(-1); await app.run(still([end.lon, end.lat], at('09:00:14'), 25)); assert.equal(await app.state('(S) => S.ride'), null);
  const by = await cable(app, 'Boè', 0, 9, 11, at('09:01:00')); await app.run(by); await app.run(still([by.at(-1).lon, by.at(-1).lat], at('09:01:11'), 8)); assert.equal(await app.state('(S) => S.ride'), null, 'the first metres beside a cable are no ride');
}));
test('a nearly flat gondola the other way round is a ride too', T, () => with_({ at: '2026-12-28T09:20:00Z' }, async (app, p) => {
  const f = await cable(app, 'Borest', 0.8, -4, 26, at('09:30:00')); await switchOn(app, f[0]); await app.run(f); await app.plan(null, 'Arabba');
  assert.match(await p.textContent('#fromLift'), /Borest/); assert.ok(!await app.state('(S) => S.route.steps.slice(0, 1).some((s) => s.k === "reach" && s.len > 150)')); const n = await app.state('(S) => { const l = S.net.lifts.find((x) => x.name.startsWith("Borest")); return S.ride.node === l.a; }'); assert.ok(n);
}));
test('a gondola with a middle station: stay on, also after the phone slept through it', T, () => with_({ at: '2026-12-28T09:10:00Z' }, async (app, p) => {
  const name = 'Schilling', f = await cable(app, name, 0.08, 5, 24, at('09:20:00')); await switchOn(app, f[0]); await app.run(f); await app.plan(null, 'Maranza'); await p.click('#startNav'); await p.waitForSelector('#navCard');
  const a = await app.run(await cable(app, name, 0.13, 5, 6, at('09:20:40'))); assert.match(a.at(-1).text, /You are on Schilling.*stay on at the next station/); assert.ok(!all(a).some((x) => /get off|Take the gondola Schilling/.test(x)), all(a).join(' | '));
  const b = await app.run(await cable(app, name, 0.8, 5, 25, at('09:25:20'))); assert.doesNotMatch(b.at(-1).text, /You are on/); assert.ok(!all(b).some((x) => /Take the gondola Schilling/.test(x)), all(b).join(' | '));
}));
test('in the wrong gondola and back again: get off at the next station, not "stay on"', T, () => with_({ at: '2026-12-28T09:10:00Z' }, async (app, p) => {
  const f = await cable(app, 'Kronplatz I /', 0.08, 5, 24, at('09:20:00')); await switchOn(app, f[0]); await app.run(f); await app.plan(null, 'Riscone'); await p.click('#startNav'); await p.waitForSelector('#navCard');
  const a = await app.run(await cable(app, 'Kronplatz I /', 0.13, 5, 5, at('09:20:40'))); assert.match(a.at(-1).text, /get off at the next station/); assert.ok(!all(a).some((x) => /stay on/.test(x)));
}));
test('the lift stops soon after the ride was noticed: nobody is told to walk', T, () => with_({ at: '2026-12-28T09:20:00Z' }, async (app, p) => {
  const f = await cable(app, 'Boè', 0.35, 5, 14, at('09:30:00')); await switchOn(app, f[0]); await app.run(f); await app.plan(null, 'Arabba'); await p.click('#startNav'); await p.waitForSelector('#navCard');
  const e = f.at(-1), out = await app.run(still([e.lon, e.lat], at('09:30:15'), 90)); assert.match(out.at(-1).text, /You are on Boè/); assert.ok(!all(out).some((x) => /walk|ski bus/i.test(x)), all(out).join(' | '));
}));
test('late for the last pass, in time again, late a second time: said both times', T, () => with_({ at: '2026-12-28T08:50:00Z' }, async (app, p) => {
  const begin = await app.state('(S) => { const l = S.net.lifts.find((x) => /^Arabba Fly/.test(x.name)), q = S.net.nodes[l.a]; return [q.lon, q.lat]; }'); await switchOn(app, { lon: begin[0], lat: begin[1], accuracy: 8 }); await app.home('Arabba');
  await p.click('#tabSr'); await p.click('#dir [data-value=ccw]'); await p.waitForTimeout(150); await p.click('#find'); await p.waitForSelector('#startNav'); await app.start();
  const said = async (time) => all(await app.run(still(begin, at(time), 6))).filter((x) => /might not cross the last pass/.test(x)).length; // the clock alone decides: it is turned on and back
  assert.equal(await said('09:01:00'), 0, 'in time'); assert.equal(await said('12:00:00'), 1, 'late'); assert.equal(await said('12:01:00'), 0, 'not again and again'); assert.equal(await said('09:02:00'), 0, 'in time again'); assert.equal(await said('12:02:00'), 1, 'late a second time');
}));
test('two searches at once: only the newest one changes the screen', T, () => with_({}, async (app) => {
  const r = await app.state(`async (S) => {
    const { plan } = await import(new URL('js/plans.js', document.baseURI).href), n = S.net.nodes, at = (x) => { const l = S.net.lifts.find((y) => y.name === x), q = n[l.a]; return { type: 'poi', kind: 'station', p: [q.lon, q.lat] }; };
    const a = plan('route', { from: at('Ciampinoi'), to: at('Dantercëpies I') }), b = plan('route', { from: at('Dantercëpies I'), to: at('Ciampinoi') }), x = await a, y = await b, z = await plan('route', { from: at('Ciampinoi'), to: at('Dantercëpies I'), wanted: () => false });
    return { x: x.reason, y: y.ok, z: z.reason, kept: S.route === y };
  }`); assert.deepEqual(r, { x: 'old', y: true, z: 'old', kept: true });
}));
test('position refused: the message that names the settings stays', T, () => with_({ init: 'navigator.geolocation.watchPosition = (ok, no) => { setTimeout(() => no({ code: 1 }), 20); return 1; };' }, async (app, p) => {
  await app.plan('Selva', 'Corvara'); await app.start(); await p.click('#navList'); await p.click('#recalc'); await p.waitForTimeout(700); assert.match(await p.textContent('#toast'), /Allow location for this site/);
}));
test('a hint that lies under the list of steps comes again', T, () => with_({ init: "Object.defineProperty(navigator, 'wakeLock', { value: undefined });" }, async (app, p) => {
  const text = () => p.evaluate(() => { const e = document.getElementById('toast'); return e && e.getClientRects().length ? e.textContent : ''; }); await app.plan('Selva', 'Corvara'); await app.start();
  // Inside the page and at once: on a slow computer the hint would otherwise have been on the screen long enough to be read.
  const hint = await p.evaluate(() => new Promise((r) => { const look = setInterval(() => { const e = document.getElementById('toast'); if (e && e.getClientRects().length) { clearInterval(look); const x = e.textContent; document.getElementById('navList').click(); r(x); } }, 20); }));
  assert.match(hint, /screen off/); await app.until(text, (x) => !x); // now it lies under the list
  assert.match(await app.until(text, Boolean), /screen off/); // and comes again, over the list if that is still open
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
test('the Sellaronda that was under way is offered again, also when the map has changed in between', T, () => with_({ prefs: { intro: 1, mapIs: '1,2,3,4', dest: { date: '2026-12-28', tour: 'ccw', rest: true } } }, async (app) => {
  await app.open(); assert.match(await app.page.textContent('#resume'), /Sellaronda/);
}));
test('a destination and runs to avoid that were remembered with an older map are forgotten', T, () => with_({ prefs: { intro: 1, mapIs: '1,2,3,4', dest: { date: '2026-12-28', type: 'lift', id: 5 }, shut: { date: '2026-12-28', lifts: [3], pistes: [7] } } }, async (app, p) => {
  assert.equal(await p.$('#resume'), null); assert.deepEqual(await app.state('(S) => [S.shut.lifts.size, S.shut.pistes.size, S.resume]'), [0, 0, null]);
}));
test('ended by a glove, and half way round after a restart: one tap goes on', T, () => with_({ prefs: { intro: 1, dest: { date: '2026-12-28', tour: 'cw', rest: true } }, at: '2026-12-28T12:00:00Z' }, async (app, p) => {
  const here = await app.state(base, 'Sole'); await p.evaluate((h) => { window.__here = { lon: h[0], lat: h[1] }; }, here); await app.home('Corvara');
  await p.click('#resume .btn'); await p.waitForSelector('#navCard'); assert.ok(await app.state('(S) => S.nav.route.ok && S.nav.route.lifts >= 5 && S.nav.route.lifts < 14')); // one tap, not two
  await p.click('#navEnd'); assert.match(await p.textContent('#resume'), /Continue to Sellaronda/); await p.click('#resume .btn:last-child'); assert.equal(await p.$('#resume'), null);
}));
});
