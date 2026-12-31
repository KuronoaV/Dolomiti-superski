// The best place to meet: everybody gets there, within what they ski and with the lifts of their pass, before the pistes close, and no other hut is clearly better.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { net, adj, index, find, lift, DAY } from './helpers.js';
import { between } from '../docs/js/between.js';
import { planRoute } from '../docs/js/plan.js';
import { metres } from '../docs/js/net.js';

const huts = index.filter((i) => ['hut', 'food', 'bar'].includes(i.kind) && i.name && i.near < 250), at = (name, where = 'b') => { const l = net.lifts[lift(name).id], n = net.nodes[l[where]]; return { type: 'gps', p: [n.lon, n.lat], z: n.ele }; }, spot = (lon, lat) => ({ type: 'gps', p: [lon, lat] });
const P = (name, from, max = 2, wait = 0, pass = null) => ({ name, from, max, wait, pass }), opts = { date: DAY, min: 11 * 60 }, way = (p, i, o = {}) => planRoute(net, adj, p.from, i, { ...opts, ...o, max: o.max ?? p.max, pass: p.pass, min: (o.min ?? opts.min) + p.wait, quiet: true });
const groups = { near: [P('A', at('Ciampinoi')), P('B', at('Dantercëpies II'))], sella: [P('A', at('Ciampinoi')), P('B', at('Boè')), P('C', at('Burz'), 2, 4)], blue: [P('A', at('Ciampinoi'), 1), P('B', at('Seceda'), 3)], valley: [P('A', { type: 'gps', p: find('town', 'Corvara').p }), P('B', { type: 'gps', p: find('town', 'San Cassiano').p }), P('C', at('Pralongià'))] };
for (const [name, people] of Object.entries(groups)) test(`three huts for a group (${name}): planned for everybody, apart from each other, the best one first`, async () => {
  const t0 = performance.now(), r = await between(net, adj, people, huts, opts), ms = performance.now() - t0; assert.equal(r.best.length, 3); assert.deepEqual(r.out, []); assert.ok(ms < 6000, `${Math.round(ms)} ms`);
  for (const x of r.best) { assert.equal(x.each.length, people.length); assert.equal(x.last, Math.max(...x.each.map((e) => e.min))); people.forEach((p, k) => { const max = x.each[k].over || p.max, w = way(p, x.i, { max }); if (w.ok) { assert.ok(Math.abs(w.arrive - opts.min - x.each[k].min) <= 1); assert.ok(w.legs.every((l) => l.k !== 'piste' || l.over || l.e.limit <= max || l.len < 80)); } else assert.equal(w.reason, 'near'); }); }
  assert.ok(r.best[0].last <= r.best[1].last && r.best[1].last <= r.best[2].last); for (let i = 0; i < 3; i++) for (let j = 0; j < i; j++) assert.ok(metres(...r.best[i].i.p, ...r.best[j].i.p) >= 300);
  // every eleventh hut around, planned for all: none has everybody there much sooner
  const near = huts.filter((h) => metres(...h.p, ...r.best[0].i.p) < 5000).filter((h, i) => i % 11 === 0).slice(0, 14); for (const h of near) { let last = 0; for (const p of people) { const w = way(p, h); last = Math.max(last, w.ok ? w.arrive - opts.min : w.reason === 'near' ? 0 : Infinity); } assert.ok(last >= r.best[0].last - 3, `${h.name}: ${Math.round(last)} min, found ${r.best[0].i.name}: ${r.best[0].last}`); }
});
test('the soonest one is found, also where the first estimate had another one in front', async () => {
  const people = [P('A', spot(11.85992, 46.51026)), P('B', spot(11.8711, 46.47652))], r = await between(net, adj, people, huts, { ...opts, min: 14 * 60 + 18 }); assert.ok(r.best[0].last <= 34, `${r.best[0].i.name}: ${r.best[0].last} min`);
});
test('whoever is far away or cut off is left out and named, the others still meet', async () => {
  const home = P('Far', spot(12.33, 45.44)), alone = await between(net, adj, [P('A', at('Ciampinoi')), home], huts, opts); assert.deepEqual([alone.best, alone.out.map((x) => [x.name, x.why])], [[], [['Far', 'far']]]);
  const r = await between(net, adj, [...groups.near, home], huts, opts), two = await between(net, adj, groups.near, huts, opts); assert.deepEqual(r.best.map((x) => x.i.name), two.best.map((x) => x.i.name)); assert.deepEqual(r.out.map((x) => x.name), ['Far']);
  const top = await between(net, adj, [P('A', at('Boè')), P('B', at('Vallon'), 1)], huts, opts); assert.ok(top.best.length > 0, 'above a harder run than one likes: down it all the same');
});
test('nobody is sent over closed pistes in the evening, nor over the last pass after half past three', async () => {
  for (const min of [16 * 60 + 30, 18 * 60 + 30, 21 * 60]) { const r = await between(net, adj, groups.near, huts, { ...opts, min }); assert.deepEqual([r.shut, r.best], [true, []]); }
  for (const [min, people] of [[15 * 60 + 10, [P('A', at('Burz')), P('B', at('Ciampinoi'))]], [14 * 60 + 30, groups.sella], [15 * 60 + 50, groups.near]]) { const r = await between(net, adj, people, huts, { ...opts, min }); for (const x of r.best) { assert.ok(min + x.last <= 16 * 60 + 30, `${x.i.name} after the pistes have closed`); for (const p of people) { const w = way(p, x.i, { min }); assert.ok(!w.ok || !w.pass || w.pass.time <= 15 * 60 + 30, `${x.i.name}: ${w.pass?.name} at ${w.pass?.time}`); } } }
});
test('a harder run than somebody likes only where the group cannot meet otherwise, and it is said', async () => {
  const o = { ...opts, min: 11 * 60 + 27 }, anna = P('Anna', spot(11.71822, 46.54258), 1), r = await between(net, adj, [anna, P('Bruno', spot(11.74556, 46.55955), 3)], huts, o); assert.ok(r.best.length > 0);
  for (const x of r.best) { const e = x.each.find((y) => y.name === 'Anna'), w = way(anna, x.i, { min: o.min }); if (e.over) assert.ok(!w.ok && e.over > 1, x.i.name); else assert.ok(w.ok || w.reason === 'near', `${x.i.name}: Anna finds no way within her limit`); }
});
test('everybody rides with their own ski pass', async () => {
  const pass = new Set(JSON.parse(readFileSync(new URL('../docs/data/passes.json', import.meta.url))).passes.find((p) => p.id === 'gardena').lifts), me = P('A', at('Ciampinoi'), 2, 0, pass), r = await between(net, adj, [me, P('B', at('Burz'))], huts, opts); assert.ok(r.best.length > 0);
  for (const x of r.best) { const w = way(me, x.i); assert.ok(!w.ok || w.legs.every((l) => l.k !== 'lift' || pass.has(l.l.id))); }
});
test('a place that is closed when the last one gets there is not proposed', async () => {
  const first = await between(net, adj, groups.near, huts, opts), shut = first.best[0].i, asked = [], r = await between(net, adj, groups.near, huts, opts, { open: (i, min) => { asked.push(min); return i !== shut; } }); assert.ok(r.best.length === 3 && !r.best.some((x) => x.i === shut)); assert.ok(asked.every((m) => m >= opts.min && m < 17 * 60));
});
