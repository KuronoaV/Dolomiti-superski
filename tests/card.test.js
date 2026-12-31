// The picture to share: only what was done on pistes and lifts is drawn, true to scale.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fit, onPistes, onSnow, around } from '../docs/js/card.js';
import { metres } from '../docs/js/net.js';
import { net, find } from './helpers.js';

const lift = net.lifts.find((l) => /Ciampinoi/i.test(l.name) && l.len > 1500), run = net.pistes.filter((p) => !p.foot && !p.freeride && p.len > 1500 && p.area === 'gardena')[0], runLine = run.edges.flatMap((e) => net.edges[e].line);
const between = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
test('the way to the hotel, a road and a jump across a valley are left out; pistes and lifts stay whole', () => {
  const town = find('town', 'Ortisei').p, far = [town[0] - 0.05, town[1] + 0.06], home = between(far, lift.line[0], 60), up = between(lift.line[0], lift.line.at(-1), 40), all = onPistes(net, [[...home, ...up]]);
  assert.ok(all.length >= 1); const kept = all.flat(); for (const p of up) assert.ok(kept.some((q) => metres(...p, ...q) < 1), 'the ride on the lift');
  assert.ok(!kept.some((q) => metres(...q, ...far) < 1500), 'the house where the day began'); assert.deepEqual(onPistes(net, [between(far, [far[0] + 0.004, far[1] + 0.002], 30)]), [], 'nothing at all of a walk in the woods');
  const skied = onPistes(net, [runLine.map(([x, y]) => [x + 0.0002, y])]); assert.equal(skied.length, 1); assert.equal(skied[0].length, runLine.length, 'fifteen metres beside the middle is still the run'); assert.deepEqual(onPistes(net, []), []);
  // a street that runs down to the station under the cable: the way begins at the station
  const long = net.lifts.filter((l) => l.len > 1500 && l.line.length === 2).find((l) => { const m = [(l.line[0][0] + l.line[1][0]) / 2, (l.line[0][1] + l.line[1][1]) / 2]; return !onSnow(net)(m); }), [A, B] = long.line, mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], own = onPistes(net, [[...between(mid, A, 60), ...between(A, B, 80)]]).flat(); assert.ok(metres(...own[0], ...A) < 100 && metres(...mid, ...A) > 700, `${Math.round(metres(...own[0], ...A))} m from the station`); assert.ok(metres(...own.at(-1), ...B) < 1);
});
test('the way fills its box, stays inside it and keeps its shape', () => {
  const box = { x: 82, y: 838, w: 916, h: 340 };
  for (const lines of [[runLine], [lift.line], [[[11.8, 46.5], [11.8, 46.5001]]], net.lifts.filter((l) => l.area === 'fassa').map((l) => l.line)]) {
    const at = fit(lines, box), all = lines.flat().map(at); for (const [x, y] of all) assert.ok(x >= box.x - 0.01 && x <= box.x + box.w + 0.01 && y >= box.y - 0.01 && y <= box.y + box.h + 0.01, `${x} ${y}`);
    const [a, b] = [lines[0][0], lines[0].at(-1)], px = Math.hypot(at(a)[0] - at(b)[0], at(a)[1] - at(b)[1]), m = metres(...a, ...b); if (m > 300) assert.ok(Math.abs(px / m / (at.scale / 111195) - 1) < 0.02, 'as long on the picture as in nature');
  }
  const north = fit([[[11.8, 46.5], [11.9, 46.6]]], box); assert.ok(north([11.8, 46.6])[1] < north([11.8, 46.5])[1], 'north is up'); assert.ok(north([11.9, 46.5])[0] > north([11.8, 46.5])[0]);
});
test('around the way stand the pistes and lifts of the place, not those of the other end of the Dolomites', () => {
  const near = around(net, [runLine]); assert.ok(near.length > 20 && near.length < (net.edges.length + net.lifts.length) / 4, String(near.length)); assert.ok(near.includes(net.edges[run.edges[0]].line)); assert.ok(!near.some((l) => metres(...l[0], ...runLine[0]) > 30000));
});
