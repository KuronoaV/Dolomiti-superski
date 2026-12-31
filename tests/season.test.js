// The season: days with numbers only, added up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { winterOf, readDays, withDay, winters, sum } from '../docs/js/season.js';

const F = (more = {}) => ({ top: 20, dist: 30000, down: 6000, ski: 5000, lifts: 12, runs: 15, ...more });
test('a day belongs to the winter it is skied in, also in January and on a glacier in August', () => {
  for (const [d, w] of [['2026-11-28', '2026/27'], ['2026-12-31', '2026/27'], ['2027-01-01', '2026/27'], ['2027-05-02', '2026/27'], ['2027-07-31', '2026/27'], ['2027-08-01', '2027/28'], ['2099-12-01', '2099/00']]) assert.equal(winterOf(d), w, d);
});
test('a day is added once, the fuller record of it stays, and a few metres make none', () => {
  let x = withDay({}, '2026-12-30', F()); assert.deepEqual(Object.keys(x), ['2026-12-30']); assert.deepEqual(x['2026-12-30'], F());
  assert.equal(withDay(x, '2026-12-30', F({ dist: 29000 })), x, 'the emptier one changes nothing'); assert.equal(withDay(x, '2026-12-30', F()), x, 'nor does the same one again');
  x = withDay(x, '2026-12-30', F({ dist: 31000, runs: 16 })); assert.equal(x['2026-12-30'].runs, 16);
  for (const bad of [F({ dist: 299 }), F({ dist: NaN }), F({ top: -1 }), null, undefined, { dist: 9999 }]) assert.equal(withDay(x, '2026-12-31', bad), x);
  const y = withDay(x, '2026-12-31', { ...F(), date: '2026-12-31', topAt: 5, rode: 1, part: 2, partAt: 3, p: [11.8, 46.5] }); assert.deepEqual(Object.keys(y['2026-12-31']).sort(), ['dist', 'down', 'lifts', 'runs', 'ski', 'top'], 'numbers of the day and nothing else');
});
test('what was kept is read with care', () => {
  assert.deepEqual(readDays(null), {}); assert.deepEqual(readDays('x'), {}); assert.deepEqual(readDays([1, 2]), {});
  assert.deepEqual(Object.keys(readDays({ '2026-12-30': F(), tomorrow: F(), '2026-12-31': { top: 1 }, '2027-01-01': F({ runs: '3' }), '2027-01-02': F({ extra: [1] }) })), ['2026-12-30', '2027-01-02']); assert.deepEqual(readDays({ '2027-01-02': F({ extra: [1] }) })['2027-01-02'], F());
});
test('the days of one winter add up, the newest first; the top speed is the highest of them', () => {
  const days = { '2026-02-01': F({ top: 40 }), '2027-01-03': F({ top: 25 }), '2026-12-30': F({ runs: 5 }), '2026-12-31': F({ dist: 10500 }) };
  assert.deepEqual(winters(days), ['2026/27', '2025/26']); const x = sum(days, '2026/27');
  assert.deepEqual(x.list.map(([d]) => d), ['2027-01-03', '2026-12-31', '2026-12-30']); assert.equal(x.days, 3); assert.equal(x.top, 25); assert.equal(x.dist, 70500); assert.equal(x.runs, 35); assert.equal(x.lifts, 36);
  assert.deepEqual({ ...sum(days, '2030/31') }, { list: [], days: 0, top: 0, dist: 0, down: 0, ski: 0, lifts: 0, runs: 0 });
});
