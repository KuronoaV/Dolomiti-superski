import { readFileSync } from 'node:fs';
import { buildNet } from '../docs/js/net.js';
import { buildAdjacency } from '../docs/js/router.js';
import { buildIndex, search, fold } from '../docs/js/search.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../docs/data/${f}`, import.meta.url)));
export const raw = read('ski.json'), pois = read('pois.json');
export const net = buildNet(raw), adj = buildAdjacency(net), index = buildIndex(net, pois);
export const DAY = net.hoursDate.slice(0, 4) + '-12-28'; // an ordinary day in the season of the stored lift hours

/** A lift by its name in the map data. */
export function lift(name, area) {
  const l = net.lifts.find((x) => x.name === name && (!area || x.area === area)) || net.lifts.find((x) => x.name.includes(name) && (!area || x.area === area));
  if (!l) throw new Error(`no lift "${name}"`);
  return index.find((i) => i.type === 'lift' && i.id === l.id);
}
/** find('lift', '34') by number, find('hut', 'Comici') by name. */
export function find(kind, text, area) {
  const r = search(index, text, { kinds: [kind], limit: 50 }).filter((i) => (!area || i.area === area) && (/^\d/.test(text) ? fold(i.ref) === fold(text) : true));
  if (!r.length) throw new Error(`no ${kind} "${text}"`);
  return r[0];
}
