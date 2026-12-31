// Hotels and addresses, as people type or paste them. The list lies on the phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { Stays } from '../docs/js/stays.js';
import { net, pois } from './helpers.js';
import { metres } from '../docs/js/net.js';

const raw = JSON.parse(gunzipSync(readFileSync(new URL('../docs/data/stays.gz', import.meta.url)))), stays = new Stays(raw), first = (q, o) => stays.find(q, o)[0];
test('hotels and pasted addresses are found, in both languages of a street; what lies elsewhere is not', () => {
  for (const [q, name, town] of [['Hotel Dolomiti Canazei', /Hotel Dolomiti/, /Canazei/], ['Streda Meisules 100, 39048 Selva di Val Gardena BZ, Italia', /M[eë]isules 100/, /Selva/], ['Rosa Alpina', /Rosa Alpina/, /San Cassiano/], ['Corso Italia Cortina', /^Corso Italia/, /Cortina/], ['Hotel Rosa Alpina, Strada Micura de Rü, 20, 39036 San Cassiano BZ, Italia', /Rosa Alpina/, /San Cassiano/], ['meisulesstrasse wolkenstein', /Meisulesstra/, /Wolkenstein/]]) { const r = first(q); assert.ok(r, q); assert.match(r.name, name, q); assert.match(r.town, town, q); }
  for (const q of ['Via Roma 1, Milano', 'zzz', '12', 'via', '']) assert.deepEqual(stays.find(q), [], q);
});
test('a number that nobody has mapped gives the closest one, and says so', () => { const r = first('Streda Meisules, 999, 39048 Selva BZ, Italia'); assert.match(r.name, /M[eë]isules \d+/); assert.equal(r.wish, '999'); assert.equal(stays.find('Streda Meisules, 999, 39048 Selva BZ, Italia').filter((x) => /isules \d/.test(x.name)).length <= 3, true, 'not a row for every part of the street'); assert.equal(first('Meisules 100 Selva').wish, null); });
test('all of them lie near the lifts, and carry nothing but names, numbers and places', () => {
  const town = pois.find((o) => o.k === 'town' && o.n.startsWith('Canazei')); assert.ok(metres(...first('Hotel Dolomiti Canazei').p, ...town.p) < 1500); assert.deepEqual(Object.keys(raw), ['towns', 'stays', 'streets']); assert.ok(raw.stays.length > 3000 && raw.streets.length > 3500);
  for (const s of raw.streets) assert.equal(s[5].length, 2 * (s[4].split(' ').length - 1), s[0]); assert.ok(!raw.stays.some((s) => /@|https?:|\+39/.test(s.join(' ')))); for (const s of stays.stays.filter((x, i) => i % 40 === 0)) assert.ok(net.nodes.some((n) => metres(n.lon, n.lat, ...s.p) < 8100), s.name);
});
