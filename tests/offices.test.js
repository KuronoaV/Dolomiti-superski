// Ski pass offices: where they are, what they say, and that directions lead to them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { net, pois, index } from './helpers.js';
import { metres } from '../docs/js/net.js';
import { search, fold } from '../docs/js/search.js';
import { openSpans, openNow } from '../docs/js/time.js';

const offices = pois.map((o, id) => ({ ...o, id })).filter((o) => o.k === 'tickets');
const stations = net.lifts.flatMap((l) => [l.a, l.b]).map((n) => net.nodes[n]);

test('ski pass offices stand next to the lifts, in every area, and name their source', () => {
  assert.ok(offices.length >= 95, String(offices.length));
  for (const a of new Set(net.lifts.map((l) => l.area).filter(Boolean))) assert.ok(offices.some((o) => o.a === a), a);
  for (const o of offices) {
    const d = Math.min(...stations.map((n) => metres(...o.p, n.lon, n.lat)));
    assert.ok(d <= 420, `${o.n}: ${Math.round(d)} m from the next lift station`); // not in a town far from the lifts
    assert.match(o.o.t, /^(office|desk|machine)$/, o.n); assert.match(o.o.s || 'all', /^(all|valley|day|fassa)$/, o.n);
    assert.match(o.o.u, /^https:\/\/[^\s]+$/, o.n); assert.ok(o.nm.it && o.nm.en, o.n);
    assert.ok(!/\+\d|@/.test(JSON.stringify(o)), o.n); // no contact details
  }
  const twice = new Set(); for (const o of offices) { const k = `${o.n}|${o.p}`; assert.ok(!twice.has(k), k); twice.add(k); }
  for (const o of offices) assert.ok(!offices.some((x) => x !== o && fold(x.n) === fold(o.n) && metres(...x.p, ...o.p) < 300), `${o.n} twice`); // from two sources: one entry
});
test('opening hours are days and times of this winter, or left out', () => {
  let known = 0;
  for (const o of offices) {
    if (!o.o.h) continue; known++;
    for (const [from, to, days, open, shut] of o.o.h) {
      for (const d of [from, to]) assert.ok(d === '' || (/^\d{4}-\d\d-\d\d$/.test(d) && d >= '2026-11-01' && d <= '2027-05-31'), `${o.n} ${d}`);
      if (from && to) assert.ok(from <= to, o.n); assert.ok(days.every((d) => d >= 1 && d <= 7), o.n);
      assert.match(`${open} ${shut}`, /^([01]\d|2[0-3]):[0-5]\d ([01]\d|2[0-3]):[0-5]\d$/, o.n); assert.ok(open < shut, o.n);
    }
    assert.ok(openSpans(o.o.h, '2027-01-20').length, `${o.n} is closed on a Wednesday in January`);
  }
  assert.ok(known >= 40, String(known));
});
test('open now: lunch break, weekend, end of the season, unknown', () => {
  const h = [['2026-12-01', '2027-04-04', [1, 2, 3, 4, 5], '08:00', '12:00'], ['2026-12-01', '2027-04-04', [1, 2, 3, 4, 5], '15:00', '18:00'], ['2026-12-01', '2027-04-04', [6, 7], '08:00', '18:00']];
  assert.deepEqual(openNow(h, '2026-12-28', 9 * 60), { open: true, until: 720 }); // Monday
  assert.deepEqual(openNow(h, '2026-12-28', 12 * 60), { open: false, next: { date: '2026-12-28', min: 900 } });
  assert.deepEqual(openNow(h, '2026-12-28', 18 * 60), { open: false, next: { date: '2026-12-29', min: 480 } });
  assert.deepEqual(openNow(h, '2027-01-02', 13 * 60), { open: true, until: 1080 }); // Saturday
  assert.deepEqual(openNow(h, '2027-04-04', 19 * 60), { open: false, next: null }); assert.deepEqual(openNow(h, '2027-04-20', 600), { open: false, next: null });
  assert.equal(openNow(null, '2026-12-28', 600), null); assert.equal(openSpans([], '2026-12-28'), null);
  assert.deepEqual(openSpans([['', '', [], '08:00', '12:00'], ['', '', [1], '11:00', '16:00']], '2026-12-28'), [[480, 960]]); // two lists that overlap are one time
});
test('offices are found by the words people use, and never hide the place that was meant', () => {
  for (const q of ['skipass', 'ski pass', 'biglietteria', 'cassa skipass', 'ticket office']) { const r = search(index, q, { near: [11.874, 46.548] }); assert.ok(r.length > 5 && r.every((i) => i.kind === 'tickets'), q); assert.match(r[0].name, /Corvara/); }
  assert.match(search(index, 'skipass canazei')[0].name, /Canazei/);
  for (const q of ['corvara', 'canazei', 'alpe lusia', 'porta vescovo', 'san cassiano']) assert.notEqual(search(index, q)[0].kind, 'tickets', q);
});
