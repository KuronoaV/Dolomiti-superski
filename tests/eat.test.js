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

test('a place to eat far from every slope is of no ski area, and is still in the list', () => {
  const far = places.filter((o) => o.a === 'other'); assert.ok(far.length > 400, `${far.length}`);
  for (const o of places) assert.equal(o.a === 'other', o.d > 8000, `${o.n}: ${o.a}, ${o.d} m`);
  for (const o of pois) if (!places.includes(o)) assert.notEqual(o.a, 'other', o.n); // towns and hospitals keep the area they serve
  const guys = far.find((o) => o.n === '3 Guys'); assert.ok(guys, 'in Bolzano, not in Val di Fiemme'); assert.ok(index.some((i) => i.poi === guys && i.area === 'other')); assert.ok(T.en.s_other && T.it.s_other);
});

test('names are written like names, not in capitals', () => {
  for (const o of places) for (const n of [o.n, ...Object.values(o.nm || {})]) assert.ok(!/(?<!\p{L})\p{Lu}{4,}(?!\p{L})|\*\*|pizzaria|  /u.test(n), n);
});

test('descriptions exist in all three languages, are short and carry no contact details or prices of rooms', () => {
  let n = 0;
  for (const r of rows) {
    assert.ok(T.en[`ty_${r.t}`], r.t); for (const f of r.f || []) assert.ok(T.en[`f_${f}`], f);
    assert.equal(!!r.it, !!r.en); assert.equal(!!r.it, !!r.de, r.it); if (!r.it) continue;
    n++; for (const s of [r.it, r.en, r.de]) { assert.ok(s.length >= 40 && s.length <= (s === r.de ? 180 : 170), `${s.length}: ${s}`); assert.ok(!/@|https?:|\+39|\b0\d{3}\s?\d{4,}/.test(s), s); }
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
  // typing mistakes in the source: "19:30-16:30" is open past six in the morning after, "07:00-08:00" is no day (gourmet restaurants have such short ones)
  const min = (s) => +s.slice(0, 2) * 60 + +s.slice(3);
  for (const e of all) for (let d = 1; d <= 7; d++) {
    const on = e.h.filter(([a, b, days]) => a <= '2027-01-20' && b >= '2027-01-20' && (!days.length || days.includes(d))); if (!on.length) continue;
    assert.ok(!on.some(([, , , from, to]) => from === '00:00' && min(to) > 360 && min(to) < 1440), JSON.stringify(e.h));
    if (e.t !== 'gourmet') assert.ok(on.reduce((s, [, , , from, to]) => s + min(to) - min(from), 0) >= 120, JSON.stringify(e.h));
  }
  for (const n of ['AlpINN', 'Cafe Macchiato']) assert.equal(rows[places.find((o) => o.n === n).e].h, undefined, n);
});
