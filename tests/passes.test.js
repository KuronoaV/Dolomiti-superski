// Ski passes: the lists are sound, and directions never leave them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { net, adj, index, find, DAY } from './helpers.js';
import { planRoute, planSellaronda } from '../docs/js/plan.js';
import { tourLifts, findHomes } from '../docs/js/tour.js';
import { dice } from './drive.js';

const data = JSON.parse(readFileSync(new URL('../docs/data/passes.json', import.meta.url))), passes = data.passes;
const lifts = (p) => new Set(p.lifts);

test('every local pass is complete and points to its operator', () => {
  assert.ok(passes.length >= 12); assert.equal(new Set(passes.map((p) => p.id)).size, passes.length);
  for (const p of passes) {
    assert.ok(p.en && p.it, p.id); assert.match(p.url, /^https:\/\/[\w.-]+\//, p.id); assert.ok(p.lifts.length >= 5, p.id); assert.ok(p.pistes.length >= 10, p.id); assert.ok(p.shape.length, p.id);
    for (const i of [...p.lifts, ...(p.ask || [])]) assert.ok(net.lifts[i], `${p.id}: lift ${i}`);
    for (const i of p.pistes) assert.ok(net.pistes[i], `${p.id}: piste ${i}`);
    for (const i of p.ask || []) assert.ok(!p.lifts.includes(i), `${p.id}: ${net.lifts[i].name} is both covered and uncertain`);
  }
});

test('no local pass covers the whole Sellaronda, and the app says which lifts are missing', () => {
  for (const p of passes) for (const dir of ['cw', 'ccw']) {
    const set = lifts(p), missing = tourLifts(net, dir).filter((x) => !set.has(x.l.id)); assert.ok(missing.length, `${p.id} ${dir}`);
    const r = planSellaronda(net, adj, dir, find('town', 'Selva'), find('town', 'Selva'), { max: 2, date: DAY, min: 540, pass: set });
    assert.equal(r.ok, false); assert.equal(r.reason, 'pass'); assert.ok(r.lifts.every((i) => !set.has(i)));
  }
});

test('directions use only lifts of the chosen pass', () => {
  const rnd = dice(7); let routes = 0, refused = 0;
  for (const p of passes) {
    const set = lifts(p), own = p.lifts.map((i) => index.find((x) => x.type === 'lift' && x.id === i)).filter(Boolean), pick = () => own[Math.floor(rnd() * own.length)];
    for (let k = 0; k < 8; k++) {
      const a = pick(), b = pick(); if (a === b) continue;
      const r = planRoute(net, adj, a, b, { max: 3, date: DAY, min: 570, pass: set });
      if (!r.ok) { refused++; assert.ok(['none', 'pass', 'hours', 'closed', 'season', 'near', 'offnet'].includes(r.reason), `${p.id}: ${a.name} to ${b.name}: ${r.reason}`); if (r.reason === 'pass') assert.ok(r.lifts.length && r.lifts.every((i) => !set.has(i))); continue; }
      routes++; for (const l of r.legs) if (l.k === 'lift') assert.ok(set.has(l.l.id), `${p.id}: ${l.l.name}`);
    }
  }
  assert.ok(routes > 40, `${routes} routes, ${refused} refused`);
});

test('a place outside the pass is refused with the lifts it would need', () => {
  const p = passes.find((x) => x.id === 'gardena'), r = planRoute(net, adj, find('town', 'Selva'), find('town', 'Arabba'), { max: 2, date: DAY, min: 540, pass: lifts(p) });
  assert.equal(r.ok, false); assert.equal(r.reason, 'pass'); assert.ok(r.lifts.length);
  assert.equal(findHomes(index).length > 30, true);
});
