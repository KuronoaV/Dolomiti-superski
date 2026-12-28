// The ranking of a group and its meeting point: what is taken from a note, and in which order it is shown.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pack, readFigures, ranked, readMeet, newer, holds } from '../docs/js/board.js';
import { openRoom, notice, unseal, phoneIn, spell } from '../docs/js/relay.js';

const NOW = Math.floor(Date.now() / 1000), CODE = spell(new Uint8Array(11).fill(5)), DAY = '2026-12-28';

test('figures of the day go through a note unchanged, nonsense does not', () => {
  assert.deepEqual(readFigures(pack({ top: 20, topAt: 1, dist: 12345.6, down: 2100.4, ski: 900, lifts: 4, runs: 6 })), { top: 72, runs: 6, dist: 12346, down: 2100 });
  assert.equal(pack({ top: 0, dist: 0, down: 0, runs: 0 }), null); assert.equal(pack({}), null);
  for (const f of [null, 'x', [], [72, 6, 100], [900, 6, 100, 100], [72, -1, 100, 100], [72, '6', 100, 100], [NaN, 1, 1, 1], [0, 0, 0, 0]]) assert.equal(readFigures(f), null, JSON.stringify(f));
});
test('the best first, the same value the same place, nothing yet no place', () => {
  const r = (n, top, runs) => ({ n, f: top === null ? null : { top, runs, dist: 1, down: 1 } }), all = [r('Dora', 60, 9), r('Carla', null), r('Anna', 80, 3), r('Bruno', 60, 9)];
  assert.deepEqual(ranked(all, 'top').map((x) => [x.n, x.place]), [['Anna', 1], ['Bruno', 2], ['Dora', 2], ['Carla', null]]); assert.deepEqual(ranked(all, 'runs').map((x) => [x.n, x.place]), [['Bruno', 1], ['Dora', 1], ['Anna', 3], ['Carla', null]]);
});
test('a meeting point: a name, a place and a time, until an hour after it', () => {
  const m = readMeet({ a: NOW, n: ' Rifugio \n Comici ', p: [11.75, 46.53], t: 750, z: 2154 }, NOW); assert.deepEqual(m, { at: NOW, n: 'Rifugio Comici', p: [11.75, 46.53], t: 750, z: 2154 });
  for (const x of [null, {}, { a: NOW, n: 'x' }, { a: NOW, n: '', p: [11, 46] }, { a: NOW, n: 'x', p: [11, 146] }, { a: NOW + 9999, n: 'x', p: [11, 46] }]) assert.equal(readMeet(x, NOW), null, JSON.stringify(x));
  assert.equal(readMeet({ a: NOW, n: 'x', p: [11, 46], t: 5000 }, NOW).t, null); assert.deepEqual(readMeet({ a: NOW, x: 1 }, NOW), { x: 1, at: NOW });
  const d = { ...m, day: DAY }; assert.ok(holds(d, DAY, 600) && holds(d, DAY, 810)); assert.ok(!holds(d, DAY, 811) && !holds(d, '2026-12-29', 600) && !holds(d, DAY, 30), 'after midnight lunch is over'); assert.ok(holds({ ...d, t: null }, DAY, 30)); assert.ok(!holds({ x: 1, at: 1, day: DAY }, DAY, 600) && !holds(null, DAY, 600) && !holds(undefined, DAY, 600));
});
test('the last word about the meeting point counts, and of two in the same second every phone takes the same; the day ends at four', () => {
  const x = { at: NOW, n: 'Comici', p: [11, 46], t: 750 }, y = { at: NOW, n: 'Fodom', p: [12, 46], t: null }; assert.ok(newer(x, null) && newer({ ...x, at: NOW + 1 }, y) && !newer(x, { ...y, at: NOW + 1 })); assert.notEqual(newer(x, y), newer(y, x)); assert.ok(!newer(x, x) && !newer(x, { ...x, own: 1, by: 'A', day: DAY }));
  const night = { ...x, day: DAY, t: 60 }; assert.ok(holds(night, DAY, 1380) && holds(night, DAY, 30) && !holds(night, DAY, 125)); assert.ok(!holds({ ...x, day: DAY, t: 540 }, DAY, 1260), 'nine in the morning is over in the evening');
});
test('the longest names fit, every note has the same size, the phone behind it is known, and another day or room cannot read it', async () => {
  const room = await openRoom(CODE, 'a'.repeat(32), DAY), big = { n: '€'.repeat(16), f: [130, 300, 400000, 60000], m: { a: NOW, n: 'à'.repeat(40), p: [-111.75106, -46.53199], t: 1439, z: 2154 } };
  const e = await notice(room, big, 3600), small = await notice(room, { n: 'A' }, 3600); assert.equal(e.content.length, small.content.length); assert.equal(e.tags[0][1], room.board.room); assert.ok(e.content.length < 1000);
  const n = await unseal(room.board, e.pubkey, e.content); assert.deepEqual(n.f, big.f); assert.equal(await phoneIn(room.board, e.pubkey, n), room.id); assert.equal(await phoneIn(room.door, e.pubkey, n), null);
  const next = await openRoom(CODE, 'a'.repeat(32), '2026-12-29'); assert.notEqual(next.board.room, room.board.room); assert.equal(await unseal(next.board, e.pubkey, e.content), null); assert.equal(await unseal(room, e.pubkey, e.content), null);
  assert.equal(new Set([room.room, room.board.room, room.door.room, room.box]).size, 4);
});
