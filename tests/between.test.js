// The best place to meet: everybody gets there, within what they ski, and no other hut is clearly better.
import test from 'node:test';
import assert from 'node:assert/strict';
import { net, adj, index, find, lift, DAY } from './helpers.js';
import { between } from '../docs/js/between.js';
import { planRoute } from '../docs/js/plan.js';
import { metres } from '../docs/js/net.js';

const huts = index.filter((i) => ['hut', 'food', 'bar'].includes(i.kind) && i.name && i.near < 250), at = (name, where = 'b') => { const l = net.lifts[lift(name).id], n = net.nodes[l[where]]; return { type: 'gps', p: [n.lon, n.lat], z: n.ele }; }, P = (name, from, max = 2, wait = 0) => ({ name, from, max, wait }), opts = { date: DAY, min: 11 * 60 };
const groups = { near: [P('A', at('Ciampinoi')), P('B', at('Dantercëpies II'))], sella: [P('A', at('Ciampinoi')), P('B', at('Boè')), P('C', at('Porta', 'b').p ? at('Burz') : at('Burz'), 2, 4)], blue: [P('A', at('Ciampinoi'), 1), P('B', at('Seceda'), 3)], valley: [P('A', { type: 'gps', p: find('town', 'Corvara').p }), P('B', { type: 'gps', p: find('town', 'San Cassiano').p }), P('C', at('Pralongià'))] };
for (const [name, people] of Object.entries(groups)) test(`three huts for a group (${name}): planned for everybody, apart from each other, the best one first`, async () => {
  const t0 = performance.now(), r = await between(net, adj, people, huts, opts), ms = performance.now() - t0; assert.ok(r.ok && r.best.length === 3, JSON.stringify(r.best?.length)); assert.ok(ms < 6000, `${Math.round(ms)} ms`);
  for (const x of r.best) { assert.equal(x.each.length, people.length); assert.equal(x.last, Math.max(...x.each.map((e) => e.min))); people.forEach((p, k) => { const w = planRoute(net, adj, p.from, x.i, { ...opts, max: p.max, min: opts.min + p.wait, quiet: true }); if (w.ok) { assert.ok(Math.abs(w.arrive - opts.min - x.each[k].min) <= 1); assert.ok(w.legs.every((l) => l.k !== 'piste' || l.over || l.e.limit <= Math.max(p.max, 1) || l.len < 80)); } else assert.equal(w.reason, 'near'); }); }
  assert.ok(r.best[0].last <= r.best[1].last && r.best[1].last <= r.best[2].last); for (let i = 0; i < 3; i++) for (let j = 0; j < i; j++) assert.ok(metres(...r.best[i].i.p, ...r.best[j].i.p) >= 300);
  // every eleventh hut around, planned for all: none has everybody there much sooner
  const near = huts.filter((h) => metres(...h.p, ...r.best[0].i.p) < 5000).filter((h, i) => i % 11 === 0).slice(0, 14); for (const h of near) { let last = 0; for (const p of people) { const w = planRoute(net, adj, p.from, h, { ...opts, max: p.max, min: opts.min + p.wait, quiet: true }); last = Math.max(last, w.ok ? w.arrive - opts.min : w.reason === 'near' ? 0 : Infinity); } assert.ok(last >= r.best[0].last - 3, `${h.name}: ${Math.round(last)} min, found ${r.best[0].i.name}: ${r.best[0].last}`); }
});
test('far from the pistes or cut off: said, not guessed', async () => {
  const home = { type: 'gps', p: [12.33, 45.44] }, r = await between(net, adj, [P('A', at('Ciampinoi')), P('B', home)], huts, opts); assert.deepEqual([r.ok, r.who], [false, 'B']);
  const night = await between(net, adj, groups.sella, huts, { ...opts, min: 21 * 60 }); assert.ok(night.ok && night.best.every((x) => x.last < 60), 'no lift runs any more: only what lies below all of them');
  const top = await between(net, adj, [P('A', at('Boè')), P('B', at('Vallon'), 1)], huts, opts); assert.ok(top.ok && top.best.length > 0, 'above a harder run than one likes: down it all the same');
});
