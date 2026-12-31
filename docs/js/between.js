// Where a group meets best: the hut that the last of them reaches soonest, everybody on pistes they like, with the lifts of their pass, while the pistes are open. Worked out on this phone from positions it already has.
import { findRoute, pisteMinutes, usable, PACE } from './router.js';
import { startSets, planRoute, inSeason, LAST_START } from './plan.js';
import { DEADLINE, endsFor } from './tour.js';
import { metres } from './net.js';

const APART = 300, ways = new WeakMap(); // metres between two suggestions; net -> place -> its ways in, which are looked for once
const foot = (d) => (d > 12 ? d / PACE.walk / 60 : 0);
function doors(net, i) { if (!ways.has(net)) ways.set(net, new Map()); const m = ways.get(net), k = `${i.type}${i.id}`; if (!m.has(k)) m.set(k, endsFor(net, i).filter((x) => !x.spare && (x.kind === 'node' || usable(x.e)))); return m.get(k); }
/** About when somebody is at a place, from the times at the junctions around it: hardly ever later than a real plan. */
const arrival = (net, time, i) => Math.min(Infinity, ...doors(net, i).map((x) => (x.kind === 'node' ? time[x.n] : time[x.e.a] + pisteMinutes(x.e, x.e.len * x.t)) + foot(x.d || 0)));
const better = (a, b) => a.last - b.last || a.sum - b.sum;

/**
 * people: [{ name, from (as for a route), max (difficulty), wait (minutes until they can start: on a lift), pass (Set of lifts, null: all) }]; places: entries of the search index; opts: as for a route.
 * open(i, minute): is the place open then? rest(): gives the screen a moment between two pieces of work.
 * The answer: { shut (the pistes are closed), best: [{ i, last (minutes until the last one is there), each: [{ name, min, over }] }], out: [the people left out, with why: 'far' from the pistes, or 'stuck'] }.
 * over: harder than somebody's limit, where the group cannot meet otherwise. Every way was planned like any other: none is over the last pass after half past three, none ends after the pistes have closed.
 */
export async function between(net, adj, people, places, opts, { most = 3, open = () => true, rest = async () => {} } = {}) {
  const useHours = inSeason(net, opts.date), until = useHours ? LAST_START : Infinity, out = [], all = []; if (opts.min >= until) return { shut: true, best: [], out };
  const times = (p, max) => { const starts = startSets(net, p.from, max).sets.flat(); return starts.length ? findRoute(net, adj, starts, [], { ...opts, pass: p.pass || null, max, depart: opts.min + (p.wait || 0), useHours, everywhere: true }).time : null; };
  for (const p of people) {
    let time = null, level = p.max, near = false; for (; level <= 3 && !time; level++) { const t = times(p, level); near ||= !!t; if (t && places.some((i) => arrival(net, t, i) <= until)) time = t; }
    if (time) all.push({ ...p, time, level: level - 1 }); else out.push({ ...p, why: near ? 'stuck' : 'far' }); await rest();
  }
  if (all.length < 2) return { best: [], out };
  /** The way of one of them, within their limit if there is one. */
  const way = (p, i) => {
    for (let max = p.max; max <= p.level; max++) {
      const min = opts.min + (p.wait || 0), r = planRoute(net, adj, p.from, i, { ...opts, pass: p.pass || null, max, min, quiet: true });
      if (r.ok) return r.pass && r.pass.time > DEADLINE ? null : { name: p.name, min: Math.max(1, Math.round(r.arrive - opts.min)), over: max > p.max ? max : 0 };
      if (r.reason === 'near') return { name: p.name, min: Math.max(1, Math.round((p.wait || 0) + foot(r.distance || 0))), over: 0 };
    }
    return null;
  };
  const meet = async () => {
    const about = places.map((i) => { const at = all.map((p) => arrival(net, p.time, i) - opts.min); return { i, last: Math.max(...at), sum: at.reduce((a, b) => a + b, 0) }; }).filter((x) => x.last <= until - opts.min).sort(better);
    let got = [], tries = 0; await rest();
    for (const x of about) {
      const by = (y) => metres(...y.i.p, ...x.i.p) < APART; if (tries >= most * 5 || (got.length && x.last > got[0].last + 45) || (got.length >= most && x.last >= got[most - 1].last)) break;
      if (got.some((y) => by(y) && x.last >= y.last) || !open(x.i, opts.min + x.last)) continue; tries++;
      const each = []; for (const p of all) { const w = way(p, x.i); await rest(); if (!w) break; each.push(w); } if (each.length < all.length) continue;
      const y = { i: x.i, each, last: Math.max(...each.map((e) => e.min)), sum: each.reduce((s, e) => s + e.min, 0) }; if (y.last > until - opts.min || !open(x.i, opts.min + y.last) || got.some((z) => by(z) && better(z, y) <= 0)) continue;
      got = [...got.filter((z) => !by(z)), y].sort(better);
    }
    return got.slice(0, most);
  };
  let best = await meet();
  for (let level = 2; level <= 3 && !best.length; level++) { let more = false; for (const p of all) if (p.level < level) { p.level = level; p.time = times(p, level) || p.time; more = true; await rest(); } if (more) best = await meet(); } // nowhere that suits all: then the easiest harder run, and it is said
  return { best, out };
}
