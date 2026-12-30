// Top speed and figures of the day: checked with a simulated skier whose true values are known.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Tally, Trace, kmh, under } from '../docs/js/tally.js';
import { seated, cabinDown } from '../docs/js/guide.js';
import { metres } from '../docs/js/net.js';
import { planRoute } from '../docs/js/plan.js';
import { dice, drive } from './drive.js';
import { net, adj, find, DAY } from './helpers.js';
import { fold } from '../docs/js/search.js';

const piste = (f) => (was) => under(net, f.p, was);
/** Adds the speed a phone reports: the true one of the simulated skier with a small error, and now and then nonsense. */
function ski(fixes, { report = true, wild = 0, seed = 5 } = {}) {
  const tally = new Tally(), rnd = dice(seed); let trail = [], ride = null, true_ = 0;
  fixes.forEach((x, i) => {
    const a = fixes[Math.max(0, i - 2)], b = fixes[Math.min(fixes.length - 1, i + 2)], v = Math.max(0, metres(a.lon, a.lat, b.lon, b.lat) / ((b.time - a.time) / 1000 || 1)), odd = rnd() < wild;
    const f = { p: [x.lon, x.lat], time: x.time, acc: x.accuracy, speed: report ? (odd ? 60 + rnd() * 40 : Math.max(0, v + (rnd() - 0.5))) : null };
    if (odd && rnd() < 0.5) f.p = [x.lon + 0.01, x.lat];
    trail = trail.filter((q) => f.time - q.time < 20000); if (f.acc <= 60) trail.push({ p: f.p, time: f.time, acc: f.acc }); ride = seated(net, ride, trail);
    if (x.piste) true_ = Math.max(true_, v); tally.add(f, ride, piste(f));
  });
  return { tally, true_ };
}
const way = (from, to) => { const r = planRoute(net, adj, find('town', from), find('town', to), { max: 3, date: DAY, min: 600 }); assert.ok(r.ok, `${from} ${to}`); return { r, fixes: drive(r.steps, { seed: 3 }).map((f) => ({ ...f, piste: r.steps[f.step].k === 'piste' })) }; };

test('a day on skis: speed, way, height and lifts come out close to the truth', () => {
  const { r, fixes } = way('Selva', 'Arabba'), { tally: x, true_ } = ski(fixes), f = x.figures();
  assert.ok(Math.abs(f.top - true_) < 2.5, `top ${kmh(f.top)} km/h, true ${kmh(true_)}`);
  assert.ok(f.dist > r.ski * 0.75 && f.dist < r.ski * 1.35, `${f.dist} m of ${r.ski}`);
  assert.ok(f.down > r.down * 0.75 && f.down < r.down * 1.25, `${f.down} m down of ${r.down}`);
  assert.ok(Math.abs(f.lifts - r.steps.filter((s) => s.k === 'lift').length) <= 1, `${f.lifts} lifts`);
});
/** The runs of a journey, once between two lifts, that must count (clearly long enough) or may count (nearly). */
function runsOf(r) {
  const must = [], may = []; let m = new Map(); const end = () => { for (const [k, x] of m) { const need = Math.max(120, Math.min(400, net.pistes.filter((p) => (fold(p.name) || p.ref) === k).reduce((s, p) => s + p.len, 0) * 0.4)); if (x >= need * 1.2) must.push(k); if (x >= need * 0.55) may.push(k); } m = new Map(); };
  for (const l of r.legs) { if (l.k === 'lift') end(); else if (l.k === 'piste') { const p = net.pistes[l.piste], k = fold(p.name) || p.ref; if (!p.connection && !p.foot && (p.name || p.ref)) m.set(k, (m.get(k) || 0) + l.len); } } end(); return { must: must.length, may: may.length };
}
test('the runs that were skied are counted, neither the links between them nor the run beside', () => {
  for (const [a, b] of [['Selva', 'Arabba'], ['Arabba', 'Selva'], ['Corvara', 'Canazei'], ['Ortisei', 'San Cassiano'], ['Riscone', 'San Vigilio'], ['Alleghe', 'Pecol']]) { const { r, fixes } = way(a, b), n = ski(fixes).tally.figures().runs, real = runsOf(r); assert.ok(n >= real.must - 1 && n <= real.may + 1, `${a} ${b}: ${n} counted, ${real.must} to ${real.may} skied`); }
});
test('the same run again after a lift counts again, a short look at it does not', () => {
  const x = new Tally(), east = (m) => [11.8 + m / 76500, 46.5]; let s = 0; const go = (from, to, ele, run) => { for (let m = from; m < to; m += 10) x.add({ p: east(m), time: 1e12 + s++ * 1000, acc: 6, speed: 10 }, null, () => ({ ele: ele - m * 0.2, run, len: 1500 })); };
  go(0, 900, 2300, '1|A'); assert.equal(x.runs, 1); const at = x.runs; for (let i = 0; i < 60; i++) x.add({ p: east(900), time: 1e12 + s++ * 1000, acc: 6, speed: 3 }, { lift: { id: 4 }, since: 1e12 + (s - i) * 1000, seen: 1e12 + s * 1000 }, () => null);
  go(0, 900, 2300, '1|A'); assert.equal(x.runs, at + 1); go(900, 1000, 2300, '2|B'); assert.equal(x.runs, at + 1);
});
test('laps on the same lift: every ride counts, and every run', () => {
  let rides = 0, lifts = 0, runs = 0, n = 0; for (const l of net.lifts.filter((x) => /chair|gondola/.test(x.type) && x.len > 700 && x.len < 1800 && !x.mid.length)) {
    const at = (i) => ({ type: 'poi', kind: 'station', p: [net.nodes[i].lon, net.nodes[i].lat] }), r = planRoute(net, adj, at(l.b), at(l.a), { max: 3, date: DAY, min: 600, quiet: true }); if (!r.ok || r.steps.some((s) => s.k !== 'piste')) continue;
    const lap = [{ k: 'lift', line: l.line, ride: l.min, lift: l.id }, ...r.steps], f = ski(drive([...lap, ...lap, ...lap], { seed: 3 }).map((x) => ({ ...x, piste: false }))).tally.figures(); rides += 3; lifts += f.lifts; runs += f.runs / runsOf(r).may || 0; if (++n >= 12) break;
  }
  assert.ok(Math.abs(lifts - rides) <= 2, `${lifts} lifts counted of ${rides}`); assert.ok(runs > rides * 0.6, `${runs} of ${rides}`);
});
test('whoever walks up beside a run has not skied; in Low Power Mode the top speed is not far off and never too high', () => {
  const l = net.lifts.find((x) => /Sotsaslong/.test(x.name)), at = (i) => ({ type: 'poi', kind: 'station', p: [net.nodes[i].lon, net.nodes[i].lat] }), r = planRoute(net, adj, at(l.b), at(l.a), { max: 3, date: DAY, min: 600, quiet: true }), line = r.steps.flatMap((s) => s.line).reverse(), up = []; let t = 0;
  for (let i = 1; i < line.length; i++) { const d = metres(...line[i - 1], ...line[i]), n = Math.ceil(d / 1.1); for (let k = 0; k < n; k++) up.push({ lon: line[i - 1][0] + (line[i][0] - line[i - 1][0]) * k / n, lat: line[i - 1][1] + (line[i][1] - line[i - 1][1]) * k / n, time: 1e12 + t++ * 1000, accuracy: 6 }); }
  const f = ski(up).tally.figures(); assert.ok(f.dist < 60 && f.down < 15 && f.runs === 0 && f.top < 1, JSON.stringify(f));
  const { fixes } = way('Selva', 'Arabba'), { true_ } = ski(fixes), slow = ski(fixes.filter((_, i) => i % 9 === 0)).tally.figures(); assert.ok(slow.top <= true_ + 1 && slow.top > true_ * 0.6, `${kmh(slow.top)} of ${kmh(true_)}`);
});
test('the phone closes the app on the lift or on the run: neither is counted twice', () => {
  const l = net.lifts.find((x) => /Sotsaslong/.test(x.name)), at = (i) => ({ type: 'poi', kind: 'station', p: [net.nodes[i].lon, net.nodes[i].lat] }), r = planRoute(net, adj, at(l.b), at(l.a), { max: 3, date: DAY, min: 600, quiet: true }), fixes = drive([{ k: 'lift', line: l.line, ride: l.min, lift: l.id }, ...r.steps], { seed: 3 });
  const go = (cut) => { let tally = new Tally(), trail = [], ride = null; fixes.forEach((x, i) => { if (i === cut) { tally = new Tally(JSON.parse(JSON.stringify(tally.kept()))); trail = []; ride = null; } const f = { p: [x.lon, x.lat], time: x.time, acc: x.accuracy, speed: null }; trail = trail.filter((q) => f.time - q.time < 20000); trail.push({ p: f.p, time: f.time, acc: f.acc }); ride = seated(net, ride, trail); tally.add(f, ride, piste(f)); }); const { lifts, runs } = tally.figures(); return [lifts, runs]; };
  const top = fixes.findIndex((f) => f.step > 0), whole = go(-1); assert.equal(whole[0], 1); assert.deepEqual(go(Math.round(top * 0.6)), whole, 'on the lift'); for (const k of [0.5, 0.7, 0.9]) assert.deepEqual(go(Math.round(top + (fixes.length - top) * k)), whole, `on the run, ${k}`);
});
test('a peak that lasts one second is not lost', () => {
  const x = new Tally(), v = (s) => (s === 40 || s === 41 ? 25 : Math.max(15, 25 - Math.min(Math.abs(s - 40), Math.abs(s - 41)) * 3)); let m = 0; for (let s = 0; s < 100; s++) { m += v(s); x.add({ p: [11.8 + m / 76500, 46.5], time: 1e12 + s * 1000, acc: 6, speed: v(s) }, null, () => ({ ele: 2300 - m * 0.2 })); }
  assert.equal(kmh(x.figures().top), 90);
});
test('jumps of the position and impossible speeds never become the top speed', () => {
  const { fixes } = way('Selva', 'Arabba'), { tally, true_ } = ski(fixes, { wild: 0.05 });
  assert.ok(tally.top <= true_ + 2.5, `${kmh(tally.top)} of ${kmh(true_)}`); assert.ok(tally.top > true_ * 0.6);
});
test('a phone that reports no speed still gives a sensible one', () => {
  const { fixes } = way('Selva', 'Arabba'), { tally, true_ } = ski(fixes, { report: false });
  assert.ok(tally.top > true_ * 0.5 && tally.top < true_ + 4, `${kmh(tally.top)} of ${kmh(true_)}`);
});
test('riding a fast lift, sitting in a bus and standing still count for nothing', () => {
  const l = net.lifts.find((x) => x.type === 'cable_car' && x.len > 1500), fast = [], at = (t) => { const n = l.line.length - 1, a = l.line[0], b = l.line[n]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  for (let s = 0; s * 10 < l.len; s++) { const p = at(s * 10 / l.len); fast.push({ lon: p[0], lat: p[1], time: 1e12 + s * 1000, accuracy: 6 }); }
  assert.ok(ski(fast).tally.top < 1, 'lift');
  const bus = []; for (let s = 0; s < 300; s++) bus.push({ lon: 11.9 + s * 0.0003, lat: 46.9, time: 1e12 + s * 1000, accuracy: 6 }); assert.deepEqual(ski(bus).tally.figures(), { top: 0, topAt: 0, dist: 0, down: 0, ski: 0, lifts: 0, runs: 0 });
  const rnd = dice(9), e = net.edges.find((x) => x.len > 500), still = []; for (let s = 0; s < 900; s++) still.push({ lon: e.line[1][0] + (rnd() - 0.5) * 6e-5, lat: e.line[1][1] + (rnd() - 0.5) * 4e-5, time: 1e12 + s * 1000, accuracy: 8 });
  const y = ski(still).tally.figures(); assert.ok(y.dist < 60 && y.top < 3, JSON.stringify(y));
});
test('a car beside a piste, a jump after unlocking and the last metres of a lift give no top speed', () => {
  const at = (n, p, ele, v) => ({ f: { p, time: 1e12 + n * 1000, acc: 6, speed: v }, ele }), feed = (l) => { const x = new Tally(); for (const { f, ele } of l) x.add(f, null, () => (ele === null ? null : { ele })); return kmh(x.figures().top); }, east = (m) => [11.8 + m / 76500, 46.5];
  const car = Array.from({ length: 200 }, (_, s) => at(s, east(s * 19), s > 60 && s < 90 ? 1500 - s : null, 19)); assert.equal(feed(car), 0, 'a road that touches a piste');
  assert.equal(feed(Array.from({ length: 80 }, (_, s) => at(s, east(s * 8), 1500 + s, 8))), 0, 'uphill');
  assert.equal(feed(Array.from({ length: 80 }, (_, s) => at(s, s ? east(0) : east(90), 1500 - s * 0.1, null))), 0, 'one wrong first position');
  const run = Array.from({ length: 120 }, (_, s) => at(s, east(s * 15), 2300 - s * 3, 15)); assert.equal(feed(run), 54); assert.ok(feed(run.filter((_, i) => i % 9 === 0)) >= 45, 'only one position every nine seconds, as in low power mode');
});
test('riding a cabin down is not skiing', () => {
  let n = 0; for (const l of net.lifts.filter((x) => /gondola|cable_car|funicular/.test(x.type) && x.len > 900)) {
    const line = [...l.line].reverse(), v = Math.min(10, Math.max(5, l.len / l.min / 60)), trail = []; let here = 0, seen = 0, left = 0, k = 1;
    for (let s = 0; k < line.length; s++) { let need = s * v - left; while (k < line.length && metres(...line[k - 1], ...line[k]) < need) { const d = metres(...line[k - 1], ...line[k]); left += d; need -= d; k++; } if (k >= line.length) break; const d = metres(...line[k - 1], ...line[k]) || 1, a = line[k - 1], b = line[k]; trail.push({ p: [a[0] + (b[0] - a[0]) * need / d, a[1] + (b[1] - a[1]) * need / d], time: s * 1000, acc: 8 }); if (trail.length > 20) trail.shift(); if (s > 18) { here++; if (cabinDown(net, trail)) seen++; } }
    n++; assert.ok(seen > here * 0.95, `${l.name}: ${seen} of ${here}`);
  }
  assert.ok(n > 40);
});
test('figures of the same day go on after a restart, nonsense from the storage is ignored', () => {
  assert.equal(new Tally({ top: 15, dist: 900, lifts: 3 }).figures().dist, 900); assert.equal(new Tally({ top: 'x', dist: -4 }).figures().top, 0); assert.equal(new Tally(null).figures().lifts, 0);
});

test('the line of the way done: no scribble while standing, no straight line over a gap or to a wrong position', () => {
  const x = new Trace(), rnd = dice(4), at = (m, time, off = 0, acc = 6) => ({ p: [11.8 + (off + (rnd() - 0.5) * 4) / 76700, 46.5 - m / 111195], time: time * 1000, acc }), points = () => x.lines.reduce((s, l) => s + l.length, 0), long = () => Math.max(...x.lines.flatMap((l) => l.slice(1).map((p, i) => metres(...l[i], ...p))));
  for (let s = 0; s < 300; s++) x.add(at(0, s)); assert.ok(points() <= 3, `${points()} points while standing`); // five minutes in a queue
  for (let s = 0; s < 100; s++) x.add(at(s * 12, 300 + s)); assert.equal(x.lines.length, 1); assert.ok(points() > 60 && points() < 104, `${points()}`); const n = points();
  x.add(at(1200, 401, 3000)); assert.equal(points(), n, 'a single jump is left out'); for (let s = 0; s < 20; s++) x.add(at(1210 + s * 12, 402 + s)); assert.equal(x.lines.length, 1); assert.ok(long() < 60);
  x.add(at(1500, 425, 0, 200)); assert.ok(long() < 60, 'a position known to 200 m is no place on a line');
  for (let s = 0; s < 20; s++) x.add(at(4000 + s * 12, 900 + s)); assert.equal(x.lines.length, 2, 'after minutes without a position a new line begins'); assert.ok(long() < 60);
  x.cut(); for (let s = 0; s < 20; s++) x.add(at(4300 + s * 12, 960 + s)); assert.equal(x.lines.length, 3, 'stopped and started again');
  for (let s = 0; s < 20000; s++) x.add(at(5000 + s * 12, 1000 + s)); assert.ok(x.lines.every((l) => l.length <= 6000)); x.clear(); assert.deepEqual(x.lines, []);
});

test('twenty minutes in the queue with a weak position are not skiing, and leave no scribble', () => {
  const at = [11.76, 46.555];
  for (const [acc, most] of [[10, 60], [20, 120], [30, 160]]) {
    const rnd = dice(acc), t = new Tally(), l = new Trace(), bell = () => rnd() + rnd() + rnd() + rnd() - 2; let x = 0, y = 0, n = 0;
    for (let i = 0; i < 1200; i++) { x = x * 0.984 + bell() * acc * 0.31 * 0.6; y = y * 0.984 + bell() * acc * 0.31 * 0.6; const f = { p: [at[0] + x / 76500, at[1] + y / 111200], time: 1.77e12 + i * 1000, acc, speed: null }; t.add(f, null, () => ({ ele: 1600 })); if (l.add(f)) n++; }
    assert.ok(t.figures().dist < most, `accuracy ${acc}: ${Math.round(t.figures().dist)} m`); assert.ok(n < 14, `accuracy ${acc}: ${n} points`); assert.equal(t.figures().top, 0);
  }
});

test('two lifts side by side: one ride is one lift', () => {
  let n = 0; const more = [];
  for (const [a, b] of net.lifts.flatMap((l) => net.lifts.filter((x) => x.id > l.id && x.type === l.type && metres(...x.line[0], ...l.line[0]) < 60 && metres(...x.line.at(-1), ...l.line.at(-1)) < 60).map((x) => [l, x]))) for (const seed of [2, 6]) {
    const l = seed === 2 ? a : b; if (l.len < 400) continue; n++; const { tally } = ski(drive([{ k: 'lift', line: l.line, ride: l.min, len: l.len }], { seed, noise: 5, loss: 0 })); if (tally.lifts > 1) more.push(`${l.name}: ${tally.lifts}`);
  }
  assert.ok(n >= 8, String(n)); assert.deepEqual(more, []);
});
