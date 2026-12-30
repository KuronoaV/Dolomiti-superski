// Decodes data/ski.json into the in-memory ski network. No DOM access, so tests can use it too.
export const D_UNKNOWN = 0, D_BLUE = 1, D_RED = 2, D_BLACK = 3;

const RAD = Math.PI / 180;
export function metres(aLon, aLat, bLon, bLat) {
  const x = (bLon - aLon) * 111320 * Math.cos(((aLat + bLat) / 2) * RAD);
  const y = (bLat - aLat) * 111195;
  return Math.hypot(x, y);
}

export function decode(flat) {
  const out = [];
  let x = 0, y = 0;
  for (let i = 0; i < flat.length; i += 2) {
    x += flat[i]; y += flat[i + 1];
    out.push([x / 1e5, y / 1e5]);
  }
  return out;
}

export function lineLength(line) {
  let s = 0;
  for (let i = 1; i < line.length; i++) s += metres(line[i - 1][0], line[i - 1][1], line[i][0], line[i][1]);
  return s;
}

// The map joins names in two languages by " - ", which reads like a ride from one place to another: "Rotwand / Croda Rossa" instead.
const twoNames = (n, it) => (it && n && n.endsWith(` - ${it}`) ? `${n.slice(0, -it.length - 3)} / ${it}` : n || '');
// The kind of lift is always said before the name: "Seggiovia Fertazza" is the chairlift Fertazza.
const bare = (s) => s.replace(KIND, (_, a, c) => a + c.toUpperCase()), KIND = /(^|\/ )(?:seggiovia|cabinovia|funivia|funicolare|standseilbahn|skilift|manovia|tappeto|telemix) (\S)/gi;

/** The Italian name, where the shown name does not have it already. */
const plain = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const italian = (name, it) => (it && !` ${plain(name)} `.includes(` ${plain(it)} `) ? it : '');

export function buildNet(raw) {
  const nodes = raw.nodes.map(([x, y, z]) => ({ lon: x / 1e5, lat: y / 1e5, ele: z }));
  const pistes = raw.pistes.map((p, id) => ({
    id, name: twoNames(p.n, p.nm?.it), it: italian(p.n, p.nm?.it), ref: p.ref, d: p.do || p.d, dOsm: p.d, dOfficial: p.do || (p.off ? p.d : 0),
    names: p.nm || {}, area: p.area, rid: p.rid, len: p.len, connection: !!p.c, freeride: !!p.f, foot: !!p.w, official: p.off || null, official2: p.off2 || null, otherRef: p.r2 || '', traced: !!p.x, edges: [],
    onlyOpen: !!p.oo, uncontrolled: !!p.un, drawn: false, // onlyOpen: used for directions only while it is reported open
  }));
  const edges = raw.edges.map(([g, a, b, len, up, down, fl, shape], id) => {
    const p = pistes[g];
    const e = {
      id, piste: g, a, b, len: Math.max(len, 1), up, down, both: !!(fl & 1), freeride: !!(fl & 2), connection: !!(fl & 4), foot: !!(fl & 16),
      unsure: !!(fl & 32), // drawn uphill: direction not certain, never used for directions
      // Difficulty used for limits: unknown and steep counts as black, unknown and gentle as blue.
      limit: p.d || (fl & 24 ? D_BLUE : D_BLACK), unknown: !p.d, line: decode(shape),
    };
    const xs = e.line.map((c) => c[0]), ys = e.line.map((c) => c[1]);
    e.box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    p.edges.push(id);
    return e;
  });
  for (const p of pistes) p.drawn = p.edges.length > 0 && p.edges.every((i) => edges[i].unsure); // on the map, but never used for directions
  // Lifts that take skiers both ways as a matter of course: ridden "down" on the Sellaronda, or hardly climbing at all.
  const ring = new Set(Object.values(raw.sella).flatMap((s) => s.lifts.filter(([, way]) => way < 0).map(([i]) => i))), across = (l, id) => l.two === 1 && (ring.has(id) || Math.abs(l.dz) < l.len * 0.12);
  const lifts = raw.lifts.map((l, id) => ({
    id, name: bare(twoNames(l.n, l.nm?.it)), it: bare(italian(l.n, l.nm?.it)), ref: l.ref, type: l.t, a: l.a, b: l.b, len: l.len, dz: l.dz, min: l.min, estimated: !!l.est,
    two: !!l.two, guess: l.two === 2, // guess: assumed to carry people down because no piste does
    across: across(l, id), ask: !!l.two && !ring.has(id) && !(across(l, id) && (!/chair|mixed/.test(l.t) || Math.abs(l.dz) < l.len * 0.03)), // ask: the staff decide whether one may ride down
    area: l.area, rid: l.rid, names: l.nm || {}, mid: l.mid || [], official: l.off || null, otherRef: l.r2 || '', hours: l.h || [], line: decode(l.g),
  }));
  const links = raw.links.map(([a, b, len, why, limit]) => ({ a, b, len, why, limit }));
  const opens = {}; // first day of the season of every area
  for (const l of lifts) for (const [a] of l.hours) if (!opens[l.area] || a < opens[l.area]) opens[l.area] = a;
  return { opens, osm: raw.osm, hoursDate: raw.hours, nodes, pistes, edges, lifts, links, areas: raw.areas.map((a) => ({ d: a.d, name: a.n, freeride: !!a.f, ring: decode(a.g) })), regions: Object.entries(raw.regions).map(([id, r]) => ({ id, at: [r.c[0] / 1e5, r.c[1] / 1e5], polygons: r.g.map((p) => p.map(decode)) })), sella: raw.sella };
}
