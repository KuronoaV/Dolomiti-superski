// Route search on the ski network. Pure functions: no DOM, no network, usable in tests.
// Pistes are used downhill only, lifts only in their allowed direction, gaps only as explicit links.
import { metres } from './net.js';
import { fold } from './search.js';

export const PACE = {
  // Deliberately slow averages in m/s (12, 14 and 10 km/h). They give longer times than the official
  // Sellaronda figures (2 h lifts + 1.5 h skiing), which is the safe side for the 15:30 warning.
  piste: { 1: 3.33, 2: 3.9, 3: 2.8 }, flat: 2.2, climb: 0.7, walk: 0.7,
  wait: { default: 5, gondola: 5, cable_car: 10, funicular: 8, magic_carpet: 1, platter: 3 }, // minutes per boarding
};
// Boarding must be possible this long before the published closing time. Lifts without published hours are only
// used in the core of the day.
export const BOARD_MARGIN = 5, UNKNOWN_HOURS = [9 * 60, 16 * 60];
export const LINK_SILENT = 25; // metres: shorter mapping gaps are not worth a separate instruction
/** Metres on foot through a village, from the end of a valley run to a lift: only on the way out of there, never between two lifts. */
export const VALLEY = 1000;
const START_SEARCH = 250, LIFT_REACH = 1500;
export const usable = (e) => !e.freeride && !e.unsure;
/** A few level metres beside a lift are nothing one has to be able to ski, whatever the colour of their run: they count as blue. */
export const level = (e) => e.len < 80 && e.up < 5 && e.down < Math.max(2, e.len * 0.04);
export const limitOf = (e) => (level(e) ? 1 : e.limit);
const walk = (d) => (d > 12 ? d / PACE.walk / 60 : 0); // minutes on foot
/** Longest gap per kind of link; anything longer is a data error. */
const GAP = { walk: 110, 'slope area': 260, other: 80 };

class Heap {
  constructor() { this.a = []; }
  push(k, v) {
    const a = this.a; let i = a.length; a.push([k, v]);
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      for (let i = 0; ;) {
        let c = 2 * i + 1;
        if (c >= a.length) break;
        if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++;
        if (a[i][0] <= a[c][0]) break;
        [a[i], a[c]] = [a[c], a[i]]; i = c;
      }
    }
    return top;
  }
  get size() { return this.a.length; }
}

export function pisteMinutes(e, len = e.len, reverse = false) {
  const f = len / e.len, up = (reverse ? e.down : e.up) * f, down = (reverse ? e.up : e.down) * f;
  const grade = down / Math.max(len, 1);
  if (e.foot) return (len / PACE.walk + up / 0.2) / 60;
  const v = grade < 0.04 ? PACE.flat : PACE.piste[e.limit];
  return (len / v + up / PACE.climb * 2) / 60;
}

export const waitMinutes = (lift) => PACE.wait[lift.type] ?? PACE.wait.default;

/** When a lift can be boarded if one is ready at minute t; null = not any more that day. */
export function boardTime(lift, date, t) {
  const w = liftWindow(lift, date);
  if (w.known && !w.open) return null;
  const span = (w.known ? w.spans.map(([a, b]) => [a, b - BOARD_MARGIN]) : [UNKNOWN_HOURS]).sort((a, b) => a[0] - b[0]).find(([, to]) => t <= to);
  return span ? Math.max(t, span[0]) : null;
}

/** People come to ski: a lift that takes them down counts as this many extra minutes, so that every way down on skis is preferred. */
const RIDE_DOWN = 600, SKI_DROP = 40, OLD_CLOSURE = 15;
const drop = (net, u, v) => net.nodes[u].ele - net.nodes[v].ele;
/** A leg on a lift that takes people down a slope, not across a valley. */
export const ridesDown = (net, leg) => leg.k === 'lift' && !leg.l.across && drop(net, leg.u, leg.v) > SKI_DROP;

/** Opening window of a lift on a date ('YYYY-MM-DD'), in minutes after midnight. */
export function liftWindow(lift, date) {
  if (!lift.hours.length) return { known: false };
  const h = lift.hours.filter(([a, b]) => a <= date && date <= b);
  if (!h.length) return { known: true, open: false };
  const mm = (s) => +s.slice(0, 2) * 60 + +s.slice(3);
  return { known: true, open: true, from: Math.min(...h.map((x) => mm(x[2]))), to: Math.max(...h.map((x) => mm(x[3]))), spans: h.map((x) => [mm(x[2]), mm(x[3])]) };
}

export function buildAdjacency(net) {
  const adj = net.nodes.map(() => []);
  for (const e of net.edges) {
    if (!usable(e)) continue;
    adj[e.a].push({ k: 'p', to: e.b, e });
    if (e.both) adj[e.b].push({ k: 'p', to: e.a, e, rev: true });
  }
  for (const l of net.lifts) {
    const st = [l.a, ...l.mid, l.b], z = (n) => net.nodes[n];
    const at = [0];
    for (let i = 1; i < st.length; i++) at.push(at[i - 1] + metres(z(st[i - 1]).lon, z(st[i - 1]).lat, z(st[i]).lon, z(st[i]).lat));
    const tot = at[at.length - 1] || 1;
    for (let i = 0; i < st.length; i++) for (let j = i + 1; j < st.length; j++) {
      const ride = Math.max(l.min * (at[j] - at[i]) / tot, 0.5);
      adj[st[i]].push({ k: 'l', to: st[j], l, ride });
      if (l.two) adj[st[j]].push({ k: 'l', to: st[i], l, ride, rev: true });
    }
  }
  for (const w of net.links) adj[w.a].push({ k: 'w', to: w.b, w });
  return adj;
}

/** Closest point on a line: { d metres, t 0..1 along the length, p [lon,lat], i segment }. */
export function project(line, lon, lat) {
  const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 111195;
  let best = { d: Infinity, t: 0, p: line[0], i: 0 }, acc = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i];
    const dx = (bx - ax) * kx, dy = (by - ay) * ky, px = (lon - ax) * kx, py = (lat - ay) * ky;
    const L2 = dx * dx + dy * dy, s = L2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / L2)) : 0, L = Math.sqrt(L2);
    const d = Math.hypot(px - s * dx, py - s * dy);
    if (d < best.d) best = { d, t: acc + s * L, p: [ax + (bx - ax) * s, ay + (by - ay) * s], i };
    acc += L;
  }
  best.t = acc ? best.t / acc : 0;
  return best;
}

/** Where a person at a position can enter the network. */
export function locate(net, lon, lat, { reach = START_SEARCH, liftReach = LIFT_REACH } = {}) {
  const on = [], dy = reach / 111000, dx = dy / Math.cos(lat * Math.PI / 180);
  for (const e of net.edges) {
    if (!usable(e)) continue;
    const b = e.box; // of the whole line: some pistes are 7 km without a junction
    if (lon < b[0] - dx || lon > b[2] + dx || lat < b[1] - dy || lat > b[3] + dy) continue;
    const p = project(e.line, lon, lat);
    if (p.d <= reach) on.push({ kind: 'edge', e, t: p.t, d: p.d, p: p.p });
  }
  on.sort((x, y) => x.d - y.d);
  const st = [];
  for (const l of net.lifts) for (const n of [l.a, ...l.mid, l.b]) {
    if (n === l.b && !l.two) { if (metres(lon, lat, net.nodes[n].lon, net.nodes[n].lat) > 80) continue; }
    const d = metres(lon, lat, net.nodes[n].lon, net.nodes[n].lat);
    if (d <= liftReach) st.push({ kind: 'node', n, d, l, p: [net.nodes[n].lon, net.nodes[n].lat] });
  }
  st.sort((x, y) => x.d - y.d);
  return { edges: on, stations: st };
}

/**
 * Entry points for a position: the piste one stands on, the lift station next to one, or a walk to a nearby base station.
 * wide: also offer base stations further away; used for towns and as a second attempt when the first finds no route.
 * around: every piste within reach, not only the closest; for places beside a slope that leads nowhere.
 */
export function startsFrom(net, lon, lat, { wide = false, around = false } = {}) {
  const { edges, stations } = locate(net, lon, lat);
  const out = [];
  const close = edges.length ? edges[0].d : Infinity, near = stations.length ? stations[0].d : Infinity;
  // Standing on or beside a piste: only pistes about as close as the closest one, never one across a gully.
  for (const x of edges) if (around || (x.d <= Math.max(30, close + 15) && x.d <= 120)) out.push(x);
  for (const x of stations) if (x.d <= (wide ? LIFT_REACH : 90)) out.push(x);
  if (!out.length && close <= START_SEARCH && close < near) { // on the terrace of a hut: the run beside it, or a lift at the same height, not one down below
    const x = edges[0], a = net.nodes[x.e.a].ele, z = a + (net.nodes[x.e.b].ele - a) * x.t;
    out.push(...edges.filter((y) => y.d <= close + 15), ...stations.filter((y) => y.d <= Math.min(near * 1.6 + 100, LIFT_REACH) && Math.abs(net.nodes[y.n].ele - z) < 60));
  }
  if (!out.length) for (const x of stations) if (x.d <= Math.min(near * 1.6 + 100, LIFT_REACH)) out.push(x);
  if (!out.length && close <= START_SEARCH) out.push(edges[0]);
  return { starts: out, distance: Math.min(close, near) };
}

/**
 * Fastest allowed route.
 * starts/ends: [{kind:'node', n, d?} | {kind:'edge', e, t, d?}]  (d = metres from the real place)
 * opts: max (1 blue, 2 red, 3 black), depart (minutes after midnight), date, useHours, closed (Set of lift ids),
 *       pass (Set of lift ids the ski pass is valid on, null = all), prefer (Set of edge ids),
 *       openPistes (Set of piste ids reported open: runs that are often shut are used only with such a report),
 *       doubt (Set of lift ids that may be closed: only where they save a quarter of an hour),
 *       doubtPistes (Set of piste ids with an old report "closed": only where they save a quarter of an hour),
 *       starts with `here` are a position on the snow, not a place that was chosen; kind 'run': the run under the feet, harder than the limit: down it to where an easier way goes off
 *       kind 'exit' { from, n, d }: where a run ends in the valley, the walk through the village to a lift
 *       everywhere (true: no destination, the answer holds the time of arrival at every junction)
 *       down (true: riding a lift down is as good as skiing; otherwise only where nothing leads down on skis)
 */
export function findRoute(net, adj, starts, ends, opts = {}) {
  const { max = 3, depart = 9 * 60, date = null, useHours = false, closed = null, closedPistes = null, openPistes = null, pass = null, prefer = null, preferLifts = null, avoidLifts = null, doubt = null, doubtPistes = null, down = false, everywhere = false } = opts;
  const N = net.nodes.length, S = N, T = N + 1;
  const extra = new Map(), add = (from, x) => { if (!extra.has(from)) extra.set(from, []); extra.get(from).push(x); };
  const on = new Set(starts.filter((s) => s.here && s.kind === 'edge' && s.d <= 30 && s.t * s.e.len > 100).map((s) => s.e.piste)); // whoever is already on a run that is often shut skis on, with or without a report
  const allowed = (e) => limitOf(e) <= max && !(closedPistes && closedPistes.has(e.piste)) && (!net.pistes[e.piste].onlyOpen || on.has(e.piste) || !!(openPistes && openPistes.has(e.piste)));
  for (const s of starts) {
    if (s.kind === 'node') add(S, { k: 's', to: s.n, d: s.d || 0 });
    else if (s.kind === 'exit') { if (s.n !== s.from) add(s.from, { k: 's', to: s.n, d: s.d, mid: true }); }
    else if (s.kind === 'run') { if (!(closedPistes && closedPistes.has(s.e.piste))) for (const x of onward(net, s, ends, T)) add(S, { ...x, max }); }
    else if (allowed(s.e)) {
      add(S, { k: 'p', to: s.e.b, e: s.e, from: s.t, till: 1, before: s.d || 0 });
      if (s.e.both) add(S, { k: 'p', to: s.e.a, e: s.e, rev: true, from: 1 - s.t, till: 1, before: s.d || 0 });
    }
  }
  for (const g of ends) {
    if (g.kind === 'node') add(g.n, { k: 's', to: T, d: g.d || 0 });
    else if (allowed(g.e)) {
      add(g.e.a, { k: 'p', to: T, e: g.e, from: 0, till: g.t, after: g.d || 0 });
      if (g.e.both) add(g.e.b, { k: 'p', to: T, e: g.e, rev: true, from: 0, till: 1 - g.t, after: g.d || 0 });
      for (const s of starts) if (s.kind === 'edge' && s.e === g.e) {
        if (g.t >= s.t) add(S, { k: 'p', to: T, e: g.e, from: s.t, till: g.t, before: s.d || 0, after: g.d || 0 });
        else if (g.e.both) add(S, { k: 'p', to: T, e: g.e, rev: true, from: 1 - s.t, till: 1 - g.t, before: s.d || 0, after: g.d || 0 });
      }
    }
  }
  const cost = new Float64Array(N + 2).fill(Infinity), time = new Float64Array(N + 2).fill(Infinity), prev = new Array(N + 2).fill(null), done = new Uint8Array(N + 2);
  cost[S] = 0; time[S] = depart;
  const q = new Heap(); q.push(0, S);
  const blocked = new Set();
  const skied = (v) => { for (; v !== S; v = prev[v].u) if (prev[v].x.k !== 'p' && !(prev[v].x.k === 'w' && prev[v].x.w.len <= LINK_SILENT)) return false; return true; }; // straight down from the start, no lift and no walk before
  while (q.size) {
    const [c, u] = q.pop();
    if (done[u]) continue;
    done[u] = 1;
    if (u === T) break;
    const list = u < N ? (extra.has(u) ? adj[u].concat(extra.get(u)) : adj[u]) : extra.get(u) || [];
    for (const x of list) {
      if (x.to < N && done[x.to]) continue;
      if (x.mid && !skied(u)) continue;
      let dt, pen = 0;
      if (x.k === 'r') { // above the limit: as little of it as possible, also where a lift down then follows
        dt = walk(x.after || 0); let m = 0; for (const p of x.parts) { dt += pisteMinutes(p.e, p.e.len * (p.till - p.from)); m += p.e.len * (p.till - p.from); } pen = m * 2;
      } else if (x.k === 'p') {
        if (!allowed(x.e)) continue;
        const f = x.from === undefined ? 1 : x.till - x.from;
        dt = pisteMinutes(x.e, x.e.len * f, x.rev) + walk(x.before || 0) + walk(x.after || 0);
        if (prefer && !prefer.has(x.e.id)) pen = dt * 2.5 + 0.4;
        if (x.e.unknown && !x.e.connection) pen += 0.5;
        if (net.pistes[x.e.piste].uncontrolled) pen += 4 * f;
        if (doubtPistes && doubtPistes.has(x.e.piste)) pen += OLD_CLOSURE * x.e.len * f / Math.max(net.pistes[x.e.piste].len, 1);
      } else if (x.k === 'l') {
        const l = x.l;
        if ((closed && closed.has(l.id)) || (pass && !pass.has(l.id)) || (avoidLifts && avoidLifts.has(l.id))) { blocked.add(l.id); continue; }
        let t = time[u] + waitMinutes(l);
        if (useHours && date) {
          t = boardTime(l, date, t);
          if (t === null) { blocked.add(l.id); continue; }
        }
        dt = t - time[u] + x.ride;
        pen = 2 + (l.across || drop(net, u, x.to) <= SKI_DROP ? 0 : down ? 12 : RIDE_DOWN);
        if (preferLifts && !preferLifts.has(l.id)) pen += 15;
        if (doubt && doubt.has(l.id)) pen += 15;
      } else if (x.k === 'w') {
        if (x.w.limit > max) continue;
        const slope = x.w.why === 'slope area'; // skied, but without a drawn piste
        dt = slope ? x.w.len / PACE.flat / 60 : walk(x.w.len) + 0.1;
        pen = x.w.len / (slope ? 60 : 25);
      } else dt = walk(x.d), pen = x.d / 60 + Math.max(0, x.d - 500) / 30;
      const nc = c + dt + pen;
      if (nc < cost[x.to] - 1e-9) {
        cost[x.to] = nc; time[x.to] = time[u] + dt; prev[x.to] = { u, x };
        q.push(nc, x.to);
      }
    }
  }
  if (everywhere) return { ok: true, time };
  if (cost[T] === Infinity) return { ok: false, blocked: [...blocked] };
  const path = [];
  for (let v = T; v !== S;) { const { u, x } = prev[v]; path.push({ x, t0: time[u], t1: time[v], u, v }); v = u; }
  path.reverse();
  return { ok: true, cost: cost[T], depart, arrive: time[T], legs: path.flatMap((p) => legsOf(net, p)).filter((l) => l.k !== 'piste' || l.len >= 1) }; // no "piste" of nothing where the start is the very place to walk off
}

/** Down the run on which somebody stands: a way to each of its junctions below, and to a destination beside it. Only its unbroken rest, so that a harder run is never begun anew later on. */
function onward(net, s, ends, T) {
  const run = net.pistes[s.e.piste].edges.map((i) => net.edges[i]).filter(usable), out = [], ways = new Map([[s.e.b, [{ e: s.e, from: s.t, till: 1 }]]]), todo = [s.e.b], length = (l) => l.reduce((m, p) => m + p.e.len * (p.till - p.from), 0);
  while (todo.length) {
    const n = todo.shift(), way = ways.get(n);
    for (const e of run) if (e.a === n) { const next = [...way, { e, from: 0, till: 1 }], old = ways.get(e.b); if (!old || length(next) < length(old)) { ways.set(e.b, next); if (!todo.includes(e.b)) todo.push(e.b); } }
    if (ways.size > 80) break;
  }
  for (const [n, parts] of ways) out.push({ k: 'r', to: n, parts });
  for (const g of ends) if (g.kind === 'edge' && g.e.piste === s.e.piste) { if (g.e === s.e) { if (g.t >= s.t) out.push({ k: 'r', to: T, parts: [{ e: g.e, from: s.t, till: g.t }], after: g.d || 0 }); } else if (ways.has(g.e.a)) out.push({ k: 'r', to: T, parts: [...ways.get(g.e.a), { e: g.e, from: 0, till: g.t }], after: g.d || 0 }); }
  return out;
}

function slice(line, from, till) {
  if (from <= 0 && till >= 1) return line;
  const L = [0];
  for (let i = 1; i < line.length; i++) L.push(L[i - 1] + metres(line[i - 1][0], line[i - 1][1], line[i][0], line[i][1]));
  const tot = L[L.length - 1], a = from * tot, b = till * tot, out = [];
  const at = (s) => { let i = 1; while (i < L.length - 1 && L[i] < s) i++; const f = L[i] === L[i - 1] ? 0 : (s - L[i - 1]) / (L[i] - L[i - 1]); return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * f, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * f]; };
  out.push(at(a));
  for (let i = 0; i < line.length; i++) if (L[i] > a && L[i] < b) out.push(line[i]);
  out.push(at(b));
  return out;
}

/** The walk to the first piste and from the last one are legs of their own: nobody should be left standing 600 m from the door. */
function legsOf(net, p) {
  if (p.x.k === 'r') { // every piece of the run is a leg like any other
    let t = p.t0; const legs = p.x.parts.map((q, i, all) => { const dt = pisteMinutes(q.e, q.e.len * (q.till - q.from)), leg = legOf(net, { x: { k: 'p', ...q }, t0: t, t1: t + dt, u: i ? q.e.a : p.u, v: i < all.length - 1 || p.v < net.nodes.length ? q.e.b : p.v }); t += dt; return { ...leg, onward: true, over: limitOf(q.e) > p.x.max }; });
    if (p.x.after > LINK_SILENT) legs.push({ k: 'reach', len: p.x.after, line: null, t0: t, t1: p.t1, u: p.v, v: p.v, start: false }); return legs;
  }
  const { x, u, v } = p, a = x.k === 'p' ? x.before || 0 : 0, b = x.k === 'p' ? x.after || 0 : 0;
  const t0 = p.t0 + walk(a), t1 = p.t1 - walk(b), leg = legOf(net, { x, t0, t1, u, v });
  return [
    a > LINK_SILENT && { k: 'reach', len: a, line: null, t0: p.t0, t1: t0, u, v: u, start: true }, leg,
    b > LINK_SILENT && { k: 'reach', len: b, line: null, t0: t1, t1: p.t1, u: v, v, start: false },
  ].filter(Boolean);
}
function legOf(net, { x, t0, t1, u, v }) {
  const P = (n) => [net.nodes[n].lon, net.nodes[n].lat];
  if (x.k === 'p') {
    const from = x.from ?? 0, till = x.till ?? 1, f = till - from;
    const line = slice(x.rev ? [...x.e.line].reverse() : x.e.line, from, till);
    return { k: 'piste', e: x.e, piste: x.e.piste, rev: !!x.rev, len: x.e.len * f, up: (x.rev ? x.e.down : x.e.up) * f, down: (x.rev ? x.e.up : x.e.down) * f, line, t0, t1, u, v };
  }
  if (x.k === 'l') {
    let line = x.l.line;
    if (x.l.mid.length) {
      const all = x.l.line, a = project(all, ...P(u)).t, b = project(all, ...P(v)).t;
      line = slice(all, Math.min(a, b), Math.max(a, b));
    }
    if (x.rev) line = [...line].reverse();
    return { k: 'lift', l: x.l, rev: !!x.rev, len: lineLen(line), line, t0, t1, ride: x.ride, u, v };
  }
  if (x.k === 'w') return { k: 'walk', why: x.w.why, limit: x.w.limit, len: x.w.len, line: [P(x.w.a), P(x.w.b)], t0, t1, u, v };
  return x.d > LINK_SILENT || x.mid ? { k: 'reach', len: x.d, line: null, t0, t1, u, v, start: u >= net.nodes.length, ...(x.mid && { mid: true }) } : null;
}
const lineLen = (l) => { let s = 0; for (let i = 1; i < l.length; i++) s += metres(l[i - 1][0], l[i - 1][1], l[i][0], l[i][1]); return s; };

const LEAVING = new WeakMap();
/** At this junction another run with the same number goes off: then the number alone does not say which way. */
function forks(net, leg) {
  if (!LEAVING.has(net)) { const m = new Map(), add = (n, e) => { if (!m.has(n)) m.set(n, []); m.get(n).push(e); }; for (const e of net.edges) if (usable(e) && !e.foot) { add(e.a, e); if (e.both) add(e.b, e); } LEAVING.set(net, m); }
  const p = net.pistes[leg.piste];
  return (LEAVING.get(net).get(leg.u) || []).some((e) => e !== leg.e && net.pistes[e.piste].ref === p.ref && net.pistes[e.piste].area === p.area);
}

/** Merge legs into the instructions a skier reads. */
export function toSteps(net, legs) {
  const steps = [];
  const push = (s) => steps.push({ ...s, line: [...(s.line || [])] });
  const extend = (last, leg) => {
    last.len += leg.len; last.down += leg.down || 0; last.up += leg.up || 0; last.t1 = leg.t1;
    last.line.push(...(leg.line || []).slice(last.line.length ? 1 : 0));
    last.limit = Math.max(last.limit || 0, leg.e ? limitOf(leg.e) : 0);
    last.legs.push(leg);
  };
  let gap = null;
  for (const leg of legs) {
    let last = steps[steps.length - 1];
    if (leg.k === 'walk' && leg.len <= LINK_SILENT) { gap = leg; if (last) { last.line.push(leg.line[1]); last.t1 = leg.t1; } continue; }
    if (leg.k === 'piste') {
      const p = net.pistes[leg.piste], unnamed = !p.name && !p.ref, foot = leg.e.foot;
      const q = last && last.k === 'piste' && last.foot === foot ? net.pistes[last.piste] : null;
      const sameName = q && !foot && ((p.name && fold(p.name) === fold(q.name)) || (p.ref && p.ref === q.ref && (!p.name || !q.name)));
      const sameNo = q && !foot && !sameName && p.ref && p.ref === q.ref && p.area === q.area && p.d === q.d && !forks(net, leg); // on the signs there is only the number
      const same = q && (last.piste === leg.piste || last.legs[last.legs.length - 1].piste === leg.piste || sameName || sameNo || (last.d === p.d && last.unnamed && unnamed && last.connection === p.connection));
      // A short unnamed connector belongs to the piste before it, but not where that one goes on: there it is the turn that has to be told.
      const filler = q && unnamed && !foot && leg.len < 120 && limitOf(leg.e) <= Math.max(last.limit, 1) && !(leg.len > 30 && q.edges.some((i) => net.edges[i].a === leg.u && net.edges[i] !== leg.e && net.edges[i].len > 60 && usable(net.edges[i])));
      if (same || filler) { extend(last, leg); last.d = Math.max(last.d, p.d); if (sameNo) last.names = true; }
      else push({ k: 'piste', piste: leg.piste, d: p.d, limit: limitOf(leg.e), unnamed, connection: p.connection, foot, len: leg.len, up: leg.up, down: leg.down, t0: leg.t0, t1: leg.t1, line: leg.line, legs: [leg] });
    } else if (leg.k === 'lift') push({ k: 'lift', lift: leg.l.id, rev: leg.rev, len: leg.len, up: 0, down: 0, t0: leg.t0, t1: leg.t1, ride: leg.ride, line: leg.line, to: leg.v, legs: [leg] });
    else push({ k: leg.k, len: leg.len, up: 0, down: 0, t0: leg.t0, t1: leg.t1, line: leg.line || [], start: leg.start, legs: [leg] });
    gap = null;
  }
  void gap;
  for (let i = steps.length - 1; i > 0; i--) { const a = steps[i - 1], b = steps[i]; if (a.k === 'reach' && b.k === 'reach') steps.splice(i - 1, 2, { ...a, len: a.len + b.len, t1: b.t1, legs: [...a.legs, ...b.legs] }); } // two walks in a row are one
  // A scrap of another piste between two parts of the same one is not worth an instruction.
  for (let i = steps.length - 3; i >= 0; i--) {
    const [a, b, c] = steps.slice(i, i + 3);
    if (c && a.k === 'piste' && b.k === 'piste' && c.k === 'piste' && a.piste === c.piste && b.len < 80 && b.limit <= a.limit && !b.foot) {
      steps.splice(i, 3, { ...a, len: a.len + b.len + c.len, up: a.up + b.up + c.up, down: a.down + b.down + c.down, t1: c.t1, line: [...a.line, ...b.line.slice(1), ...c.line.slice(1)], legs: [...a.legs, ...b.legs, ...c.legs] });
    }
  }
  // A few metres on another piste at a junction are not a step of their own, unless they are harder.
  const join = (a, b, base) => ({ ...base, len: a.len + b.len, up: a.up + b.up, down: a.down + b.down, limit: Math.max(a.limit, b.limit), t0: a.t0, t1: b.t1, line: [...a.line, ...b.line.slice(1)], legs: [...a.legs, ...b.legs] });
  for (let i = steps.length - 1; i >= 0; i--) {
    const a = steps[i], prev = steps[i - 1], next = steps[i + 1];
    if (a.k !== 'piste' || a.len >= (a.foot ? 40 : a.legs.every((l) => !l.e || level(l.e)) ? 80 : 50)) continue;
    const fits = (x) => x && x.k === 'piste' && !x.foot && (x.limit >= a.limit || a.foot);
    if (fits(next)) steps.splice(i, 2, join(a, next, next));
    else if (fits(prev)) steps.splice(i - 1, 2, join(prev, a, prev));
  }
  // A named piste that starts with a short unnamed run-in: show the named piste.
  for (let i = steps.length - 2; i >= 0; i--) {
    const a = steps[i], b = steps[i + 1];
    if (a.k === 'piste' && b.k === 'piste' && a.unnamed && !b.unnamed && !a.foot && !b.foot && a.len < 120 && a.limit <= b.limit) {
      steps.splice(i, 2, { ...b, len: a.len + b.len, up: a.up + b.up, down: a.down + b.down, t0: a.t0, line: [...a.line, ...b.line.slice(1)], legs: [...a.legs, ...b.legs] });
    }
  }
  // Under one number several names: the one of the longest part.
  for (const s of steps) if (s.names) {
    const by = new Map(), no = net.pistes[s.piste].ref; for (const l of s.legs) { const p = net.pistes[l.piste]; if (p && p.name && p.ref === no) by.set(p.id, (by.get(p.id) || 0) + l.len); }
    s.piste = [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? s.piste; delete s.names;
  }
  // The last metres to a station, or from one lift to the next, are nothing to be told.
  for (let i = steps.length - 1; i >= 0; i--) {
    const a = steps[i], prev = steps[i - 1], next = steps[i + 1], skied = (x) => x?.k === 'piste' && !x.foot; if (a.k !== 'piste' || a.len >= 30) continue;
    if (prev?.k === 'lift' && !skied(next)) { prev.line.push(...a.line.slice(1)); prev.t1 = a.t1; prev.len += a.len; prev.legs.push(...a.legs); steps.splice(i, 1); } else if (next?.k === 'lift' && !skied(prev)) { next.line.unshift(...a.line.slice(0, -1)); next.t0 = a.t0; next.len += a.len; next.legs.push(...a.legs); steps.splice(i, 1); }
  }
  // Two sections of one gondola have one name and number: said as such, not "get off, then take" the very same one.
  steps.forEach((s, i) => { const a = steps[i - 1]; if (s.k === 'lift' && a?.k === 'lift' && s.lift !== a.lift && net.lifts[s.lift].official && net.lifts[s.lift].official === net.lifts[a.lift].official) s.second = true; });
  return steps;
}

/** Proof that a route is physically continuous; used by tests and at run time before showing a route. */
export function checkRoute(net, route, max = 3) {
  const bad = [], N = net.nodes.length;
  let end = null, at = null, on = true; // on: still on the run on which it began
  route.legs.forEach((leg, i) => {
    // Every leg starts at the junction where the one before ended; only the first may start anywhere.
    const prev = route.legs[i - 1];
    if (prev && !(prev.k === 'reach' && prev.start && prev.v >= N) && (leg.u === N || (at !== null && leg.u < N && leg.u !== at) || (at === null && leg.k !== 'reach'))) bad.push(`jump before ${leg.k}`);
    at = leg.v < N ? leg.v : null;
    if (leg.k === 'piste') {
      if (limitOf(leg.e) > max && !(leg.onward && on)) bad.push(`piste ${leg.piste} above limit`);
      if (!leg.onward) on = false;
      if (leg.rev && !leg.e.both) bad.push(`piste ${leg.piste} against direction`);
      if (!usable(leg.e)) bad.push(`piste ${leg.piste} is not for directions`);
      if (!leg.e.foot && leg.up > Math.max(12, leg.len * 0.12)) bad.push(`piste ${leg.piste} climbs ${leg.up.toFixed()} m`);
    }
    if (leg.k !== 'piste' && !(leg.k === 'reach' && leg.start)) on = false;
    if (leg.k === 'lift' && leg.rev && !leg.l.two) bad.push(`lift ${leg.l.name} against direction`);
    if (leg.k === 'walk' && (leg.len > (GAP[leg.why] || GAP.other) || leg.limit > max)) bad.push(`walk of ${leg.len} m`);
    if (leg.k === 'reach') { end = null; if (leg.mid && (leg.len > VALLEY || route.legs.slice(0, i).some((l, j) => l.k !== 'piste' && !(l.k === 'walk' && l.len <= LINK_SILENT) && !(l.k === 'reach' && l.start && !j)))) bad.push(`walk of ${leg.len.toFixed()} m on the way`); }
    if (leg.line && leg.line.length) {
      if (end) { const g = metres(end[0], end[1], leg.line[0][0], leg.line[0][1]); if (g > 3) bad.push(`gap of ${g.toFixed()} m before ${leg.k}`); }
      end = leg.line[leg.line.length - 1];
    }
  });
  return bad;
}
