import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { net, raw, pois, index } from './helpers.js';
import { metres } from '../docs/js/net.js';
import { tourLifts, ORDER, HOMES, AREAS, PASSES, findHomes, endsFor } from '../docs/js/tour.js';
import { liftWindow } from '../docs/js/router.js';
import { search, fold } from '../docs/js/search.js';

test('network is complete and consistent', () => {
  assert.ok(net.lifts.length > 200 && net.pistes.length > 600 && net.edges.length > 1000);
  for (const e of net.edges) {
    const a = net.nodes[e.a], b = net.nodes[e.b], l = e.line;
    assert.ok(metres(...l[0], a.lon, a.lat) < 3 && metres(...l[l.length - 1], b.lon, b.lat) < 3, `edge ${e.id} does not end at its nodes`);
  }
  for (const l of net.lifts) assert.ok(l.len > 0 && l.min > 0, l.name);
  for (const w of net.links) {
    assert.ok(w.len <= ({ walk: 110, 'slope area': 260 }[w.why] || 80), `link of ${w.len} m (${w.why})`);
    if (w.why === 'slope area') assert.ok(w.limit >= 1 && net.nodes[w.a].ele >= net.nodes[w.b].ele - 3, 'skiing across a slope is downhill and has a difficulty');
  }
  for (const e of net.edges) if (!e.both && !e.foot && !e.freeride && !e.unsure) assert.ok(e.up <= Math.max(12, e.len * 0.12), `piste ${net.pistes[e.piste].name} climbs ${e.up} m`);
});

test('all twelve areas have their lifts, pistes, places and official records', () => {
  assert.equal(AREAS.length, 12);
  // lifts and kilometres of piste the official site gives per area, rounded down generously: a guard against losing data
  for (const a of AREAS) {
    const lifts = net.lifts.filter((l) => l.area === a && l.type !== 'magic_carpet');
    assert.ok(lifts.length >= 15, `${a}: ${lifts.length} lifts`);
    assert.ok(lifts.filter((l) => l.official).length / lifts.length > 0.9, `${a}: official records`);
    assert.ok(lifts.filter((l) => l.hours.length).length / lifts.length > 0.6, `${a}: hours`);
    assert.ok(net.pistes.filter((p) => p.area === a && p.d && !p.freeride).reduce((s, p) => s + p.len, 0) > 35000, `${a}: pistes`);
    assert.ok(pois.filter((p) => p.a === a && (p.k === 'hut' || p.k === 'food')).length >= 10, `${a}: huts and restaurants`);
  }
  for (const l of net.lifts) assert.ok(AREAS.includes(l.area) && l.rid, l.name);
  for (const k of ['toilets', 'aed', 'clinic', 'bar', 'food', 'town']) assert.ok(pois.some((p) => p.k === k), k);
});

test('lifts run uphill, and only lifts mapped as two-way run down', () => {
  for (const l of net.lifts) if (!l.two && l.type !== 'magic_carpet') assert.ok(net.nodes[l.b].ele - net.nodes[l.a].ele > -25, `${l.name} ${net.nodes[l.a].ele} -> ${net.nodes[l.b].ele}`);
  for (const n of ['Borest', 'Arabba Fly', 'Pradüc']) { const l = net.lifts.find((x) => x.name.startsWith(n)); assert.ok(l.two && l.across && !l.ask, `${n}: runs both ways, nobody has to ask`); }
  for (const l of net.lifts) if (l.guess || (l.two && l.type === 'chair_lift' && Math.abs(l.dz) > 40)) assert.ok(l.ask, `${l.name}: riding down is for the staff to allow`);
});

test('the colour is the one of the official record, or harder where the operator prints a piece harder', () => {
  for (const p of net.pistes) { assert.equal(p.d, p.dOfficial || p.dOsm, 'the colour of the official record'); if (p.official === '5_182269') assert.equal(p.d, 2, 'red in the official app, blue in OpenStreetMap'); if (p.official === '4_216141') assert.equal(p.d, 3, 'blue in the official app, but 39 % steep and black in OpenStreetMap'); if (p.name === 'Rutort') assert.equal(p.d, 2, 'blue in the record, red on the printed map'); }
  for (const e of net.edges) { const p = net.pistes[e.piste]; assert.ok(e.limit >= p.d, p.name); }
});

test('runs that valley sites and the official list grade harder than the map', () => {
  const run = (n, ref, area) => net.pistes.filter((p) => p.name === n && p.ref === ref && p.area === area);
  for (const [n, ref, area, d] of [['Pre da Peres', '32', 'kronplatz', 3], ['Arena Pre da Peres', '32R', 'kronplatz', 3], ['Kreuzberg', '1', 'dreizinnen', 2], ['Porzen variante', '5b', 'dreizinnen', 2]]) {
    const ps = run(n, ref, area); assert.ok(ps.length, `${n} ${ref}`); for (const p of ps) assert.ok(p.d >= d, `${n} ${ref}: ${p.d}`);
  }
});

test('official numbers and names, and pieces that the operator prints black', () => {
  const run = (off) => net.pistes.find((p) => p.official === off); for (const [off, ref, name, old] of [['8_184945', '47', 'Le Fassane', '12'], ['8_184947', '48', 'Castelir', '16'], ['3_1764579938', '17A', 'Pre dai Corf - Gran Risa'], ['7_183132', 'I', 'Skiweg Unesco'], ['4_216143', '83', 'Strega 2', '80']]) { const p = run(off); assert.deepEqual([p.ref, p.name], [ref, name]); if (old) assert.equal(p.otherRef, old, 'the number of other maps is still found'); }
  // Palafavera: 31 is black from Col di Dof down to the drag lift; the record has one red for all of it
  assert.deepEqual(net.pistes.filter((p) => p.name === '2000' && p.ref === '31').map((p) => p.d).sort(), [2, 3]);
  const ried = net.pistes.filter((p) => p.name === 'Ried' && p.ref === '16').map((p) => p.d); // the long red run and the black piece at its foot
  assert.deepEqual([...new Set(ried)].sort(), [2, 3]);
});

test('lifts and runs carry their own official record', () => {
  const l = (n) => net.lifts.find((x) => x.name === n), at = (x) => liftWindow(x, '2026-12-28').to;
  assert.equal(l('Rotwand / Croda Rossa').official, '7_551'); assert.equal(l('Rotwandwiesen').official, '7_552'); assert.equal(at(l('Rotwandwiesen')), 16 * 60 + 15);
  assert.equal(at(l('Col Drusciè - Ra Valles')), 15 * 60 + 30, 'the earlier of two published closing times');
  const linked = net.pistes.filter((p) => p.official && !p.freeride);
  assert.ok(linked.length > 750 && new Set(linked.map((p) => p.official)).size > 700, String(linked.length));
  assert.ok(linked.every((p) => !p.official.startsWith('0_')), 'withdrawn record');
  // the number stands on its own, not inside the name
  for (const p of net.pistes) assert.ok(!/^\d{1,3}[a-z]?\s*[-:]?\s+(?!Torri|Zinnen|Cime)\p{L}/iu.test(p.name), `${p.name} / ${p.ref}`);
});

test('both Sellaronda routes have every lift of the official map', () => {
  assert.equal(tourLifts(net, 'cw').length, ORDER.cw.length); assert.equal(ORDER.cw.length, 16);
  assert.equal(tourLifts(net, 'ccw').length, ORDER.ccw.length); assert.equal(ORDER.ccw.length, 18);
  for (const d of ['cw', 'ccw']) for (const { l, rev } of tourLifts(net, d)) if (rev) assert.ok(l.two, `${l.name} ridden down`);
  for (const d of ['cw', 'ccw']) for (const i of raw.sella[d].edges) assert.ok(net.edges[i].limit <= 2, `black piste on ${d}: ${net.pistes[net.edges[i].piste].name}`);
});

test('hours are plausible or unknown', () => {
  for (const l of net.lifts) for (const [a, b, from, to] of l.hours) {
    assert.match(a, /^\d{4}-\d\d-\d\d$/); assert.ok(a <= b); assert.match(from, /^\d\d:\d\d$/); assert.ok(from < to, l.name); assert.ok(from >= '07:00' && to <= '23:59', `${l.name} ${from}-${to}`);
  }
  const p = net.lifts.find((l) => l.ref === '3' && l.name === 'Portados');
  assert.equal(liftWindow(p, '2026-12-28').to, 16 * 60);
});

test('every home town is found by name and can be reached', () => {
  const h = findHomes(index);
  assert.deepEqual(h.map((x) => x.n), AREAS.flatMap((a) => HOMES[a]));
  for (const x of h) assert.ok(endsFor(net, x.i).length, x.n);
  assert.equal(PASSES.length, 4);
});

test('search: accents, languages, numbers, kinds', () => {
  const top = (q, o) => search(index, q, o)[0];
  assert.equal(top('boe', { kinds: ['lift'] }).name, 'Boè');
  assert.match(top('wolkenstein').name, /Selva/);
  assert.match(top('selva').name, /Selva/); assert.equal(top('selva').kind, 'town'); assert.equal(top('selva').area, 'gardena');
  for (const a of ['gardena', 'fiemme']) { const l = net.lifts.find((x) => x.name === 'Panorama' && x.area === a), n = net.nodes[l.a]; assert.equal(top('panorama', { near: [n.lon, n.lat], kinds: ['lift'] }).id, l.id); } // the closest of several with one name
  assert.equal(top('kronplatz', { kinds: ['lift'] }).area, 'kronplatz'); assert.equal(top('bruneck').kind, 'town'); assert.equal(top('cortina').kind, 'town');
  assert.equal(top('lift 34').kind, 'lift');
  assert.ok(search(index, 'pista gran risa').some((i) => i.kind === 'piste' && /Gran Risa/i.test(i.name)));
  assert.ok(search(index, 'comici', { kinds: ['hut'] }).length);
  assert.equal(search(index, 'zzzzqq').length, 0);
  for (const [q, want] of [['Sankt Ulrich', /Ortisei/], ['s cassiano', /Cassiano/], ['Pedraces', /Badia/], ['Alpe di Siusi', /Compatsch/]]) assert.match(search(index, q)[0].name, want, q); // San, St., Sankt; names people use
  for (const [q, want] of [['corvarra', /Corvara/], ['sasslong', /Saslong/], ['viel del pan', /dal Pan/], ['alpe lusia', /Lusia/], ['wolkenstien', /Selva/]]) { const r = search(index, q); assert.ok(r.like, q); assert.match(r[0].name, want, q); } // typed with cold hands
  for (const q of ['corvara', 'comici', '34', 'wc', '']) assert.ok(!search(index, q).like, q);
  const me = [11.874, 46.55]; for (const [q, k] of [['wc', 'toilets'], ['bagno', 'toilets'], ['rifugio', 'hut'], ['farmacia', 'pharmacy']]) { const r = search(index, q, { near: me }); assert.ok(r.length && r.every((i) => i.kind === k) && r[0].dist <= r[r.length - 1].dist, q); }
  const near = search(index, '', { near: [11.874, 46.55], kinds: ['toilets'] }); assert.ok(near.length && near[0].dist <= near[near.length - 1].dist);
});

test('the kind of lift is not said twice, and two languages do not look like a ride from one place to another', () => {
  for (const l of net.lifts) { assert.ok(!/^(seggiovia|cabinovia|funivia|funicolare|standseilbahn|skilift|manovia|tappeto|telemix) \S/i.test(l.name), l.name); assert.ok(!(l.names.it && l.name.endsWith(` - ${l.names.it}`)), l.name); }
  for (const p of net.pistes) assert.ok(!(p.names.it && p.name.endsWith(` - ${p.names.it}`)), p.name);
  assert.ok(net.lifts.some((l) => l.name === 'Pescul - Fertazza')); assert.ok(net.lifts.some((l) => l.name === 'Raschötz / Rasciesa')); // from one place to another stays
});

test('the closest zoom of the satellite pictures is the one the map is built with', async () => { const { PHOTO_MAX } = await import('../docs/js/store.js'); assert.equal(JSON.parse(readFileSync(new URL('../docs/data/photo/index.json', import.meta.url))).max, PHOTO_MAX); });
test('the Italian name is a real one, on its own: the app shows it as the title', () => {
  const named = [...net.lifts, ...net.pistes].filter((x) => x.names.it);
  assert.ok(named.length > 50, String(named.length));
  for (const x of named) {
    assert.ok(!/^\d|sollevamento|verbindung|talabfahrt|sexten|vierschach|kastelruth|goldknopf|hexe|attraversamento|giogo bello|\bgallo\b/i.test(x.names.it), `${x.name}: ${x.names.it}`); // no number in front, no German, no literal translation
    assert.notEqual(x.names.it, x.name);
  }
  const it = (list, name) => { const l = list.filter((x) => x.name === name); assert.ok(l.length, name); return [...new Set(l.map((x) => x.names.it))].join(); };
  for (const [name, want] of [['Seiseralmbahn', 'Siusi - Alpe di Siusi'], ['Goldknopf', "Punta d'Oro"], ['Hexe', 'Strega'], ['Drei Zinnen', 'Tre Cime'], ['Dorflift Kastelruth', 'Skilift Castelrotto'], ['Schwarzhorn 1', 'Corno Nero 1'], ['Tiers am Rosengarten - Frommeralm', 'Tires']]) assert.equal(it(net.lifts, name), want);
  for (const [name, want] of [['Raut Vierschach', 'Raut Versciaco'], ['Moos-Sexten 41c', 'Moso - Sesto'], ['Hexe - Puflatsch long', 'Strega - Puflatsch lunga'], ['Helm - Stiergarten', 'Monte Elmo - Stiergarten'], ['Lüsen', 'Luson']]) assert.equal(it(net.pistes, name), want);
  for (const n of ['Ciampinoi', 'Saslong', 'Costabella']) assert.equal(it(net.lifts, n), '', 'Ladin names stay'); assert.equal(it(net.pistes, 'Dorfabfahrt'), 'Castelrotto'); assert.ok(!net.pistes.some((p) => /^(skilift|seggiovia|cabinovia|funivia)|^connection /i.test(p.names.it || '')), 'no run is called a lift, and none has an English name');
});

test('no literal translations and careless writing in the names of lifts and runs', () => {
  for (const x of [...net.lifts, ...net.pistes]) assert.ok(!/esercizio|sollevamento|giogo bello|attraversamento|orto del toro|`|^[a-z]/.test(x.name.replace(/^d'/, "D'")), x.name);
  assert.ok(net.pistes.some((p) => p.name === 'Übungslift' && p.ref === '15' && p.area === 'dreizinnen'));
});

test('another number is named only where it is another one: 05 is 5', () => {
  const no = (s) => s.toLowerCase().replace(/^0+/, ''), other = [...net.lifts, ...net.pistes].filter((x) => x.otherRef);
  assert.ok(other.length > 15); for (const x of other) assert.notEqual(no(x.otherRef), no(x.ref), x.name);
  assert.equal(net.lifts.find((l) => l.name === 'Arabba - Monte Burz').otherRef, ''); assert.equal(search(index, '05', { near: [11.874, 46.497], kinds: ['lift'] })[0].name, 'Arabba - Monte Burz');
});

test('lifts and runs are found by their official names in Italian, German and English', () => {
  const finds = (q, kind, name) => assert.ok(search(index, q).some((i) => i.kind === kind && i.name === name), `${q}: ${name}`);
  for (const [q, name] of [['Resciesa', 'Raschötz / Rasciesa'], ['Averau', 'Alpe Potor - Nuvolao'], ['Skilift Castelrotto', 'Dorflift Kastelruth'], ['Haunold', 'Monte Baranci'], ['Orto del Toro', 'Stiergarten'], ['Seis - Seiser Alm', 'Seiseralmbahn'], ['Olimpia', 'Olympia'], ['Comici 1', 'Comici I']]) finds(q, 'lift', name);
  for (const [q, name] of [['Olimpia III', 'Olimpia 3'], ['Goldknopf 1', "Punta d'Oro 1"], ['Bear Slope', "Pista dell'Orso"], ['Steinerne Stadt', 'Città dei Sassi'], ['Re Laurino', 'Laurin II']]) finds(q, 'piste', name);
  assert.match(search(index, 'Alba di Canazei')[0].name, /^Alba/); assert.equal(search(index, 'Alba di Canazei')[0].kind, 'hamlet');
  // nothing twice: neither the name once more nor two names that are the same to the search
  for (const x of [...net.lifts, ...net.pistes]) { const own = Object.values(x.names).map(fold), raw = Object.entries(x.names); assert.equal(new Set(own).size, own.length, x.name); for (const [k, n] of raw) { assert.ok(n.trim(), x.name); if (k !== 'it') assert.notEqual(fold(n), fold(x.name), x.name); } }
});

test('a rescue station is there once, not once more without its name', () => {
  for (const o of pois.filter((x) => ['rescue', 'clinic'].includes(x.k) && !x.n)) assert.ok(!pois.some((x) => x !== o && x.k === o.k && x.s === o.s && x.n && metres(...x.p, ...o.p) < 60), `${o.k} ${o.p}`);
  assert.equal(pois.filter((o) => o.k === 'rescue' && metres(...o.p, 12.1407, 46.5309) < 100).length, 1, 'Cortina');
});

test('the first page asks for every part of the app at once, not one level after the other', () => {
  const read = (f) => readFileSync(new URL(`../docs/${f}`, import.meta.url), 'utf8'), need = new Set();
  const walk = (m) => { if (need.has(m)) return; need.add(m); for (const [, r] of read(`js/${m}`).matchAll(/^import (?:.*?from )?'\.\/([a-z0-9]+\.js)';/gm)) walk(r); };
  walk('app.js');
  assert.deepEqual([...read('index.html').matchAll(/rel="modulepreload" href="js\/([a-z0-9]+\.js)"/g)].map((m) => m[1]).sort(), [...need].sort());
});

test('runs drawn from the official register and aerial photos: marked, joined to the network, never uphill', () => {
  const own = net.pistes.filter((p) => p.traced); assert.ok(own.length >= 15, `${own.length}`);
  const arms = own.filter((p) => !p.name); assert.ok(own.filter((p) => !p.official && p.name).length <= 2, 'with a record of the operator');
  for (const p of own) {
    assert.ok(p.d >= 1 && (p.name || arms.includes(p)));
    const e = p.edges.map((i) => net.edges[i]), nodes = new Set(e.flatMap((x) => [x.a, x.b])); assert.ok(e.reduce((s, x) => s + x.up, 0) <= 15, `${p.name} climbs`);
    const joined = net.lifts.some((l) => nodes.has(l.a) || nodes.has(l.b)) || net.links.some((l) => nodes.has(l.a) !== nodes.has(l.b)) || net.edges.some((x) => x.piste !== p.id && (nodes.has(x.a) || nodes.has(x.b))); assert.ok(joined, `${p.name} is on its own`);
  }
});
test('strips that are mapped only as an area have a line: from one run down to another, on the ground of the area', () => {
  const arms = net.pistes.filter((p) => p.traced && !p.name); assert.ok(arms.length >= 7);
  for (const p of arms) { const e = p.edges.map((i) => net.edges[i]), top = e[0].a, foot = e.at(-1).b; assert.ok(net.nodes[top].ele - net.nodes[foot].ele > 8); for (const n of [top, foot]) assert.ok(net.edges.some((x) => x.piste !== p.id && (x.a === n || x.b === n)), `${p.id} ends in the open`); }
  const down = (from, to) => arms.some((p) => { const e = p.edges.map((i) => net.edges[i]), at = (n, name) => net.edges.some((x) => net.pistes[x.piste].name === name && (x.a === n || x.b === n)); return at(e[0].a, from) && at(e.at(-1).b, to); });
  for (const [a, b] of [['Diego', 'Col dei Rossi'], ['Col dei Rossi', 'Gherdecia'], ['Valbonetta', 'Malga Ces']]) assert.ok(down(a, b), `${a} - ${b}`);
});
test('passes are crossed only at the pass: not in the ski areas beyond the last ridge', () => {
  for (const p of PASSES) for (const [lon, lat] of p.line) assert.ok(lat > 46.43 && lon > 11.6, p.id);
});
