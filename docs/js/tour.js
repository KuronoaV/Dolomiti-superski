// Sellaronda tours, pass crossings and the 15:30 rule. Pure functions.
import { metres } from './net.js';
import { fold, partsOf } from './search.js';
import { UNKNOWN_HOURS, findRoute, liftWindow, boardTime, startsFrom, locate, waitMinutes, project, usable } from './router.js';

export const DEADLINE = 15 * 60 + 30, CAUTION = 15 * 60;

// Order of the lifts, by official record (their numbers may change). Checked against the OpenStreetMap route relations by the tests.
export const ORDER = {
  // Dantercepies I, II, Borest, Boé, Campolongo, Arabba Fly, Portados, Carpazza, Fodom, Lezuo, Pradel - Rodella, Ciavazes - Grohmann, Sole, Senoner, Fungeia, Costabella
  cw: ['4_378', '4_185959', '3_316', '3_303', '6_1674918416', '6_6495742', '6_11724639', '6_525', '6_523', '6_521', '5_466', '5_465', '4_405', '4_404', '4_400', '4_379'],
  // Ciampinoi, Piz Seteur 1, 2, Città dei Sassi, Sasso Levante, Pian Frataces - Gherdecia, Sass Becè, Alpenrose, Arabba Fly, Monte Burz, Le Pale, Costoratta, Borest, Sodlisia, Plans, Frara, Val Setus, Cir
  ccw: ['4_395', '4_402', '4_28366637', '4_406', '4_418', '5_453', '5_455', '6_186022', '6_6495742', '6_509', '6_510', '3_306', '3_316', '3_317', '3_319', '3_320', '4_388', '4_387'],
};

// Watersheds around the Sella massif, from the summit plateau outwards over each pass. A route that crosses
// one of these lines goes over that pass.
export const PASSES = [
  { id: 'gardena', name: 'Passo Gardena', it: 'Passo Gardena', line: [[11.8283, 46.5089], [11.8175, 46.5345], [11.8083, 46.5497], [11.8035, 46.5562], [11.812, 46.575], [11.822, 46.6], [11.835, 46.67]] },
  { id: 'campolongo', name: 'Passo Campolongo', it: 'Passo Campolongo', line: [[11.8283, 46.5089], [11.852, 46.5185], [11.8729, 46.5192], [11.89, 46.5178], [11.905, 46.517], [11.925, 46.5225], [11.955, 46.5245]] }, // no farther east: beyond it lie Lagazuoi and Cortina, and nobody crosses this pass there
  { id: 'pordoi', name: 'Passo Pordoi', it: 'Passo Pordoi', line: [[11.8283, 46.5089], [11.817, 46.499], [11.8125, 46.4877], [11.8045, 46.4815], [11.812, 46.4715], [11.83, 46.4675], [11.846, 46.4705], [11.87, 46.4625], [11.8865, 46.4565], [11.86, 46.435]] },
  { id: 'sella', name: 'Passo Sella', it: 'Passo Sella', line: [[11.8283, 46.5089], [11.795, 46.5075], [11.7575, 46.5085], [11.741, 46.5145], [11.72, 46.5085], [11.69, 46.4985], [11.655, 46.4965], [11.61, 46.478]] },
];

/** The twelve ski areas, the four of the Sella ring first. */
export const AREAS = ['gardena', 'badia', 'arabba', 'fassa', 'kronplatz', 'cortina', 'dreizinnen', 'civetta', 'sanpellegrino', 'fiemme', 'sanmartino', 'pusteria'];
export const RING = AREAS.slice(0, 4);

/** Places where a ski day usually ends: suggestions, any other town or lift can be chosen too. Positions come from the place data. */
export const HOMES = {
  gardena: ['Selva', 'Santa Cristina', 'Ortisei', 'Compatsch', 'Siusi'], badia: ['Corvara', 'Colfosco', 'La Villa', 'San Cassiano', 'Badia'], arabba: ['Arabba', 'Malga Ciapela'],
  fassa: ['Canazei', 'Alba', 'Campitello', 'Pozza', 'Vigo di Fassa', 'Carezza', 'Nova Levante'], kronplatz: ['Riscone', 'San Vigilio', 'Perca', 'Riopratino', 'Piccolino'], cortina: ['Cortina', 'San Vito di Cadore', 'Misurina'],
  dreizinnen: ['Sesto', 'Moso', 'San Candido', 'Versciaco di Sotto', 'Padola'], civetta: ['Alleghe', 'Pecol', 'Pescul', 'Palafavera'], sanpellegrino: ['Moena', 'Falcade', 'Passo San Pellegrino'],
  fiemme: ['Cavalese', 'Obereggen', 'Castelir'], sanmartino: ['San Martino di Castrozza'], pusteria: ['Maranza', 'Valles', "Sant'Andrea"],
};

/** [{ n: name in the list above, a: area, i: place from the search index }] */
export const findHomes = (index, areas = AREAS) => areas.flatMap((a) => HOMES[a].map((n) => {
  const c = index.filter((x) => ['town', 'hamlet', ...(n.startsWith('Passo ') ? ['pass'] : [])].includes(x.kind) && x.area === a && x.keys.some((k) => k === fold(n) || k.startsWith(`${fold(n)} `)));
  c.sort((x, y) => (x.kind === 'hamlet') - (y.kind === 'hamlet') || x.near - y.near);
  return { n, a, i: c[0] };
})).filter((x) => x.i);

function cross(p, q, a, b) {
  const o = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
  const d1 = o(a, b, p), d2 = o(a, b, q), d3 = o(p, q, a), d4 = o(p, q, b);
  if (d1 > 0 === d2 > 0 || d3 > 0 === d4 > 0) return null;
  return d1 / (d1 - d2);
}

/** Every crossing of a pass along the legs of a route, with its estimated time. */
export function crossings(legs) {
  const out = [];
  for (const leg of legs) {
    if (!leg.line || leg.line.length < 2) continue;
    const L = [0];
    for (let i = 1; i < leg.line.length; i++) L.push(L[i - 1] + metres(...leg.line[i - 1], ...leg.line[i]));
    const tot = L[L.length - 1] || 1;
    // The wait at the bottom comes before the ride, so time along a lift starts after the wait.
    const t0 = leg.k === 'lift' ? leg.t1 - leg.ride : leg.t0;
    for (let i = 1; i < leg.line.length; i++) for (const pass of PASSES) for (let j = 1; j < pass.line.length; j++) {
      const f = cross(leg.line[i - 1], leg.line[i], pass.line[j - 1], pass.line[j]);
      if (f !== null) out.push({ pass: pass.id, name: pass.name, time: t0 + (leg.t1 - t0) * (L[i - 1] + f * (L[i] - L[i - 1])) / tot });
    }
  }
  out.sort((a, b) => a.time - b.time);
  // Weaving across the same ridge counts as nothing if it comes back at once, otherwise as its last crossing.
  const res = [];
  for (const c of out) {
    const last = res[res.length - 1];
    if (last && last.pass === c.pass) res.pop(); else res.push(c);
  }
  return res;
}

/** ok | caution | late, for the last pass of a route. null when no pass is crossed. */
export function passCheck(legs) {
  const c = crossings(legs);
  if (!c.length) return null;
  const last = c[c.length - 1];
  return { ...last, all: c, level: last.time > DEADLINE ? 'late' : last.time > CAUTION ? 'caution' : 'ok' };
}

/** First lift still ahead that would be reached too late when running `delta` minutes behind the plan. */
export function missedLift(legs, date, delta, after) {
  for (const l of legs) {
    if (l.k !== 'lift' || l.t1 - l.ride < after) continue;
    const w = liftWindow(l.l, date);
    if (boardTime(l.l, date, l.t1 - l.ride + Math.max(delta, 0)) === null) return { lift: l.l, time: w.known && w.open ? w.to : UNKNOWN_HOURS[1] };
  }
  return null;
}

/** The lifts of one direction, in riding order, with the direction of travel. */
export function tourLifts(net, dir) {
  const rel = new Map(net.sella[dir].lifts.map(([i, d]) => [i, d]));
  return ORDER[dir].map((record) => {
    const l = [...rel.keys()].map((i) => net.lifts[i]).find((x) => x.official === record);
    return l ? { l, rev: rel.get(l.id) < 0 } : null;
  }).filter(Boolean);
}
const boardAt = (x) => (x.rev ? x.l.b : x.l.a), leaveAt = (x) => (x.rev ? x.l.a : x.l.b);

/**
 * A full Sellaronda in one direction: from the start to the best first lift, round all four passes, and to the finish.
 */
export function planTour(net, adj, dir, starts, ends, opts = {}) {
  // opts.sequence: only these lifts, in this order (the rest of a tour already begun).
  const lifts = opts.sequence || tourLifts(net, dir), prefer = new Set(net.sella[dir].edges);
  if (!lifts.length) { const r = findRoute(net, adj, starts, ends, { ...opts, prefer }); return r.ok ? { ...r, skipped: [] } : { ok: false, reason: 'finish', blocked: r.blocked }; }
  const o = { ...opts, prefer };
  let first = null;
  for (let i = 0; i < lifts.length; i++) {
    const r = findRoute(net, adj, starts, [{ kind: 'node', n: boardAt(lifts[i]) }], { ...opts });
    if (r.ok && (!first || r.cost < first.r.cost)) first = { i, r };
    if (first && opts.sequence) break;
  }
  if (!first) return { ok: false, reason: 'start' };
  let legs = [...first.r.legs], t = first.r.arrive;
  const skipped = [];
  let from = null;
  for (let k = 0; k < lifts.length - (opts.sequence ? first.i : 0); k++) {
    const x = lifts[(first.i + k) % lifts.length], ref = x.l;
    const w = opts.useHours && opts.date ? liftWindow(ref, opts.date) : { known: false };
    const shut = (opts.closed && opts.closed.has(ref.id)) || (w.known && !w.open);
    // The first lift is shut: the tour still starts where the skier stands, at its station.
    if (shut) { skipped.push(ref); from ??= boardAt(x); continue; }
    if (from !== null) {
      const r = findRoute(net, adj, [{ kind: 'node', n: from }], [{ kind: 'node', n: boardAt(x) }], { ...o, depart: t });
      if (!r.ok) return { ok: false, reason: 'chain', at: ref, blocked: r.blocked, legs };
      legs = legs.concat(r.legs); t = r.arrive;
    }
    let board = t + waitMinutes(ref);
    if (opts.useHours && opts.date) {
      board = boardTime(ref, opts.date, board);
      if (board === null) return { ok: false, reason: 'closed', at: ref, time: w.known ? w.to : UNKNOWN_HOURS[1], legs };
    }
    const u = boardAt(x), v = leaveAt(x);
    legs.push({ k: 'lift', l: ref, rev: x.rev, len: ref.len, line: x.rev ? [...ref.line].reverse() : ref.line, t0: t, t1: board + ref.min, ride: ref.min, u, v });
    t = board + ref.min; from = v;
  }
  const r = findRoute(net, adj, [{ kind: 'node', n: from }], ends, { ...o, depart: t });
  if (!r.ok) return { ok: false, reason: 'finish', blocked: r.blocked, legs };
  return { ok: true, legs: legs.concat(r.legs), depart: opts.depart, arrive: r.arrive, skipped };
}

/**
 * The lifts still to ride in this direction from here until the home valley is reached: from the best lift near the
 * position up to the one where a tour from home would begin.
 */
export function restOfTour(net, adj, dir, starts, home, opts = {}) {
  const lifts = tourLifts(net, dir);
  const best = (from) => {
    let b = null;
    lifts.forEach((x, i) => { const r = findRoute(net, adj, from, [{ kind: 'node', n: boardAt(x) }], opts); if (r.ok && (!b || r.cost < b.cost)) b = { i, cost: r.cost }; });
    return b;
  };
  const a = best(starts), own = startsFrom(net, ...home.p, { wide: true }).starts, z = best(own.length ? own : busStations(net, home));
  if (!a || !z) return null;
  const out = [];
  for (let i = a.i; i !== z.i; i = (i + 1) % lifts.length) out.push(lifts[i]);
  return out;
}

/** The valley stations that carry the name of a village (Alba – Ciampac, Pozza - Buffaure) belong to it, also at its far end. */
export function ownStations(net, place) {
  if (place.kind !== 'town' && place.kind !== 'hamlet') return [];
  const names = new Set((place.keys || []).map((k) => k.split(/[ -]/)[0]).filter((w) => w.length > 3 && !['sankt', 'santa', 'monte', 'passo'].includes(w))), out = [];
  for (const l of net.lifts) {
    const q = net.nodes[l.a], d = metres(...place.p, q.lon, q.lat);
    if (d <= 1500 && Math.abs(q.ele - (place.z ?? q.ele)) < 90 && fold(l.name).split(/[^\p{L}\d]+/u).some((w) => names.has(w))) out.push({ kind: 'node', n: l.a, d, l, p: [q.lon, q.lat] });
  }
  return out;
}

const RUNS = new WeakMap();
/** Where a piste simply ends, with no other one and no lift going on from there. */
export function runEnds(net) {
  if (!RUNS.has(net)) { const on = new Set([...net.edges.filter(usable).flatMap((e) => (e.both ? [e.a, e.b] : [e.a])), ...net.lifts.map((l) => l.a)]); RUNS.set(net, [...new Set(net.edges.filter((e) => usable(e) && !e.foot && !on.has(e.b)).map((e) => e.b))]); }
  return RUNS.get(net);
}

/** Where a destination can be reached on the network. */
const VILLAGE = 4000, BESIDE = 250; // metres from a valley station that can still be a walk or a short ski bus ride; and to a slope at the door
/** The top of a piste, or its tops. */
export function topsOf(net, p) {
  const into = new Set(p.edges.map((i) => net.edges[i].b));
  let tops = p.edges.map((i) => net.edges[i].a).filter((n) => !into.has(n));
  if (!tops.length) tops = [p.edges.map((i) => net.edges[i].a).sort((a, b) => net.nodes[b].ele - net.nodes[a].ele)[0]];
  // Keep the real top; side entries far below it are not "the piste".
  const hi = Math.max(...tops.map((n) => net.nodes[n].ele));
  return [...new Set(tops)].filter((n) => net.nodes[n].ele > hi - 30);
}
/** Of a run mapped in several parts those that begin at its top: to reach the run means to get there, whichever part was chosen. */
function highest(net, p) { const top = (x) => Math.max(...x.edges.map((i) => net.nodes[net.edges[i].a].ele)), all = partsOf(net, p), hi = Math.max(...all.map(top)); return all.filter((x) => top(x) > hi - 30); }
/** Where one is on a piste with at least four fifths of its length and height still to come: one that joins just below the top has reached it as well. */
function entriesOf(net, p) {
  const first = topsOf(net, p), out = new Map(), memo = new Map();
  for (const i of p.edges) { const e = net.edges[i]; if (!out.has(e.a)) out.set(e.a, []); out.get(e.a).push(e); }
  const left = (n, seen) => {
    if (memo.has(n)) return memo.get(n);
    if (seen.has(n)) return 0;
    seen.add(n);
    let m = 0; for (const e of out.get(n) || []) m = Math.max(m, e.len + left(e.b, seen));
    seen.delete(n); memo.set(n, m); return m;
  };
  const len = (n) => left(n, new Set()), ele = (n) => net.nodes[n].ele, all = [...new Set(p.edges.flatMap((i) => [net.edges[i].a, net.edges[i].b]))];
  const L = Math.max(...first.map(len)), hi = Math.max(...first.map(ele)), lo = Math.min(...all.map(ele));
  return [...new Set([...first, ...all.filter((n) => out.has(n) && len(n) >= 0.8 * L && ele(n) >= lo + 0.8 * (hi - lo))])];
}
/** A village without a slope or lift of its own (Moena): the nearest valley stations farther up the road, a ski bus away. */
export function busStations(net, place) {
  if (place.kind !== 'town') return [];
  const st = locate(net, ...place.p, { reach: 0, liftReach: VILLAGE }).stations.filter((x) => x.n === x.l.a && x.l.type !== 'magic_carpet' && (place.z === undefined || Math.abs(net.nodes[x.n].ele - place.z) < 260));
  return st.slice(0, 8).map((x) => (x.d <= st[0].d + 600 ? x : { ...x, spare: true })); // spare: counts only where the nearest ones lead nowhere (a practice lift on its own)
}
const WALKED = 700;
/** Many huts, and some passes with a road, stand a few minutes on foot from the closest run: that run or station, if it is at about the same height. */
export function beyond(net, place) {
  if (place.kind !== 'hut' && !(place.kind === 'pass' && place.poi?.road)) return []; // a pass with a road; never a summit or a notch in the rocks
  const x = locate(net, ...place.p, { reach: WALKED, liftReach: WALKED }), z = place.z, up = (e, t) => net.nodes[e.a].ele + (net.nodes[e.b].ele - net.nodes[e.a].ele) * t;
  const all = [...x.edges.filter((y) => z === undefined || Math.abs(up(y.e, y.t) - z) < 130), ...x.stations.filter((y) => z === undefined || Math.abs(net.nodes[y.n].ele - z) < 130)].sort((a, b) => a.d - b.d);
  return all.filter((y) => y.d <= all[0].d + 150).slice(0, 25); // the closest one may be a run that is often shut
}
/** The pistes and stations around a place; of a village also those a walk away. */
function nearby(net, place) {
  const [lon, lat] = place.p, town = place.kind === 'town' || place.kind === 'hamlet', { edges, stations } = locate(net, lon, lat, { reach: town ? 700 : BESIDE, liftReach: town ? 1300 : BESIDE });
  const near = Math.min(edges.length ? edges[0].d : Infinity, stations.length ? stations[0].d : Infinity);
  const max = town ? Math.max(near + 250, 600) : near + 40;
  const z = place.z;
  const flat = (e) => !town || z === undefined || Math.abs(net.nodes[e].ele - z) < 90;
  const at = stations.filter((x) => x.d <= max && flat(x.n));
  // No slope at the village itself: a valley run that ends within the same walk as the lifts is as good a way to arrive.
  const runs = town && near > 700 ? runEnds(net).map((n) => ({ kind: 'node', n, d: metres(lon, lat, net.nodes[n].lon, net.nodes[n].lat) })).filter((x) => x.d <= 1300 && flat(x.n)) : [];
  // Other valley stations of the same village, a longer walk away (San Martino has three): they count only where no closer one can be reached.
  const own = ownStations(net, place).filter((x) => !at.some((y) => y.n === x.n)).map((x) => ({ ...x, spare: near <= 500 })); // spare: there is a closer way to arrive, this one counts only where that cannot be reached
  const far = town ? stations.filter((x) => x.d > max && x.d <= 1300 && flat(x.n) && !own.some((y) => y.n === x.n)).map((x) => ({ ...x, spare: true })) : [];
  return [...runs, ...edges.filter((x) => x.d <= max && flat(x.e.b)).slice(0, 25), ...at, ...own, ...far];
}
/** Is there a slope or a station right beside a place? */
export function beside(net, place) { const x = locate(net, ...place.p, { reach: BESIDE, liftReach: BESIDE }); return x.edges.length + x.stations.length > 0; }
/** A house that gave its link says nothing about itself. Beside a slope it is reached like a hut, otherwise like a village, or, alone on the mountain, on foot from the closest run. */
function houseEnds(net, place) {
  const hut = { ...place, kind: 'hut' }, town = { ...place, kind: 'town' }; for (const find of [() => nearby(net, hut), () => nearby(net, town), () => beyond(net, hut)]) { const all = find(); if (all.length) return all; } return busStations(net, town);
}
/** around: every piste and station within 300 m, for a place beside a slope that nothing leads to. */
export function endsFor(net, place, around = false) {
  if (place.type === 'lift') return [{ kind: 'node', n: net.lifts[place.id].a }];
  if (place.type === 'piste') { // its top; where that cannot be reached, the part that was chosen
    const p = net.pistes[place.id], top = new Set(highest(net, p).flatMap((x) => entriesOf(net, x))); return [...[...top].map((n) => ({ kind: 'node', n })), ...entriesOf(net, p).filter((n) => !top.has(n)).map((n) => ({ kind: 'node', n, spare: true }))];
  }
  const [lon, lat] = place.p, town = place.kind === 'town' || place.kind === 'hamlet';
  if (around) { const x = locate(net, lon, lat, { reach: 300, liftReach: 300 }); return [...x.edges, ...x.stations]; }
  if (place.kind === 'house') return houseEnds(net, place);
  // A restaurant or service down in a village: the nearest valley stations at about the same height, then on foot or by ski bus.
  if (!town && place.type === 'poi' && place.near > 250 && !['hut', 'bivouac', 'peak', 'pass'].includes(place.kind)) {
    const { stations } = locate(net, lon, lat, { reach: 0, liftReach: VILLAGE }), level = stations.filter((x) => place.z === undefined || Math.abs(net.nodes[x.n].ele - place.z) < 160);
    return level.filter((x) => x.d <= level[0].d + 400).slice(0, 6);
  }
  const all = nearby(net, place); return all.length ? all : town ? busStations(net, place) : beyond(net, place);
}

const BACK = new WeakMap(), DOORS = new WeakMap(), ALONE = 3; // a practice slope on its own has one or two lifts
/** The lifts from which one gets to one of these ends by piste and lift, whatever the hour. */
function leading(net, adj, ends) {
  if (!BACK.has(adj)) { const back = adj.map(() => []); adj.forEach((l, n) => l.forEach((x) => back[x.to].push([n, x]))); BACK.set(adj, back); }
  const back = BACK.get(adj), seen = new Set(ends.map((x) => (x.kind === 'node' ? x.n : x.e.a))), todo = [...seen], lifts = new Set();
  while (todo.length) for (const [n, x] of back[todo.pop()]) { if (x.k === 'l') lifts.add(x.l.id); if (!seen.has(n)) { seen.add(n); todo.push(n); } } return lifts;
}
/** { ends, lifts, village }: where one arrives at a place, and the lifts that lead there. A house or a restaurant beside a practice slope that nothing leads to is reached like the village around it. */
export function doorsOf(net, adj, place) {
  if (DOORS.has(place)) return DOORS.get(place); let ends = endsFor(net, place), lifts = leading(net, adj, ends), village = false;
  if (lifts.size < ALONE && ends.length && (place.type === 'poi' || place.kind === 'house') && !['town', 'hamlet', 'peak', 'pass', 'bivouac'].includes(place.kind)) { const all = nearby(net, { ...place, kind: 'town' }), more = leading(net, adj, all); if (more.size > lifts.size) { ends = all; lifts = more; village = true; } }
  const out = { ends, lifts, village }; DOORS.set(place, out); return out;
}
/** Can the day end there on skis, on foot or with a short ride on the ski bus? A small area of its own is enough (Misurina has two lifts). */
export const reachable = (net, adj, place) => doorsOf(net, adj, place).lifts.size > 0;

/** Time of the last pass on the way home from here, on the slow, safe estimate. */
export function homeCheck(net, adj, starts, ends, opts) {
  const r = findRoute(net, adj, starts, ends, opts);
  if (!r.ok) return { ok: false, blocked: r.blocked };
  return { ok: true, route: r, pass: passCheck(r.legs), arrive: r.arrive };
}
export { startsFrom, project };
