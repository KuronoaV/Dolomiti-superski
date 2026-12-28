// Turns "from here to there" into a route, or into an honest reason why there is none.
import { findRoute, startsFrom, toSteps, checkRoute, liftWindow, ridesDown } from './router.js';
import { DEADLINE, busStations, endsFor, passCheck, planTour, restOfTour, topsOf, tourLifts } from './tour.js';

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

export function startSets(net, from) {
  const ok = walkable(net, from);
  if (from.type === 'gps') {
    const strict = startsFrom(net, ...from.p);
    const wide = startsFrom(net, ...from.p, { wide: true });
    return { sets: [strict.starts.filter(ok).map((x) => ({ ...x, here: true })), wide.starts.filter(ok)], distance: strict.distance };
  }
  if (from.type === 'lift') { // standing at its bottom station: a piste beside it is a start as well
    const n = net.lifts[from.id].a, q = net.nodes[n]; return { sets: [[{ kind: 'node', n }, ...startsFrom(net, q.lon, q.lat).starts.filter((x) => x.kind === 'edge' && x.d <= 30)]], distance: 0 };
  }
  if (from.type === 'piste') return { sets: [topsOf(net, net.pistes[from.id]).map((n) => ({ kind: 'node', n }))], distance: 0 };
  const s = startsFrom(net, ...from.p), w = startsFrom(net, ...from.p, { wide: true });
  return { sets: from.kind === 'town' || from.kind === 'hamlet' ? w.starts.length ? [w.starts] : [busStations(net, from).filter((x) => !x.spare), busStations(net, from).filter((x) => x.spare)] : [s.starts.filter(ok), w.starts.filter(ok)], distance: s.distance };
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
  const { max = 3, date, min, closed = null, closedPistes = null, openPistes = null, pass = null, doubt = null, doubtPistes = null } = opts;
  const { sets, distance } = startSets(net, from);
  if (!sets.some((s) => s.length)) return { ok: false, reason: 'far', distance };
  const beside = endsFor(net, to), every = beside.length || to.type !== 'spot' ? beside : endsFor(net, to, true), close = every.filter((x) => !x.spare), ends = close.length ? close : every;
  if (!ends.length) return { ok: false, reason: 'offnet' };
  const useHours = inSeason(net, date);
  let way = [sets, ends];
  const attempt = (o) => { for (const s of way[0]) if (s.length) { const r = findRoute(net, adj, s, way[1], { max, depart: min, date, useHours, closed, closedPistes, openPistes, pass, doubt, doubtPistes, ...o }); if (r.ok) return r; } return null; };
  const anyhow = { max: 3, useHours: false, closed: null, closedPistes: null, openPistes: EVERY, pass: null };
  let r = skiFirst(net, attempt);
  if (!r && ends !== every && ends.length < every.length) { way = [sets, every]; r = skiFirst(net, attempt); if (!r) way = [sets, ends]; }
  if (!r && !attempt(anyhow)) {
    // Not even without any limit: the piste next to one end is on its own (a practice slope, a gap in the map). Then the others within 300 m count, with the rest on foot.
    const s = from.type === 'lift' || from.type === 'piste' ? sets : [startsFrom(net, ...from.p, { wide: true, around: true }).starts.filter(walkable(net, from))], e = to.type === 'poi' || to.type === 'spot' ? endsFor(net, to, true) : ends;
    const other = [[sets, e], [s, ends], [s, e]].find((x) => { way = x; return attempt(anyhow); });
    if (other) r = skiFirst(net, attempt); else way = [sets, ends];
  }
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
  const { sets, distance } = startSets(net, from);
  if (!sets.some((s) => s.length)) return { ok: false, reason: 'far', distance };
  const ends = endsFor(net, home).filter((x) => !x.spare);
  const useHours = inSeason(net, date);
  let last = null;
  // Already on the way: home may be round the corner, or the rest of the circuit may not be possible in time any more.
  const direct = rest ? planRoute(net, adj, from, home, opts) : null, straight = direct && direct.ok ? { ...direct, straight: true } : null;
  for (const s of sets) {
    if (!s.length) continue;
    const sequence = opts.sequence || (rest ? restOfTour(net, adj, dir, s, home, { max, closed, closedPistes, openPistes, pass }) : null);
    if (rest && !sequence) continue;
    const go = (o) => planTour(net, adj, dir, s, ends, { max, depart: min, date, useHours, closed, closedPistes, openPistes, pass, doubt, doubtPistes, sequence, ...o }), r = skiFirst(net, go);
    if (r.ok) {
      const x = finish(net, r.legs, { depart: min, arrive: r.arrive, useHours, date, tour: dir, skipped: r.skipped.map((l) => l.id), byLift: whyDown(net, r, go, max) }, max);
      if (!straight || straight.pass || !x.ok) return x.ok || !straight ? x : straight;
      return x.pass && x.pass.level === 'late' ? straight : { ...x, direct };
    }
    last = last && last.reason !== 'start' ? last : r;
  }
  if (straight) return straight;
  return { ok: false, reason: 'tour', detail: last ? last.reason : 'start', at: last && last.at ? last.at.id : null, time: last ? last.time : null };
}

/** Most lifts stop by 16:30 and the pistes close with them: nobody is told that there is time until later, also where the way home needs no lift. */
const LAST_START = 16 * 60 + 30;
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
