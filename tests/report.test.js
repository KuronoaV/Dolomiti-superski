// A report about a mistake: what is written is read again, short enough for a message, and a broken or hostile link does nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WHAT, pack, unpack, thin, tail, write, read } from '../docs/js/report.js';
import { metres } from '../docs/js/net.js';
import { net } from './helpers.js';
import { project } from '../docs/js/router.js';
import { dice } from './drive.js';

const run = net.pistes.filter((p) => !p.foot && p.len > 2000)[0], line = run.edges.flatMap((e) => net.edges[e].line), rnd = dice(4);
/** as a phone gives it: a point a second, some metres beside the run */
const skied = line.slice(1).flatMap((b, i) => { const a = line[i], n = Math.max(1, Math.round(metres(...a, ...b) / 9)); return Array.from({ length: n }, (_, k) => [a[0] + (b[0] - a[0]) * k / n + (rnd() - 0.5) * 3e-5, a[1] + (b[1] - a[1]) * k / n + (rnd() - 0.5) * 3e-5]); });
test('a line comes back as it was, to the metre', () => {
  for (const l of [line, skied, [[11.8, 46.5], [11.8, 46.5]], [[-0.00001, -46.5], [179.99999, 89.99999]]]) { const back = unpack(pack(l)); assert.equal(back.length, l.length); l.forEach((p, i) => assert.ok(metres(...p, ...back[i]) < 1.2)); }
});
test('thinned out it has far fewer points and stays within five metres of the way that was skied', () => {
  const t = thin(skied); assert.ok(t.length < skied.length / 2, `${t.length} of ${skied.length}`); assert.deepEqual([t[0], t.at(-1)], [skied[0], skied.at(-1)]); for (const p of skied) assert.ok(project(t, ...p).d < 5); assert.deepEqual(thin([[1, 2], [3, 4]]), [[1, 2], [3, 4]]);
  assert.ok(pack(thin(skied)).length < 1500, 'fits into a message');
});
test('the last kilometre of the way done, also across a pause', () => {
  const len = (l) => l.slice(1).reduce((s, p, i) => s + metres(...l[i], ...p), 0), all = [skied.slice(0, 60), skied.slice(60)], t = tail(all, 1000); assert.ok(Math.abs(len(t.flat()) - 1000) < 60); assert.deepEqual(t.at(-1).at(-1), skied.at(-1), 'it ends where one stands');
  assert.deepEqual(tail(all, 1e9), all); assert.deepEqual(tail([], 1000), []); assert.deepEqual(tail([[[11, 46]]], 1000), []); const two = tail([skied.slice(0, 80), skied.slice(-4)], 500); assert.equal(two.length, 2);
});
test('a report says all of it, and nothing that was not given', () => {
  const r = { what: 'colour', k: 'piste', name: 'Çiampac – Übung (9)', area: 'fassa', at: line[0], right: 3, more: '  It is black,\nnot red ✓ ', here: [11.80182, 46.47471, 7.6], way: [skied], map: '2026-12-28' }, x = read(write(r));
  assert.deepEqual({ ...x, way: x.way.length, at: x.at.slice(0, 2).map((v) => v.toFixed(4)) }, { what: 'colour', k: 'piste', name: 'Çiampac – Übung (9)', area: 'fassa', at: line[0].map((v) => v.toFixed(4)), right: 3, more: 'It is black, not red ✓', here: [11.80182, 46.47471, 8], way: 1, route: '', map: '2026-12-28' }); assert.match(write(r), /^[\w-]+$/);
  const bare = JSON.parse(Buffer.from(write({ what: 'app' }), 'base64url')); assert.deepEqual(Object.keys(bare).sort(), ['v', 'w'], 'no place, no way unless they are given'); assert.deepEqual(read(write({ what: 'app' })).here, null);
  for (const k of ['lift', 'piste']) assert.ok(WHAT[k].includes('poi'), 'a toilet that is missing beside it');
  for (const w of new Set(Object.values(WHAT).flat())) assert.equal(read(write({ what: w })).what, w);
});
test('a link that is cut off, made up or hostile is no report, or a harmless one', () => {
  const good = write({ what: 'link', way: [skied], here: [11.8, 46.5, 5] }), make = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  for (const x of ['', 'x', '%%%', good.slice(0, 50), good.slice(9), make(null), make([]), make('a'), make({ v: 2, w: 'link' }), make({ v: 1, w: 'nonsense' }), make({ v: 1, w: '__proto__' }), make({ v: 1, w: 'link', l: ['\u0001\u0002'] }), null, undefined, {}]) assert.equal(read(x), null, String(x).slice(0, 30));
  const odd = read(make({ v: 1, w: 'other', k: 'script', n: '<img src=x onerror=alert(1)>'.repeat(20), a: '../../x', at: [500, 11], x: 9, t: 'a'.repeat(5000), p: ['46', '11'], l: 'x', r: { a: 1 }, d: 'today' })); assert.deepEqual([odd.k, odd.area, odd.at, odd.right, odd.here, odd.way, odd.map], [null, null, null, null, null, [], null]); assert.equal(odd.name.length, 80); assert.equal(odd.more.length, 300);
  const long = read(make({ v: 1, w: 'link', l: Array(500).fill(pack(skied)) })); assert.ok(long === null || long.way.length <= 20);
});
