// Reads reports about mistakes: node scripts/read_report.mjs < messages.txt
// Prints what each link (#r=...) in the text says, which runs and lifts the way that was skied begins, passes and ends at, and the way as GeoJSON for a map editor.
import { readFileSync } from 'node:fs';
import { read } from '../docs/js/report.js';
import { buildNet } from '../docs/js/net.js';
import { locate } from '../docs/js/router.js';

const net = buildNet(JSON.parse(readFileSync(new URL('../docs/data/ski.json', import.meta.url)))), text = readFileSync(0, 'utf8');
const near = ([lon, lat]) => { const { edges, stations } = locate(net, lon, lat, { reach: 60, liftReach: 80 }), seen = new Set(); return [...edges.map((x) => [net.pistes[x.e.piste], x.d]), ...stations.map((x) => [x.l, x.d])].filter(([p]) => !seen.has(p) && seen.add(p)).slice(0, 4).map(([p, d]) => `${p.name || '(no name)'} ${p.ref || ''} [${p.d !== undefined ? `piste ${p.id}, colour ${p.d}` : `lift ${p.id}`}] ${Math.round(d)} m`).join('; ') || 'nothing within 60 m'; };
let n = 0;
for (const [, x] of text.matchAll(/#r=([\w-]+)/g)) {
  const r = read(x); n++; if (!r) { console.log(`${n}. cannot be read`); continue; }
  const { way, ...rest } = r; console.log(`${n}.`, JSON.stringify(Object.fromEntries(Object.entries(rest).filter(([, v]) => v))));
  if (r.at) console.log('   it stands at:', near(r.at)); if (r.here) console.log('   reported from:', near(r.here));
  for (const l of way) { console.log('   way begins at:', near(l[0])); console.log('   way ends at:  ', near(l[l.length - 1])); console.log('  ', JSON.stringify({ type: 'LineString', coordinates: l })); }
}
console.log(n, n === 1 ? 'report' : 'reports');
