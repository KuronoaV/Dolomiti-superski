// Places to eat: complete, honest about what is unknown, every price and award with its source.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pois, index } from './helpers.js';
import { T } from '../docs/js/i18n.js';

const eat = JSON.parse(readFileSync(new URL('../docs/data/eat.json', import.meta.url))), rows = eat.places, places = pois.filter((o) => ['hut', 'food', 'bar'].includes(o.k));
const RATED = ['mi', 'green', 'bib', 'gm', 'es', 'gr', 'sf'], KNOWN = [...RATED, 'sg', 'cg'];

test('all places to eat are on the map and can be found', () => {
  assert.ok(places.length > 2900, `${places.length} places`); assert.ok(places.filter((o) => o.d <= 250).length > 500);
  const used = new Set();
  for (const o of pois) if (o.e !== undefined) { assert.ok(rows[o.e], o.n); assert.ok(!used.has(o.e), `${o.n} shares a record`); used.add(o.e); assert.ok(o.n.trim(), 'a place without a name'); }
  assert.equal(used.size, rows.length); assert.ok(index.filter((i) => i.poi && i.poi.e !== undefined).length === rows.length);
});

test('descriptions exist in both languages, are short and carry no contact details or prices of rooms', () => {
  let n = 0;
  for (const r of rows) {
    assert.ok(T.en[`ty_${r.t}`], r.t); for (const f of r.f || []) assert.ok(T.en[`f_${f}`], f);
    assert.equal(!!r.it, !!r.en); if (!r.it) continue;
    n++; for (const s of [r.it, r.en]) { assert.ok(s.length >= 40 && s.length <= 170, `${s.length}: ${s}`); assert.ok(!/@|https?:|\+39|\b0\d{3}\s?\d{4,}/.test(s), s); }
    assert.match(r.u, /^https:\/\//);
  }
  assert.ok(n > 1000, `${n} descriptions`);
});

test('a price level always follows the rule shown in the app and names its source', () => {
  let n = 0;
  for (const r of rows) if (r.p !== undefined) {
    n++; assert.ok([1, 2, 3].includes(r.p)); assert.ok(r.ps || r.u); if (r.py) assert.ok(r.py >= 2024 && r.py <= 2027, String(r.py));
    if (r.pr) { const mid = (r.pr[0] + r.pr[1]) / 2, slack = 1.6; assert.ok(r.pr[0] <= r.pr[1]); assert.ok(r.p === 1 ? mid < 15 + slack : r.p === 2 ? mid > 15 - slack && mid < 25 + slack : mid > 25 - slack, `${r.pr} is not level ${r.p}`); }
  }
  assert.ok(n >= 90, `${n} prices`);
});

test('awards come from a known guide, with a source page; only they give the star on the map', () => {
  for (const r of rows) for (const [g, v, y, u] of r.a || []) { assert.ok(KNOWN.includes(g)); assert.match(eat.urls[u], /^https:\/\//); if (['mi', 'gm', 'gr', 'es'].includes(g)) assert.ok(v >= 1 && v <= 5); if (RATED.includes(g)) assert.ok(y >= 2026, `${g} ${y}`); }
  for (const o of pois) assert.equal(!!o.star, o.e !== undefined && !!rows[o.e].a && rows[o.e].a.some((x) => RATED.includes(x[0])), o.n);
});

test('opening dates belong to this winter and name the list they come from', () => {
  let n = 0; const day = (d) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
  for (const r of rows) if (r.s) {
    const [u, from, to, days = [], but = []] = r.s; n++; assert.equal(r.w, 'open'); assert.match(eat.urls[u], /^https:\/\//); assert.ok(day(from) && day(to) && from < to && from >= '2026-10-01' && to <= '2027-05-31', `${from} ${to}`);
    assert.ok(days.every((d) => d >= 1 && d <= 7)); assert.ok(but.every((d) => day(d) && d >= from && d <= to));
  }
  assert.ok(n >= 60, `${n} seasons`);
});

test('no link to a taken-over website', () => { assert.ok(!/baitalisasalm\.it|casino|gambling/i.test(JSON.stringify(eat))); });

test('opening hours: rows for this winter, with the year they were last looked at', () => {
  const all = eat.places.filter((e) => e.h);
  assert.ok(all.length > 300, `${all.length}`);
  for (const e of all) { assert.ok(e.hy >= 2022 && e.hy <= 2027); for (const [a, b, days, from, to] of e.h) { assert.match(a + b, /^\d{4}-\d\d-\d\d\d{4}-\d\d-\d\d$/); assert.ok(a <= b); assert.ok(days.every((d) => d >= 1 && d <= 7)); assert.match(from + to, /^\d\d:\d\d\d\d:\d\d$/); assert.ok(from < to, `${from} ${to}`); } }
});
