// Search over towns, lifts, pistes, huts and services, in all mapped languages, accents ignored.
import { metres } from './net.js';

export const fold = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const RANK = { town: 0, lift: 1, piste: 1, pass: 2, hut: 2, hamlet: 3, food: 4, bar: 4, peak: 5, bivouac: 5, clinic: 3, doctor: 5, pharmacy: 5, rescue: 5, aed: 6, toilets: 6, firstaid: 3 };

export function buildIndex(net, pois) {
  const items = [];
  for (const l of net.lifts) {
    if (!l.name && !l.ref) continue;
    const m = net.nodes[l.a];
    items.push({ type: 'lift', kind: 'lift', id: l.id, name: l.name, ref: l.ref, area: l.area, p: [m.lon, m.lat], z: m.ele, sub: l.type, alt: Object.values(l.names) });
  }
  for (const p of net.pistes) {
    if ((!p.name && !p.ref) || p.freeride || p.foot || !p.edges.length || p.connection) continue;
    const top = p.edges.map((i) => net.nodes[net.edges[i].a]).sort((a, b) => b.ele - a.ele)[0];
    items.push({ type: 'piste', kind: 'piste', id: p.id, name: p.name, ref: p.ref, area: p.area, d: p.d, len: p.len, other: p.otherRef, p: [top.lon, top.lat], z: top.ele, alt: Object.values(p.names) });
  }
  pois.forEach((o, id) => items.push({ type: 'poi', kind: o.k, id, name: o.n, area: o.a, p: o.p, z: o.z, alt: Object.values(o.nm || {}), near: o.d, poi: o }));
  for (const i of items) {
    i.keys = [...new Set([i.name, ...i.alt].filter(Boolean).map(fold))];
    i.num = fold(i.ref).replace(/^0+(?=\d)/, ''); i.num2 = fold(i.other); // the number on older maps
  }
  return items;
}

export function search(items, text, { near = null, kinds = null, limit = 30 } = {}) {
  let q = fold(text);
  let wantLift = false, wantPiste = false;
  const words = q.split(' ').filter((w) => {
    if (/^(lift|impianto|seggiovia|funivia|cabinovia|skilift)$/.test(w)) { wantLift = true; return false; }
    if (/^(piste|pista|slope|run)$/.test(w)) { wantPiste = true; return false; }
    return w;
  });
  q = words.join(' ');
  const out = [];
  for (const i of items) {
    if (kinds && !kinds.includes(i.kind)) continue;
    if (wantLift && i.kind !== 'lift') continue;
    if (wantPiste && i.kind !== 'piste') continue;
    let s = 0;
    if (q) {
      s = Infinity;
      const num = q.replace(/^0+(?=\d)/, '');
      if (i.num && i.num === num) s = 0; else if (i.num2 && i.num2 === num) s = 1;
      for (const k of i.keys) {
        if (k === q) s = Math.min(s, 0);
        else if (k.startsWith(q)) s = Math.min(s, 1);
        else if (words.every((w) => (' ' + k).includes(' ' + w))) s = Math.min(s, 2);
        else if (words.every((w) => k.includes(w) || i.num === w)) s = Math.min(s, 3);
      }
      if (s === Infinity) continue;
    }
    const d = near ? metres(near[0], near[1], i.p[0], i.p[1]) : 0;
    out.push({ i, d, s: s * 10 + (q ? RANK[i.kind] ?? 5 : 0) + (q ? Math.min(d / 8000, 6) + (i.kind === 'town' ? Math.min((i.near || 0) / 1000, 3) : 0) : d) });
  }
  out.sort((a, b) => a.s - b.s || a.i.name.localeCompare(b.i.name));
  // One piste mapped in several parts with the same name is one result: the longest part stands for it.
  const same = new Map(), hidden = new Set();
  for (const o of out) if (o.i.kind === 'piste') {
    const k = `${o.i.name}|${o.i.ref}|${o.i.d}|${o.i.area}`, first = same.get(k);
    if (!first) { same.set(k, o); continue; }
    if (metres(...first.i.p, ...o.i.p) < 2500) { hidden.add(o); if (o.i.len > first.i.len) first.i = o.i; }
  }
  return out.filter((o) => !hidden.has(o)).slice(0, limit).map((o) => ({ ...o.i, dist: near ? o.d : null }));
}
