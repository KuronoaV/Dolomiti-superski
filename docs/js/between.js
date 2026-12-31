// Where a group meets best: the hut that the last of them reaches soonest, everybody within what they ski. Worked out on this phone from positions it already has.
import { findRoute, pisteMinutes, usable, PACE } from './router.js';
import { startSets, planRoute, inSeason } from './plan.js';
import { endsFor } from './tour.js';
import { metres } from './net.js';

const APART = 300, ways = new WeakMap(); // metres between two suggestions; net -> place -> its ways in, which are looked for once
const foot = (d) => (d > 12 ? d / PACE.walk / 60 : 0);
function doors(net, i) { if (!ways.has(net)) ways.set(net, new Map()); const m = ways.get(net), k = `${i.type}${i.id}`; if (!m.has(k)) m.set(k, endsFor(net, i).filter((x) => !x.spare && (x.kind === 'node' || usable(x.e)))); return m.get(k); }
/** About when somebody is at a place, from the times at the junctions around it. */
const arrival = (net, time, i) => Math.min(Infinity, ...doors(net, i).map((x) => (x.kind === 'node' ? time[x.n] : time[x.e.a] + pisteMinutes(x.e, x.e.len * x.t)) + foot(x.d || 0)));

/**
 * people: [{ name, from (as for a route), max (difficulty), wait (minutes until they can start: on a lift) }]; places: entries of the search index; opts: as for a route.
 * who: somebody who gets nowhere from there. The answer is the best few, the best first: [{ i, last (minutes until the last one is there), each: [{ name, min }] }]. All of them were planned like any other way.
 * rest(): gives the screen a moment between two pieces of work.
 */
export async function between(net, adj, people, places, opts, { most = 3, rest = async () => {} } = {}) {
  const useHours = inSeason(net, opts.date), times = [], limits = [];
  for (const p of people) {
    let time = null, max = p.max; // whoever stands above a harder run than they like has to get down it all the same: then that one counts
    for (; max <= 3 && !time; max++) { const starts = startSets(net, p.from, max).sets.flat(); if (!starts.length) return { ok: false, who: p.name }; const t = findRoute(net, adj, starts, [], { ...opts, max, depart: opts.min + (p.wait || 0), useHours, everywhere: true }).time; if (places.some((i) => arrival(net, t, i) < Infinity)) time = t; }
    if (!time) return { ok: true, best: [], who: p.name }; times.push(time); limits.push(max - 1); await rest();
  }
  const about = places.map((i) => { const at = times.map((t) => arrival(net, t, i)); return { i, last: Math.max(...at), sum: at.reduce((a, b) => a + b, 0) }; }).filter((x) => x.last < Infinity).sort((a, b) => a.last - b.last || a.sum - b.sum);
  await rest(); const out = [], tried = [];
  for (const x of about) {
    if (out.length >= most || tried.length >= most * 4 || (out.length && x.last > out[0].last + opts.min + 45)) break;
    if (tried.some((y) => metres(...y.p, ...x.i.p) < APART)) continue; tried.push(x.i);
    const each = []; for (const [k, p] of people.entries()) { const min = opts.min + (p.wait || 0), r = planRoute(net, adj, p.from, x.i, { ...opts, max: limits[k], min, quiet: true }); await rest(); if (r.ok) each.push({ name: p.name, min: Math.max(1, Math.round(r.arrive - opts.min)) }); else if (r.reason === 'near') each.push({ name: p.name, min: Math.max(1, Math.round((p.wait || 0) + foot(r.distance || 0))) }); else break; }
    if (each.length === people.length) out.push({ i: x.i, last: Math.max(...each.map((e) => e.min)), each });
  }
  out.sort((a, b) => a.last - b.last || a.each.reduce((s, e) => s + e.min, 0) - b.each.reduce((s, e) => s + e.min, 0));
  return { ok: true, best: out };
}
