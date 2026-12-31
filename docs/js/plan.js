// Turns "from here to there" into a route, or into an honest reason why there is none.
import { findRoute, startsFrom, toSteps, checkRoute, liftWindow, ridesDown, usable, limitOf, VALLEY } from './router.js';
import { metres } from './net.js';
import { partsOf } from './search.js';
import { DEADLINE, beside, beyond, busStations, doorsOf, endsFor, passCheck, planTour, restOfTour, runEnds, topsOf, tourLifts } from './tour.js';

/** Are lift hours usable for this date? In summer every lift is shut and hours only get in the way of looking at routes. */
export const inSeason = (net, date) => net.lifts.filter((l) => liftWindow(l, date).open).length >= 5;

function finish(net, legs, extra, max) {
  // Nothing to ride or ski: it is a short walk, or one is already there.
  if (!legs.some((l) => l.k === 'lift' || l.k === 'piste')) return { ok: false, reason: 'near', distance: legs.reduce((s, l) => s + l.len, 0) };
  const problems = checkRoute(net, { legs }, max);
  if (problems.length) return { ok: false, reason: 'unsafe', problems };
  const steps = toSteps(net, legs);
  let ski = 0, down = 0, ride = 0, walk = 0, unknown = false;
  const lifts = new Set();
  for (const l of legs) {
    if (l.k === 'piste') { if (l.e.foot) walk += l.len; else { ski += l.len; down += l.down; if (l.e.unknown && !l.e.connection) unknown = true; } }
    if (l.k === 'lift') { lifts.add(l.l.id); ride += l.len; }
    if (l.k === 'walk' || l.k === 'reach') walk += l.len;
  }
  const noHours = [...lifts].filter((i) => !net.lifts[i].hours.length);
  return { ok: true, legs, steps, pass: passCheck(legs), ski, down, ride, walk, lifts: lifts.size, noHours, unknown, ...extra };
}

/** On foot to a station farther off only where it stands at a similar height: from a high hut the nearest one may be at the foot of the cliffs. */
const walkable = (net, from) => (x) => !(x.kind === 'node' && x.d > 250 && Number.isFinite(from.z) && Math.abs(net.nodes[x.n].ele - from.z) > 200);

const LOW = new WeakMap();
/** Every junction to which pistes within a limit lead from this one, and the lowest of them. */
function below(net, from, max = 3) {
  if (!LOW.has(net)) LOW.set(net, { ways: [], known: new Map() }); const { ways, known } = LOW.get(net), key = from * 4 + max; if (known.has(key)) return known.get(key);
  if (!ways[max]) { ways[max] = new Map(); for (const e of net.edges) if (usable(e) && !e.foot && limitOf(e) <= max) { if (!ways[max].has(e.a)) ways[max].set(e.a, []); ways[max].get(e.a).push(e.b); } }
  const seen = new Set([from]), todo = [from]; let low = from; while (todo.length) for (const n of ways[max].get(todo.pop()) || []) if (!seen.has(n)) { seen.add(n); todo.push(n); if (net.nodes[n].ele < net.nodes[low].ele) low = n; }
  known.set(key, { seen, low }); return known.get(key);
}
/** Up on the mountain: at the top station of a lift, or on a run that still goes down. From there a farther lift is reached on skis or not at all, never by a walk of a kilometre. */
function high(net, starts) {
  return starts.some((x) => {
    if (x.d > 40 && x.kind === 'edge') return false; // beside it: on the road, or at a hotel at its foot
    if (x.kind === 'node') return x.d <= 90 && net.lifts.some((l) => l.b === x.n && net.nodes[l.b].ele - net.nodes[l.a].ele > 100);
    const a = net.nodes[x.e.a].ele, b = net.nodes[x.e.b].ele, z = a + (b - a) * x.t; return z - net.nodes[below(net, x.e.b).low].ele > 40;
  });
}
const NEAR = 300, HIGH = 1950; // metres on foot that anybody can do in ski boots; and the height above which there are no villages, only passes
/** The height of the slope or station beside a position: a phone does not always say how high it is. */
function ground(net, starts) { const x = starts[0]; if (!x || x.d > 250) return undefined; if (x.kind === 'node') return net.nodes[x.n].ele; const a = net.nodes[x.e.a].ele; return a + (net.nodes[x.e.b].ele - a) * x.t; }

/** A run that simply ends in the valley (from the Belvedere to Canazei), or at a practice lift of its own (Pozza): one skis to its end, and from there through the village to a lift. */
function exits(net, starts, max) {
  const ends = runEnds(net), out = new Map();
  for (const s of starts) if (s.kind === 'edge' && s.d <= 40 && limitOf(s.e) <= max) { const { seen, low } = below(net, s.e.b, max), foot = below(net, s.e.b).low; const there = (1 - s.t) * s.e.len < 50 ? s.e.b : -1; /* all but at its end: the walk begins here */ for (const n of low === foot ? [...ends, low] : ends) if (n !== there && seen.has(n) && !out.has(n)) { const a = net.nodes[n]; out.set(n, [...new Set(net.lifts.map((l) => l.a))].map((k) => ({ kind: 'exit', from: n, n: k, d: metres(a.lon, a.lat, net.nodes[k].lon, net.nodes[k].lat) })).filter((x) => x.d <= (a.ele > HIGH ? NEAR : VALLEY) && Math.abs(net.nodes[x.n].ele - a.ele) < 60)); } }
  return [...out.values()].flat();
}
/** Every lift one can walk to from here. around: also every run close by. */
function wider(net, from, strict, max, around = false) {
  const ok = walkable(net, Number.isFinite(from.z) ? from : { ...from, z: ground(net, [...strict].sort((a, b) => a.d - b.d)) }), all = startsFrom(net, ...from.p, { wide: true, around }).starts, up = high(net, strict);
  return [...all.filter((x) => ok(x) && (!up || x.d <= NEAR)), ...exits(net, strict, max)];
}
/** Whether a station may be the first one of the day in a village: its valley stations, also a little above or well below it; middle and top stations only at its own height. */
const near = (net, z) => (x) => { if (x.kind !== 'node' || !Number.isFinite(z)) return true; const dz = net.nodes[x.n].ele - z; return x.l && x.n === x.l.a ? dz < 130 && dz > -350 : dz < 90 && dz > -160; };

export function startSets(net, from, max = 3) {
  if (from.type === 'gps') {
    const { starts, distance } = startsFrom(net, ...from.p), ok = walkable(net, Number.isFinite(from.z) ? from : { ...from, z: ground(net, [...starts].sort((a, b) => a.d - b.d)) });
    // Only where nothing within the limit begins here: the run under the feet, also if it is harder, and of several the easiest. Not beside a station: there it can still be left alone, and the answer is that a harder run is needed.
    const under = starts.filter((s) => s.kind === 'edge' && s.d <= 30), easy = Math.min(...under.map((s) => limitOf(s.e))), other = starts.some((s) => s.kind === 'node' && s.d <= 60) || under.some((s) => limitOf(s.e) <= max && (1 - s.t) * s.e.len > 20);
    const on = other ? [] : under.filter((s) => limitOf(s.e) === easy && (s.t * s.e.len >= 20 || net.pistes[s.e.piste].edges.some((i) => net.edges[i].b === s.e.a))).map((s) => ({ ...s, kind: 'run', here: true }));
    return { sets: [starts.filter(ok).map((x) => ({ ...x, here: true })), on, wider(net, from, starts, max)], distance };
  }
  const ok = walkable(net, from);
  if (from.type === 'lift') { // standing at its bottom station: a piste beside it is a start as well
    const n = net.lifts[from.id].a, q = net.nodes[n]; return { sets: [[{ kind: 'node', n }, ...startsFrom(net, q.lon, q.lat).starts.filter((x) => x.kind === 'edge' && x.d <= 30)]], distance: 0 };
  }
  if (from.type === 'piste') return { sets: [topsOf(net, net.pistes[from.id]).map((n) => ({ kind: 'node', n }))], distance: 0 };
  const s = startsFrom(net, ...from.p), w = startsFrom(net, ...from.p, { wide: true });
  if (from.kind === 'town' || from.kind === 'hamlet' || (from.kind === 'house' && !beside(net, from))) { // the valley station of the village, not a middle or top station up the mountain
    const at = w.starts.filter(near(net, from.z)), more = w.starts.filter((x) => x.kind !== 'node' || !Number.isFinite(from.z) || Math.abs(net.nodes[x.n].ele - from.z) < 200), bus = at.length + more.length ? [] : busStations(net, { ...from, kind: 'town' });
    return { sets: at.length + more.length ? [at, more] : [bus.filter((x) => !x.spare), bus.filter((x) => x.spare)], distance: s.distance };
  }
  return { sets: [[...s.starts.filter(ok), ...(s.starts.some((x) => x.kind === 'edge') ? [] : beyond(net, from))], wider(net, from, s.starts, max)], distance: s.distance };
}

/** Lifts on a route that the ski pass does not cover. */
const outside = (legs, pass) => [...new Set(legs.filter((l) => l.k === 'lift' && !pass.has(l.l.id)).map((l) => l.l.id))];

const late = (r) => (passCheck(r.legs)?.time ?? 0) > DEADLINE, downs = (net, r) => r.legs.filter((l) => ridesDown(net, l)).length;
/** People come to ski: every way down is on skis, however long it takes. Only where skiing would miss the last lift or the last pass is a lift down as good. */
function skiFirst(net, go) {
  const r = go({});
  if (r?.ok && !late(r)) return r;
  const q = go({ down: true });
  return q?.ok && (!r?.ok || !late(q)) ? { ...q, hurry: downs(net, q) > (r?.ok ? downs(net, r) : 0) } : r;
}
/** Why a route still goes down by lift: 'time', 'harder' (the piste needs that difficulty), or 'none' (no open, connected piste). */
function whyDown(net, r, go, max) {
  const n = downs(net, r);
  if (!n) return null;
  const skis = (o) => { const x = go(o); return x?.ok && downs(net, x) < n; };
  if (r.hurry || skis({ useHours: false })) return { why: 'time' };
  for (let m = max + 1; m <= 3; m++) if (skis({ max: m })) return { why: 'harder', needs: m };
  return { why: 'none' };
}

const EVERY = { has: () => true };
/** opts: { max, date, min, closed, closedPistes, openPistes, pass } */
export function planRoute(net, adj, from, to, opts) {
  if (from.type !== 'gps' && from.type === to.type && from.id !== undefined && from.id === to.id) return { ok: false, reason: 'same' };
  const { max = 3, date, min, closed = null, closedPistes = null, openPistes = null, pass = null, doubt = null, doubtPistes = null } = opts;
  const { sets: mine, distance } = startSets(net, from, max), byMax = new Map([[max, mine]]);
  const sets = (m) => { if (!byMax.has(m)) byMax.set(m, startSets(net, from, m).sets); return byMax.get(m); }; // whoever may ski harder runs begins, and comes down, elsewhere
  if (!mine.some((s) => s.length)) return { ok: false, reason: 'far', distance };
  const by = doorsOf(net, adj, to).ends, every = by.length || to.type !== 'spot' ? by : endsFor(net, to, true), close = every.filter((x) => !x.spare), ends = close.length ? close : every;
  if (!ends.length) return { ok: false, reason: 'offnet' };
  const useHours = inSeason(net, date);
  let way = [sets, ends];
  const attempt = (o) => { for (const s of way[0](o.from ?? o.max ?? max)) if (s.length) { const r = findRoute(net, adj, s, way[1], { max, depart: min, date, useHours, closed, closedPistes, openPistes, pass, doubt, doubtPistes, ...o }); if (r.ok) return r; } return null; };
  const anyhow = { from: max, max: 3, useHours: false, closed: null, closedPistes: null, openPistes: EVERY, pass: null };
  let r = skiFirst(net, attempt);
  if (r && to.type === 'piste' && ends !== every) { // to the top of a run in several parts, but not down that very run first and round again: then the part that was chosen
    const own = new Set(partsOf(net, net.pistes[to.id]).map((p) => p.id)); if (r.legs.reduce((m, l) => m + (l.k === 'piste' && own.has(l.piste) ? l.len : 0), 0) > 100) { way = [sets, every]; const q = skiFirst(net, attempt); if (q && q.arrive < r.arrive) r = q; else way = [sets, ends]; }
  }
  if (!r && ends !== every && ends.length < every.length) { way = [sets, every]; r = skiFirst(net, attempt); if (!r) way = [sets, ends]; }
  if (!r && !attempt(anyhow)) {
    // Not even without any limit: the piste next to one end is on its own (a practice slope, a gap in the map). Then the others within 300 m count, with the rest on foot.
    const s = from.type === 'lift' || from.type === 'piste' ? sets : (m) => [wider(net, from, startsFrom(net, ...from.p).starts, m, true)], e = to.type === 'poi' || to.type === 'spot' ? endsFor(net, to, true) : ends;
    const town = { ...to, kind: 'town' }, last = to.kind === 'house' && to.village ? [endsFor(net, town), busStations(net, town)].map((x) => [sets, x]) : []; // a hotel in Innichen, from the Helm: down to a valley station near it, and on with the ski bus
    const other = [[sets, e], [s, ends], [s, e], ...last].find((x) => { way = x; return attempt(anyhow); });
    if (other) r = skiFirst(net, attempt); else way = [sets, every];
  } else if (!r) way = [sets, every]; // why not: with every way to arrive
  if (r) return finish(net, r.legs, { depart: min, arrive: r.arrive, useHours, date, byLift: opts.quiet ? null : whyDown(net, r, attempt, max) }, max);
  if (opts.quiet) return { ok: false, reason: 'none' };
  // Explain the failure instead of silently relaxing a limit: one limit at a time first, then all together.
  const open = { closed: null, closedPistes: null, openPistes: EVERY }, shut = !!((closed && closed.size) || (closedPistes && closedPistes.size));
  const late = (o) => ({ ok: false, reason: attempt({ ...o, depart: 8 * 60 }) ? 'hours' : 'season' }); // too late in the day, or not on this date at all
  for (let m = max + 1; m <= 3; m++) if (attempt({ max: m })) return { ok: false, reason: 'difficulty', needs: m };
  if (pass) { const x = attempt({ pass: null }); if (x) return { ok: false, reason: 'pass', lifts: outside(x.legs, pass) }; }
  if (shut && attempt(open)) return { ok: false, reason: 'closed' };
  if (useHours && attempt({ useHours: false })) return late({});
  for (let m = max; m <= 3; m++) {
    const x = attempt({ ...open, pass: null, useHours: false, max: m });
    if (!x) continue;
    if (m > max) return { ok: false, reason: 'difficulty', needs: m };
    const lifts = pass ? outside(x.legs, pass) : [];
    if (lifts.length) return { ok: false, reason: 'pass', lifts };
    return useHours && attempt({ ...open, useHours: false }) && !attempt(open) ? late(open) : { ok: false, reason: 'closed' };
  }
  return { ok: false, reason: 'none' };
}

export function planSellaronda(net, adj, dir, from, home, opts) {
  // rest: true = from here on towards home only; sequence = the lifts left of a tour already begun.
  // With rest the answer may be the plain way home (straight: true), or carry it as an alternative (direct).
  const { max = 3, date, min, closed = null, closedPistes = null, openPistes = null, pass = null, doubt = null, doubtPistes = null, rest = false } = opts;
  if (max < 2) return { ok: false, reason: 'difficulty', needs: 2 };
  const out = pass ? tourLifts(net, dir).filter((x) => !pass.has(x.l.id)).map((x) => x.l.id) : [];
  if (out.length) return { ok: false, reason: 'pass', lifts: out };
  const { sets, distance } = startSets(net, from, max);
  if (!sets.some((s) => s.length)) return { ok: false, reason: 'far', distance };
  const every = doorsOf(net, adj, home).ends, ends = every.filter((x) => !x.spare);
  const useHours = inSeason(net, date);
  let last = null;
  // Already on the way: home may be round the corner, or the rest of the circuit may not be possible in time any more.
  const direct = rest ? planRoute(net, adj, from, home, opts) : null, straight = direct && direct.ok ? { ...direct, straight: true } : null;
  for (const s of sets) {
    if (!s.length) continue;
    const sequence = opts.sequence || (rest ? restOfTour(net, adj, dir, s, home, { max, closed, closedPistes, openPistes, pass }) : null);
    if (rest && !sequence) continue;
    const by = (to) => (o) => planTour(net, adj, dir, s, to, { max, depart: min, date, useHours, closed, closedPistes, openPistes, pass, doubt, doubtPistes, sequence, ...o }); let go = by(ends), r = skiFirst(net, go);
    if (!r.ok && r.reason === 'finish' && ends.length < every.length) { go = by(every); r = skiFirst(net, go); }
    if (r.ok) {
      const x = finish(net, r.legs, { depart: min, arrive: r.arrive, useHours, date, tour: dir, skipped: r.skipped.map((l) => l.id), byLift: whyDown(net, r, go, max) }, max);
      if (!straight || straight.pass || !x.ok) return x.ok || !straight ? x : straight;
      return x.pass && x.pass.level === 'late' ? straight : { ...x, direct };
    }
    last = last && last.reason !== 'start' ? last : r;
  }
  if (straight) return straight;
  if (!opts.quiet && (!last || last.reason === 'start')) for (let m = max + 1; m <= 3; m++) if (planSellaronda(net, adj, dir, from, home, { ...opts, max: m, quiet: true }).ok) return { ok: false, reason: 'difficulty', needs: m }; // not the time is the reason
  return { ok: false, reason: 'tour', detail: last ? last.reason : 'start', at: last && last.at ? last.at.id : null, time: last ? last.time : null };
}

/** Not a matter of the hour: no lift or piste joins the two at all. */
export const apart = (x) => !!x && !x.ok && (x.reason === 'none' || x.reason === 'offnet');
/** Most lifts stop by 16:30 and the pistes close with them: nobody is told that there is time until later, also where the way home needs no lift. */
export const LAST_START = 16 * 60 + 30;
/**
 * The way home from somewhere: is there one that day, when is its last Sella pass, and until when can one leave?
 * latest: minutes after midnight, rounded down to 5; the last lifts must still run and the last pass is crossed by 15:30.
 */
export function wayHome(net, adj, from, home, opts) {
  const r = planRoute(net, adj, from, home, opts);
  if (r.reason === 'near') return { ok: true, near: true, pass: null, arrive: opts.min, latest: null }; // only the walk or the ski bus is left
  if (!r.ok) return { ok: false, reason: r.reason, lifts: r.lifts };
  const fits = (min) => { const x = planRoute(net, adj, from, home, { ...opts, min, quiet: true }); return x.ok && !(x.pass && x.pass.time > DEADLINE); };
  let latest = null;
  if (r.useHours && !(r.pass && r.pass.time > DEADLINE)) {
    let lo = opts.min, hi = LAST_START;
    while (hi - lo > 4) { const m = Math.round((lo + hi) / 2); if (fits(m)) lo = m; else hi = m; }
    latest = Math.floor(lo / 5) * 5;
  }
  return { ok: true, pass: r.pass, arrive: r.arrive, latest };
}
