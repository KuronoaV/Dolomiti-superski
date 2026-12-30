// Live guidance, driven by a simulated skier with a simulated GPS: the right step at the right moment, wrong turns and wrong lifts noticed, a new route found.
import test from 'node:test';
import assert from 'node:assert/strict';
import { net, adj, find, lift, DAY, index } from './helpers.js';
import { drive } from './drive.js';
import { metres } from '../docs/js/net.js';
import { project } from '../docs/js/router.js';
import { planRoute, planSellaronda } from '../docs/js/plan.js';
import { findHomes } from '../docs/js/tour.js';
import { Tracker, prompt, ridingLift, seated, turnTo, turnBetween, headingAt, MAX_ACCURACY } from '../docs/js/guide.js';

const homes = findHomes(index), T = (n) => (homes.find((h) => h.n === n) || { i: find('town', n) }).i;
const CABINS = new Set(['gondola', 'cable_car', 'funicular', 'mixed_lift']);
const real = (r) => r.steps.map((s) => (s.k === 'lift' ? { ...s, cabin: CABINS.has(net.lifts[s.lift].type) } : s));
const plan = (a, b, max = 3) => planRoute(net, adj, a, b, { max, date: DAY, min: 540 });

const WAYS = [
  ['Selva → Corvara', T('Selva'), T('Corvara'), 2], ['Ortisei → San Cassiano', T('Ortisei'), T('San Cassiano'), 3], ['Alba → Colfosco', T('Alba'), T('Colfosco'), 3], ['Arabba → Malga Ciapela', T('Arabba'), T('Malga Ciapela'), 3],
  ['Riscone → San Vigilio', T('Riscone'), T('San Vigilio'), 3], ['Cortina → Corvara', T('Cortina'), T('Corvara'), 2], ['Versciaco → Sesto', T('Versciaco di Sotto'), T('Sesto'), 3], ['Alleghe → Pecol', T('Alleghe'), T('Pecol'), 2],
  ['Castelir → Moena', T('Castelir'), T('Moena'), 3], ['Obereggen → Predazzo gondola', T('Obereggen'), lift('Stalimen'), 3], ['San Martino → Cima Tognola', T('San Martino di Castrozza'), lift('Cima Tognola'), 2], ['Maranza → Valles', T('Maranza'), T('Valles'), 2],
];

/** Follows a drive and compares the step the app shows with the step the skier is really on. */
function follow(r, to, from, { seed, noise }) {
  const tr = new Tracker(r.steps, { from, to }), said = new Set(), spoken = []; let run = 0, worst = 0, lost = 0, v = null;
  for (const f of drive(real(r), { seed, noise, end: to })) {
    v = tr.update(f, f.time); const p = prompt(r.steps, v, said); if (p) spoken.push(p); if (v.lost) lost++;
    // Close to a change of steps either answer is right.
    if (v.step !== f.step && !(v.step > f.step && f.to < 60) && !(v.step < f.step && f.from < 40)) worst = Math.max(worst, ++run); else run = 0;
  }
  return { v, worst, lost, spoken };
}

test('the guide follows a skier through every area and speaks in the right order', () => {
  for (const [name, a, b, max] of WAYS) {
    const r = plan(a, b, max); assert.ok(r.ok, `${name}: ${r.reason}`);
    for (const [seed, noise] of [[1, 4], [2, 8]]) {
      const x = follow(r, b.p, a.p, { seed, noise });
      assert.equal(x.lost, 0, `${name}: called lost on the route (noise ${noise} m)`); assert.ok(x.v.arrived, `${name}: never arrived`); assert.ok(x.worst <= 20, `${name}: wrong step for ${x.worst} s`);
      const steps = x.spoken.filter((p) => p.kind !== 'arrived').map((p) => p.step); assert.deepEqual(steps, [...steps].sort((p, q) => p - q), `${name}: spoken out of order`);
      r.steps.forEach((s, i) => { if (i && s.k === 'lift') assert.ok(steps.includes(i), `${name}: lift ${s.name} never announced`); });
      assert.equal(x.spoken.at(-1).kind, 'arrived');
    }
  }
});

test('the guide follows both directions of the Sellaronda', () => {
  const start = T('Corvara');
  for (const dir of ['cw', 'ccw']) {
    const r = planSellaronda(net, adj, dir, start, start, { max: 2, date: DAY, min: 540 }); assert.ok(r.ok);
    const x = follow(r, start.p, start.p, { seed: 5, noise: 6 });
    assert.equal(x.lost, 0, dir); assert.ok(x.v.arrived, dir); assert.ok(x.worst <= 20, `${dir}: wrong step for ${x.worst} s`);
  }
});

test('a wrong turn is noticed within seconds and a new route is found from there', () => {
  let tried = 0;
  for (const [name, a, b, max] of WAYS) {
    const r = plan(a, b, max), legs = r.legs.filter((l) => l.k === 'piste'), used = new Set(legs.map((l) => l.e.id)), drawn = r.steps.filter((s) => s.line.length > 1).map((s) => s.line);
    for (let i = 0; i < legs.length; i += 3) {
      if (legs[i].u >= net.nodes.length) continue;
      // another piste that starts at the same place
      let x = adj[legs[i].u].find((y) => y.k === 'p' && !used.has(y.e.id) && !y.e.foot), node, len = 0; const line = [], seen = new Set();
      while (x && len < 1200 && !seen.has(x.e.id)) { seen.add(x.e.id); line.push(...(x.rev ? [...x.e.line].reverse() : x.e.line).slice(line.length ? 1 : 0)); len += x.e.len; node = x.to; x = adj[node].find((y) => y.k === 'p' && !used.has(y.e.id) && !y.e.foot && !seen.has(y.e.id)); }
      if (len < 300) continue;
      const before = []; for (const s of r.steps) { const k = s.legs.indexOf(legs[i]); if (k < 0) { before.push(s); continue; } const pre = s.legs.slice(0, k).flatMap((l) => l.line); if (pre.length > 1) before.push({ ...s, line: pre }); break; }
      const from = before.slice(-3), tr = new Tracker(r.steps, { from: a.p, to: b.p, at: Math.max(0, r.steps.indexOf(from[0])) }); let apart = null, lost = null;
      for (const f of drive([...from, { k: 'piste', line }], { seed: i + 1, noise: 6 })) {
        const d = Math.min(...drawn.map((l) => project(l, f.lon, f.lat).d)), v = tr.update(f, f.time);
        if (d < 70) apart = null; else if (d > 90 && f.step === from.length) apart ??= f.time;
        if (!v.lost) continue;
        lost = f.time; const again = planRoute(net, adj, { type: 'gps', p: [f.lon, f.lat] }, b, { max: 3, date: DAY, min: 560 });
        assert.ok(again.ok, `${name}: no new route after a wrong turn (${again.reason})`); break;
      }
      if (apart === null && lost === null) continue; // the other piste stays beside the route
      tried++; assert.ok(lost !== null, `${name}: wrong turn never noticed`); if (apart !== null) assert.ok(lost - apart <= 45000, `${name}: noticed after ${(lost - apart) / 1000} s`);
    }
  }
  assert.ok(tried >= 15, `only ${tried} wrong turns tried`);
});

test('sitting on the wrong lift is recognised, skiing below one is not', () => {
  let n = 0;
  for (const name of ['Dantercëpies I', 'Boè', 'Belvedere', 'Ciampinoi', 'Lagazuoi', 'Monte Agnello']) {
    const l = net.lifts[lift(name).id], end = net.nodes[l.b];
    const trail = []; let hit = null;
    for (const f of drive([{ k: 'lift', line: l.line, ride: l.min }], { seed: 3, noise: 4, loss: 0 })) { trail.push({ p: [f.lon, f.lat], time: f.time }); while (f.time - trail[0].time > 9000) trail.shift(); hit = ridingLift(net, trail); if (hit) break; }
    assert.ok(hit, `${name} not recognised`); assert.ok(metres(net.nodes[hit.node].lon, net.nodes[hit.node].lat, end.lon, end.lat) <= l.len); n++;
    if (l.two) continue;
    const down = []; let wrong = false;
    for (const f of drive([{ k: 'piste', line: [...l.line].reverse() }], { seed: 4, noise: 4, carve: 6 })) { down.push({ p: [f.lon, f.lat], time: f.time }); while (f.time - down[0].time > 9000) down.shift(); if (ridingLift(net, down)) wrong = true; }
    assert.ok(!wrong, `${name}: skiing down taken for a ride`);
  }
  assert.equal(n, 6);
});

test('bad GPS never moves the guide', () => {
  const r = plan(T('Selva'), T('Corvara'), 2), tr = new Tracker(r.steps, { from: T('Selva').p, to: T('Corvara').p }), at = tr.view.step;
  const v = tr.update({ lon: 12, lat: 46.6, accuracy: MAX_ACCURACY + 1 }, 1000); assert.equal(v.step, at); assert.ok(v.weak); assert.ok(!v.lost);
  assert.equal(prompt(r.steps, v, new Set()), null);
});

test('turns: left, right, straight on, and silence before a lift', () => {
  assert.equal(turnBetween(350, 20), 30); assert.equal(turnBetween(20, 350), -30);
  const step = (line, k = 'piste') => ({ k, line });
  const south = step([[11.8, 46.56], [11.8, 46.55]]);
  assert.equal(turnTo(south, step([[11.8, 46.55], [11.81, 46.55]])).side, 'left'); assert.equal(turnTo(south, step([[11.8, 46.55], [11.79, 46.55]])).side, 'right');
  assert.equal(turnTo(south, step([[11.8, 46.55], [11.8003, 46.54]])).side, 'straight'); assert.equal(turnTo(south, step([[11.8, 46.55], [11.8, 46.56]], 'lift')), null);
  assert.equal(Math.round(headingAt(south.line, [0, 1112], 0)), 180);
});

test('nobody who skis beside or under a cable is taken for a passenger of the lift', () => {
  let km = 0, wrong = 0;
  for (const p of net.pistes) {
    const left = new Set(p.edges.map((e) => (typeof e === 'object' ? e : net.edges[e])));
    while (left.size) { // the pieces of a piste one after the other
      let e = [...left].find((x) => ![...left].some((y) => y !== x && y.b === x.a)) || [...left][0]; const line = [];
      while (e) { left.delete(e); line.push(...e.line); const at = e.b; e = [...left].find((x) => x.a === at); }
      const cum = [0]; for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + metres(...line[i - 1], ...line[i]));
      const at = (m) => { let i = cum.findIndex((c) => c >= m); if (i < 1) i = 1; const f = (m - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return [0, 1].map((k) => line[i - 1][k] + (line[i][k] - line[i - 1][k]) * f); };
      for (let m = 80; m < cum.at(-1); m += 40) { // 8 m/s, looked at every five seconds
        const trail = Array.from({ length: Math.min(20, m / 8) + 1 }, (_, i, a) => ({ p: at(m - (Math.min(20, m / 8) - i) * 8), time: i * 1000, acc: 6 })), r = ridingLift(net, trail); km += 0.04;
        if (r && metres(...at(m), net.nodes[r.node].lon, net.nodes[r.node].lat) > 60) wrong += 0.04;
      }
    }
  }
  assert.ok(km > 900 && wrong / km < 0.002, `${wrong.toFixed(2)} of ${Math.round(km)} km`);
});

test('round the Sellaronda both ways: every ride is noticed, and hardly ever a wrong one in a queue or on a piste', () => {
  for (const dir of ['cw', 'ccw']) {
    const r = planSellaronda(net, adj, dir, T('Selva'), T('Selva'), { max: 2, date: DAY, min: 540 }); assert.ok(r.ok); let trail = [], ride = null, run = 0, longest = 0, wrong = 0, all = 0, rides = 0, seen = 0;
    for (const seed of [4, 5, 6]) { trail = []; ride = null; run = 0; for (const f of drive(r.steps, { seed, noise: 5 })) { // three rounds: one alone is a matter of luck
      const s = r.steps[f.step], sits = s.k === 'lift' && f.from > 0, p = [f.lon, f.lat]; trail = trail.filter((q) => f.time - q.time < 20000); trail.push({ p, time: f.time, acc: f.accuracy }); ride = seated(net, ride, trail); all++;
      if (!sits && ride) { wrong++; run++; longest = Math.max(longest, run); } else run = 0;
      if (sits && f.from > 120 && f.to > 100) { rides++; if (ride?.lift.id === s.lift) seen++; }
    } }
    assert.ok(wrong / all < 0.002 && longest < 15, `${dir}: ${wrong} of ${all} s wrong, longest ${longest} s`); assert.ok(seen / rides > 0.93, `${dir}: ${Math.round(seen / rides * 100)} % of the rides`);
  }
});

test('on a very short lift: "take it" at the bottom, "get off soon" on the way', () => {
  for (const len of [40, 90, 135, 200]) {
    const steps = [{ k: 'reach', len: 300 }, { k: 'lift', len }, { k: 'piste', len: 900 }], said = new Set(['go0']), at = (left) => prompt(steps, { step: 1, left, joined: true }, said)?.kind;
    assert.equal(at(len), 'go', `${len} m`); assert.equal(at(len * 0.95), undefined, `${len} m: nothing about getting off in the queue`); assert.equal(at(len * 0.4), 'near', `${len} m`);
  }
});

test('skiing back down along the lift just ridden is a wrong turn like any other', () => {
  const chain = (y, max = 2000) => { let line = [...(y.rev ? [...y.e.line].reverse() : y.e.line)], to = y.to, len = y.e.len; const seen = new Set([y.e.id]); while (len < max) { const z = adj[to].filter((w) => w.k === 'p' && !w.e.foot && !seen.has(w.e.id)).sort((a, b) => b.e.len - a.e.len)[0]; if (!z) break; seen.add(z.e.id); line.push(...(z.rev ? [...z.e.line].reverse() : z.e.line).slice(1)); to = z.to; len += z.e.len; } return { line, len }; };
  const at = (line, m) => { let s = 0; for (let i = 1; i < line.length; i++) { const d = metres(...line[i - 1], ...line[i]); if (s + d >= m) { const f = (m - s) / d; return [0, 1].map((k) => line[i - 1][k] + (line[i][k] - line[i - 1][k]) * f); } s += d; } return line.at(-1); };
  let n = 0, slow = [];
  for (const l of net.lifts) {
    if (l.len < 500) continue; const outs = adj[l.b].filter((y) => y.k === 'p' && !y.e.foot).map((y) => chain(y)).filter((c) => c.len > 500);
    for (const B of outs) for (const A of outs) {
      if (A === B) continue; let close = 0, away = null; for (let m = 50; m < Math.min(B.len, 1200); m += 25) { const p = at(B.line, m); if (project(A.line, ...p).d > 100) away ??= m; if (project(l.line, ...p).d < 70) close++; } if (away === null || away > 400 || close < 12) continue; // the run lies beside the cable for 300 m
      n++; const steps = [{ k: 'lift', line: l.line, len: l.len }, { k: 'piste', line: A.line, len: A.len }], tr = new Tracker(steps, { to: A.line.at(-1) }); let t0 = null, lost = null;
      for (const f of drive([{ k: 'lift', line: l.line, ride: l.min, len: l.len }, { k: 'piste', line: B.line, len: B.len }], { seed: 7, noise: 5, loss: 0 })) { const v = tr.update(f, f.time); if (f.step !== 1) continue; if (f.from >= away) t0 ??= f.time; if (v.lost) { lost = f.time; break; } if (f.from > 1500) break; }
      if (lost === null || (t0 && lost - t0 > 60000)) slow.push(`${l.name}: ${lost === null ? 'never' : Math.round((lost - t0) / 1000)}`);
    }
  }
  assert.ok(n > 40, String(n)); assert.ok(slow.length <= 1, slow.join('; '));
});

test('down a valley run and through the village to the gondola: led all the way, nobody is called lost on foot', () => {
  const run = net.pistes.find((p) => p.name === 'Canazei' && p.area === 'fassa'), e = net.edges[run.edges[0]], from = { type: 'gps', p: e.line[Math.floor(e.line.length / 2)] }, to = T('Arabba'), r = plan(from, to, 2); assert.ok(r.ok, r.reason);
  const i = r.steps.findIndex((s) => s.k === 'reach' && s.legs[0].mid); assert.ok(i > 0 && r.steps[i + 1].k === 'lift');
  for (const [seed, noise] of [[1, 4], [2, 12]]) { const x = follow(r, to.p, from.p, { seed, noise }); assert.equal(x.lost, 0); assert.ok(x.v.arrived); assert.ok(x.worst <= 25, `wrong step for ${x.worst} s`); assert.ok(x.spoken.some((p) => p.step === i), 'the walk is said'); }
});
