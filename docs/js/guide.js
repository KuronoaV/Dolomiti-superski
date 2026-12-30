// Live guidance along a route, like a car navigator: which step the skier is on, how far to the next one, off the route
// or not, and what to say. Pure functions and one small tracker; positions stay in memory and are never stored or sent.
import { metres } from './net.js';
import { project } from './router.js';

export const MAX_ACCURACY = 65; // metres: worse fixes say nothing about which piste one is on
const OFF = 70; // metres beside the drawn line; pistes are up to 60 m wide
const LOST_FIXES = 5, LOST_SECONDS = 8;
const KEEP = 14;

const bearing = (a, b) => { const k = Math.cos(a[1] * Math.PI / 180); return (Math.atan2((b[0] - a[0]) * k, b[1] - a[1]) * 180 / Math.PI + 360) % 360; };
export const turnBetween = (from, to) => ((to - from + 540) % 360) - 180;
const lengths = (line) => { const at = [0]; for (let i = 1; i < line.length; i++) at.push(at[i - 1] + metres(...line[i - 1], ...line[i])); return at; };
function pointAt(line, at, m) {
  if (line.length < 2) return line[0];
  let i = 1; while (i < line.length - 1 && at[i] < m) i++;
  const f = Math.max(0, Math.min(1, (m - at[i - 1]) / (at[i] - at[i - 1] || 1)));
  return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * f, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * f];
}
/** Direction of travel along a line at `m` metres, over the next `span` metres. */
export function headingAt(line, at, m, span = 40) {
  if (line.length < 2) return null;
  const total = at[at.length - 1], a = Math.max(0, Math.min(m, total - 1)), b = Math.min(total, a + span);
  return bearing(pointAt(line, at, b - a < 2 ? Math.max(0, b - span) : a), pointAt(line, at, b));
}

/** left, right or straight on from one step to the next; null when the map cannot tell. */
export function turnTo(a, b) {
  if (!a || !b || a.line.length < 2 || b.line.length < 2 || b.k === 'reach' || a.k === 'reach') return null;
  const A = lengths(a.line), B = lengths(b.line), enter = b.k === 'lift' ? 0 : Math.min(80, B[B.length - 1] * 0.6);
  if (b.k === 'lift') return null; // one queues at the station, a direction would only confuse
  const from = headingAt(a.line, A, Math.max(0, A[A.length - 1] - (a.k === 'lift' ? 200 : 45)), a.k === 'lift' ? 200 : 45);
  const to = headingAt(b.line, B, 0, Math.max(30, enter));
  if (from === null || to === null) return null;
  const d = turnBetween(from, to), s = d < 0 ? 'left' : 'right', x = Math.abs(d);
  return { side: x < 28 ? 'straight' : x > 150 ? 'back' : s, slight: x >= 28 && x < 60, deg: Math.round(d) };
}

/**
 * Follows positions along the steps of a route. Several possible places on the route are kept with a cost each
 * (distance from the line, distance skied since the last fix, direction of movement), so that a piste below a lift,
 * a route that crosses itself or a gap in reception does not confuse it.
 */
export class Tracker {
  /** from: the position the route was planned from; to: [lon, lat] of the destination */
  constructor(steps, { from = null, to = null, at = 0 } = {}) {
    let sum = 0;
    this.track = steps.map((s, i) => {
      let line = s.line && s.line.length > 1 ? s.line : null;
      if (!line) { // a walk without a drawn way: straight to the next known point
        const prev = i ? steps[i - 1].line : null, next = steps[i + 1]?.line;
        const a = prev && prev.length ? prev[prev.length - 1] : from, b = next && next.length ? next[0] : to;
        line = a && b ? [a, b] : null;
      }
      const cum = line ? lengths(line) : [0], len = cum[cum.length - 1], t = { i, k: s.k, line, cum, len, start: sum, sigma: s.k === 'lift' ? 9 : s.k === 'reach' ? 45 : 18 };
      sum += len; return t;
    });
    this.total = sum; this.steps = steps; this.to = to; this.jump(at);
  }

  /** Start again at a step, by hand or after a new route. */
  jump(i) {
    const t = this.track[Math.max(0, Math.min(this.track.length - 1, i))];
    this.hyp = [{ i: t.i, m: 0, cost: 0 }]; this.view = { step: t.i, m: 0, left: t.len, off: 0, lost: false, joined: !!this.view?.joined && i > 0, arrived: false, away: null, riding: false };
    this.last = null; this.trail = []; this.offSince = null; this.behind = 0; this.moved = 0;
    return this.view;
  }

  #candidates(p, lo, hi) {
    const out = [], kx = 111320 * Math.cos(p[1] * Math.PI / 180), ky = 111195;
    for (let i = Math.max(0, lo); i <= Math.min(this.track.length - 1, hi); i++) {
      const t = this.track[i]; if (!t.line) continue;
      let run = null;
      for (let j = 1; j < t.line.length; j++) {
        const [ax, ay] = t.line[j - 1], [bx, by] = t.line[j], dx = (bx - ax) * kx, dy = (by - ay) * ky, px = (p[0] - ax) * kx, py = (p[1] - ay) * ky;
        const L2 = dx * dx + dy * dy, f = L2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / L2)) : 0, d = Math.hypot(px - f * dx, py - f * dy);
        const c = { i, m: t.cum[j - 1] + f * Math.sqrt(L2), d, h: L2 ? Math.atan2(dx, dy) : 0 };
        // one candidate per approach of the line to the position
        if (run && c.m - run.last > 120) { out.push(run.best); run = null; }
        if (d < OFF * 2.2 + 30) { if (!run) run = { best: c, last: c.m }; else { if (d < run.best.d) run.best = c; run.last = c.m; } } else if (run) { out.push(run.best); run = null; }
      }
      if (run) out.push(run.best);
    }
    return out;
  }

  /** pos: { lon, lat, accuracy }, time in ms. Returns the view: { step, m, left, lost, weak, joined, arrived, away, riding, toNext } */
  update(pos, time = Date.now()) {
    const v = this.view;
    if (!(pos.accuracy <= MAX_ACCURACY)) return (this.view = { ...v, weak: true });
    const p = [pos.lon, pos.lat], dt = this.last ? Math.max(0.2, (time - this.last.time) / 1000) : 1, moved = this.last ? metres(...this.last.p, ...p) : 0;
    this.trail.push({ p, time, acc: pos.accuracy }); while (this.trail.length > 1 && time - this.trail[0].time > 20000) this.trail.shift();
    const back = (this.trail.find((q) => time - q.time <= 9000) || this.trail[0]).p, run = metres(...back, ...p), dir = run > 14 ? bearing(back, p) * Math.PI / 180 : null;
    const noise = Math.min(40, pos.accuracy), settled = v.joined || metres(...p, ...(this.track[v.step].line?.[0] ?? p)) < 80;
    const best = Math.min(...this.hyp.map((h) => h.i ?? Infinity)), far = Math.max(...this.hyp.map((h) => h.i ?? -1));
    const reach = Math.max(6, Math.ceil(dt / 40)); // after a long gap look further ahead
    const cand = this.#candidates(p, Math.min(best, v.step) - 1, Math.max(far, v.step) + reach);
    const next = [];
    for (const c of cand) {
      const t = this.track[c.i], s = Math.hypot(t.k === 'lift' && c.m < 45 ? 30 : t.sigma, noise), emit = Math.min((c.d / s) ** 2 / 2, 14);
      let way = 0;
      // Nobody rides a lift backwards: whoever moves down along the cable has taken the wrong run, right beside it.
      if (dir !== null && t.k !== 'reach') { const cos = Math.cos(dir - c.h); c.back = t.k === 'lift' && cos < -0.5 && run > Math.max(30, pos.accuracy * 3); way = c.back ? 6 : t.k === 'lift' ? (cos < 0.2 ? 1.6 : 0) : cos < -0.4 ? 0.8 : 0; }
      let from = Infinity;
      for (const h of this.hyp) {
        const along = t.start + c.m - (this.track[h.i].start + h.m);
        let k = h.cost;
        // Nobody can be further along the route than he could have travelled since.
        if (settled && along > 60 + (h.off ? (time - h.since) / 1000 : dt) * 28) k += 40;
        if (h.off || !v.joined) k += (h.off ? 1.2 : 0) + Math.max(0, along) / 4000 + Math.max(0, -along) / 500;
        else {
          k += Math.min(9, Math.abs(along - moved) / (14 + moved * 0.5 + noise));
          if (along < -25) k += 1.2;
        }
        if (k < from) from = k;
      }
      next.push({ i: c.i, m: c.m, d: c.d, cost: from + emit + way });
    }
    // Leaving the route is always possible; it wins only when every place on the route keeps getting less likely.
    const here = Math.min(...this.hyp.map((h) => h.cost)), low = this.hyp.find((h) => h.cost === here);
    // A walk has no drawn way, and nobody leaves a lift halfway: be patient there.
    const on = this.track[low.i], wide = on.k === 'reach' ? 3 : on.k === 'lift' && low.m > 45 && low.m < on.len - 45 && !cand.some((c) => c.back && c.i === low.i) ? 2.4 : 1;
    const gone = this.hyp.find((h) => h.off && h.cost <= here + 2.5);
    next.push({ i: low.i, m: low.m, off: true, since: gone ? gone.since : this.last ? this.last.time : time, cost: Math.min(...this.hyp.map((h) => h.cost + (h.off ? 0 : 2.5))) + ((OFF * wide) / Math.hypot(18 * wide, noise)) ** 2 / 2 * 0.62 });
    next.sort((a, b) => a.cost - b.cost);
    const min = next[0].cost;
    this.hyp = next.slice(0, KEEP).map((h) => ({ ...h, cost: h.cost - min }));
    this.last = { p, time };
    const top = this.hyp[0], real = cand.filter((c) => !c.back), nearest = real.length ? Math.min(...real.map((c) => c.d)) : null;
    if (top.off) {
      this.offSince ??= time;
      const off = v.off + 1, far = nearest === null || nearest > (wide > 1 ? 150 : 45 + pos.accuracy);
      const lost = far && off >= LOST_FIXES && time - this.offSince >= LOST_SECONDS * 1000;
      return (this.view = { ...v, off, lost: v.lost || lost, weak: false, away: nearest, riding: false });
    }
    this.offSince = null;
    // Never step back for a moment's doubt.
    let { i, m } = top;
    if (i < v.step) { this.behind++; if (this.behind < 5) { i = v.step; m = v.m; } } else this.behind = 0;
    if (i !== v.step) this.behind = 0;
    // At the end of a step the next one is what matters, above all while queuing for a lift.
    for (let t = this.track[i], n = this.track[i + 1]; n && t.len - m < (n.k === 'lift' ? Math.min(45, t.len / 2) : 8); t = n, n = this.track[i + 1]) { i++; m = 0; }
    const t = this.track[i], left = Math.max(0, t.len - m), end = this.track[this.track.length - 1];
    return (this.view = {
      step: i, m, left, off: 0, lost: false, weak: false, joined: true, away: top.d,
      riding: t.k === 'lift' && m > 45 && (dir === null ? v.riding && i === v.step : run > 14),
      arrived: i === end.i && (left < 35 + pos.accuracy / 3 || (end.k === 'reach' && left < 60) || (!!this.to && metres(...p, ...this.to) < 45)),
    });
  }

  /** Metres still to go along the whole route. */
  get remaining() { const v = this.view, t = this.track[v.step]; return this.total - t.start - v.m; }
  /** The point on the route and the direction of travel there, for the camera. */
  get ahead() {
    const v = this.view, t = this.track[v.step]; if (!t.line) return null;
    return { p: pointAt(t.line, t.cum, v.m), bearing: headingAt(t.line, t.cum, v.m, 70) };
  }
}

/** Is the person sitting on a lift that is not on the route? trail: [{ p, time }], oldest first. Gives { lift, node, left: minutes } to plan on from. */
export function ridingLift(net, trail) {
  if (trail.length < 2) return null;
  const a = trail[0], b = trail[trail.length - 1], near = Math.max(22, (b.acc || 0) * 1.5), secs = (b.time - a.time) / 1000, m = metres(...a.p, ...b.p);
  if (secs < 5 || m < 18 || m / secs < 1.2 || m / secs > 12.5) return null;
  let best = null;
  for (const l of net.lifts) {
    const n = net.nodes[l.a]; if (metres(n.lon, n.lat, ...b.p) > l.len + 300) continue;
    const x = project(l.line, ...a.p), y = project(l.line, ...b.p), len = l.len || 1;
    if (x.d > near || y.d > near) continue;
    const up = (y.t - x.t) * len;
    if (Math.abs(up) < m * 0.8 || (up < 0 && !l.two)) continue; // straight along the cable, not across it
    if (up < 0 && !l.across) continue; // going down below a cable is skiing, not riding; only the nearly flat lifts carry people both ways
    if (!best || x.d + y.d < best.d) {
      const stops = [...l.mid, l.b], at = (k) => project(l.line, net.nodes[k].lon, net.nodes[k].lat).t;
      const node = up < 0 ? l.a : stops.find((k) => at(k) > y.t + 0.01) ?? l.b;
      best = { d: x.d + y.d, lift: l, node, left: Math.abs(at(node) - y.t) * l.min };
    }
  }
  return best && { lift: best.lift, node: best.node, left: best.left };
}

/** Down in a cabin, which ridingLift() leaves out because pistes lie below cables too: for 15 seconds straight along the cable, close to it. Only for the figures of the day. */
export function cabinDown(net, trail) {
  const a = trail[0], b = trail[trail.length - 1], secs = b ? (b.time - a.time) / 1000 : 0, m = b ? metres(...a.p, ...b.p) : 0;
  if (secs < 15 || m / secs < 2.5 || m / secs > 12.5) return null;
  return net.lifts.find((l) => {
    if (!/gondola|cable_car|funicular/.test(l.type) || metres(...l.line[0], ...b.p) > l.len + 300) return false;
    const on = trail.map((q) => project(l.line, ...q.p)); if (on.some((x, i) => x.d > Math.max(12, trail[i].acc))) return false;
    return (on[0].t - on[on.length - 1].t) * l.len > m * 0.97 && on.every((x, i) => !i || x.t <= on[i - 1].t + 5 / l.len);
  }) || null;
}

/**
 * With every new position: the lift somebody sits on, or null. ride: what this said the last time.
 * Pistes and queues lie beside cables too: a ride has to move, begins only 60 m after the station, and outlasts a stop only when it was seen for 20 seconds, or for 5 far from every station.
 */
export function seated(net, ride, trail) {
  const b = trail[trail.length - 1]; if (!b) return null;
  const far = (x) => { const q = net.nodes[x.node]; return metres(q.lon, q.lat, ...b.p) > 60; }, r = ridingLift(net, trail), held = ride ? ride.seen - ride.since : 0;
  const long = held >= 20000 || (held >= 5000 && [ride.lift.a, ...ride.lift.mid, ride.lift.b].every((k) => metres(net.nodes[k].lon, net.nodes[k].lat, ...ride.p) > 200)); // the queues are near the stations
  if (r && far(r)) {
    const t = project(r.lift.line, ...b.p).t, gone = (r.node === r.lift.a ? 1 - t : t) * r.lift.len, a = trail.filter((q) => b.time - q.time >= 4000).pop(), same = ride?.lift === r.lift;
    if (gone > 60 && ((same && long) || (a && metres(...a.p, ...b.p) / (b.time - a.time) * 1000 > 1))) return { ...r, p: b.p, since: same ? ride.since : b.time, seen: b.time };
  }
  return long && far(ride) && metres(...b.p, ...ride.p) <= Math.max(40, (b.acc || 0) * 2) ? ride : null;
}

/**
 * What to say now. said: a Set the caller keeps for one route. Returns null or { kind, step }:
 * go = a step begins, soon = the next step comes up in `m` metres, near = it is right ahead, arrived, lost.
 */
export function prompt(steps, view, said) {
  const once = (k, x) => (said.has(k) ? null : (said.add(k), x));
  if (view.lost) return null;
  if (view.arrived) return once('arrived', { kind: 'arrived' });
  if (!view.joined || view.weak) return null;
  const i = view.step, s = steps[i], len = s.len, n = i + 1;
  const go = !said.has(`go${i}`) && !said.has(`go${n}`);
  if (go) {
    said.add(`go${i}`);
    // "In 80 metres, take the gondola" was enough: not the same again at its door.
    if (s.k === 'lift' && said.has(`near${i}`)) return null;
    // Joined close to the end of a step: the next one matters more.
    if (view.left > (s.k === 'lift' ? Math.min(60, len / 2) : 45) || n >= steps.length) return { kind: 'go', step: i };
  }
  if (n >= steps.length) return null;
  const lift = s.k === 'lift', near = lift ? Math.min(130, len / 2) : 90, far = 320; // on a very short lift "get off soon" comes half way, not in the queue
  if (view.left <= near && (!said.has(`go${n}`) || (len > near * 1.4 && view.left > 60))) { said.add(`soon${n}`); return once(`near${n}`, { kind: 'near', step: n, m: view.left }); }
  if (!lift && len > 700 && view.left <= far && view.left > near + 60) return once(`soon${n}`, { kind: 'soon', step: n, m: view.left });
  return null;
}
