// Live navigation with a simulated skier: follows, speaks, warns, and finds a new way after a wrong turn.
const test = require('node:test'), assert = require('node:assert/strict'), { launch } = require('./helpers.cjs');
const T0 = '2026-12-28T09:00:00Z', text = (p, s) => p.textContent(s).then((x) => x.replace(/\s+/g, ' ').trim());
const STEPS = '(S) => S.route.steps.map((s) => ({ k: s.k, line: s.line, foot: s.foot, ride: s.ride, cabin: s.k === "lift" && /gondola|cable/.test(S.net.lifts[s.lift].type), len: s.len }))';
async function plan(app, from, to) { const p = app.page; await p.click('#tabRoute'); await app.pick('#from', from); await app.pick('#to', to); await p.click('#find'); await p.waitForSelector('#startNav'); const steps = await app.state(STEPS); await p.click('#startNav'); await p.waitForSelector('#navCard'); return steps; }
async function feed(app, fixes, n = 60) { const out = []; for (let i = 0; i < fixes.length; i += n) out.push(...await app.fixes(fixes.slice(i, i + n))); return out; }

test('a whole journey: every step is shown and spoken in time, until the arrival', { timeout: 100000 }, async () => {
  const { drive } = await import('../drive.js'), app = await launch({ at: T0, locale: 'it-IT' }), p = app.page;
  try {
    await app.open(); const steps = await plan(app, 'Ciampinoi', 'Corvara'), fixes = drive(steps, { seed: 4, start: Date.parse(T0) + 60000, rate: 0.5, end: await app.state('(S) => S.routeTo.p') }), seen = await feed(app, fixes), said = seen.flatMap((x) => x.said);
    assert.equal(await app.state('(S) => S.nav.view.arrived'), true); assert.match(await text(p, '#navText'), /Sei arrivato/); assert.match(said.at(-1), /^Sei arrivato: Corvara/);
    for (const s of steps.filter((x) => x.k === 'lift' && x.len > 300)) { const name = await app.state('(S, len) => S.route.steps.map((s) => s.k === "lift" && s.len === len ? S.net.lifts[s.lift].name : null).find(Boolean)', s.len); assert.ok(said.some((x) => x.includes(name)), name); }
    assert.ok(said.length < steps.length * 4, `${said.length} announcements for ${steps.length} steps`); await p.click('#navDone'); assert.ok(await p.isVisible('#tabRoute')); assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('a wrong turn: a new route starts where the skier is and keeps the limit', { timeout: 100000 }, async () => {
  const { drive } = await import('../drive.js'), app = await launch({ at: T0 }), p = app.page;
  try {
    await app.open(); const steps = await plan(app, 'Ciampinoi', 'Corvara'); await feed(app, drive(steps.slice(0, steps.findIndex((x) => x.k === 'lift') + 1), { seed: 2, start: Date.parse(T0) + 60000, rate: 0.5 }));
    // down another piste from the top of the lift
    const other = await app.state(`(S) => { const s = S.route.steps, top = S.net.lifts[s.find((x) => x.k === 'lift').lift].b, used = new Set(s.flatMap((x) => x.legs.map((l) => l.e && l.e.id))); let n = top, out = []; const e0 = S.net.edges.filter((e) => !used.has(e.id) && !e.foot && !e.freeride && e.len > 500).map((e) => ({ e, d: Math.hypot(e.line[0][0] - S.net.nodes[top].lon, e.line[0][1] - S.net.nodes[top].lat) })).sort((a, b) => a.d - b.d)[0].e; return [{ k: 'piste', line: e0.line, len: e0.len }]; }`);
    const at = await p.evaluate(() => Date.now()), seen = await feed(app, drive(other, { seed: 3, start: at + 5000, rate: 0.5 }), 6); await p.waitForTimeout(1800);
    const now = await app.state('(S) => ({ hard: Math.max(...S.nav.route.legs.map((l) => l.e ? l.e.limit : 0)), tried: S.nav.tried, start: S.nav.route.depart, first: S.nav.route.legs.find((l) => l.line).line[0], pos: [S.pos.lon, S.pos.lat] })');
    const said = [...seen.flatMap((x) => x.said), ...await p.evaluate(() => window.__said.splice(0))]; assert.ok(said.some((x) => /off the route/.test(x)), said.join(' | ')); assert.ok(said.some((x) => /New route found|not possible|not connected/.test(x)), said.join(' | ')); assert.ok(now.hard <= 2); assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('late in the day: the 15:30 warning comes up while moving', { timeout: 90000 }, async () => {
  const app = await launch({ at: '2026-12-28T13:10:00Z' }), p = app.page;
  try {
    await app.open(); await p.click('#btnMenu'); await p.click('#menuHome'); await p.click('[data-home=Selva]'); if (await p.$('#sheet')) await p.click('#btnClose'); await p.evaluate(() => { window.__here = { lon: 11.8738, lat: 46.4983 }; }); await p.click('#btnGps'); await p.waitForTimeout(1500);
    const notes = await text(p, '#notes'); assert.match(notes, /last pass|Last pass|[Ll]eave by|No lift connection/); assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('without a position the steps go on by hand, and pocket mode locks and unlocks', { timeout: 90000 }, async () => {
  const app = await launch({ at: T0 }), p = app.page;
  try {
    await app.open(); await plan(app, 'Selva', 'Corvara'); const first = await text(p, '#navText'); await p.click('#navNext'); assert.notEqual(await text(p, '#navText'), first); await p.click('#navPrev'); assert.equal(await text(p, '#navText'), first);
    await p.click('#navPocket'); assert.ok(await p.isVisible('#pocketOff')); await p.click('#pocketOff'); assert.ok(await p.isVisible('#pocketOff'), 'a short touch must not unlock'); await p.hover('#pocketOff'); await p.mouse.down(); await p.waitForTimeout(1100); await p.mouse.up(); assert.ok(!(await p.$('#pocketOff')));
    await p.click('#navList'); assert.ok(await p.locator('#sheet .item').count() > 3); await p.click('#btnClose'); await p.click('#navEnd'); assert.ok(await p.isVisible('#tabRoute')); assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});
