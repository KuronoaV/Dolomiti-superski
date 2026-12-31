// The mountain bulletin is read right and with care, and every camera of the list can be opened.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { net } from './helpers.js';
import { AREAS } from '../docs/js/tour.js';
import { parse, url, SIGNS } from '../docs/js/forecast.js';
import { T } from '../docs/js/i18n.js';

const { bulletin } = createRequire(import.meta.url)('./browser/bulletin.cjs'), cams = JSON.parse(readFileSync(new URL('../docs/data/webcams.json', import.meta.url)));
test('the bulletin: two days on the mountain, the days after, and when it was written, in Rome', () => {
  const x = parse(bulletin('2026-12-31T11:00', [{ code: 'o', low: -2, high: -8, wind: 'F3', title: ' Some fresh  snow ', text: 'Five to twenty centimetres.', zero: 1500 }, { code: 'b', low: -6, high: -13, wind: 'I2', line: ['900', '500'] }]), 'en');
  assert.equal(new Date(x.at).toISOString(), '2026-12-31T10:00:00.000Z'); assert.equal(x.lang, 'en'); assert.deepEqual(x.days[0], { d: '2026-12-31', code: 'o', low: -2, high: -8, zero: 1500, line: [300, 800], wind: [5, 3], title: 'Some fresh snow', text: 'Five to twenty centimetres.' });
  assert.deepEqual([x.days[1].d, x.days[1].wind, x.days[1].line], ['2027-01-01', [null, 2], [500, 900]]); assert.deepEqual(x.later, [{ d: '2027-01-02', code: 'b' }, { d: '2027-01-03', code: 'c' }, { d: '2027-01-04', code: 'r' }, { d: '2027-01-05', code: 'e' }]);
  assert.equal(new Date(parse(bulletin('2027-04-02T11:00', [{ code: 'a', low: 1 }]), 'de').at).toISOString(), '2027-04-02T09:00:00.000Z', 'summer time'); assert.equal(url('it'), 'https://tourism.opendatahub.com/v1/Weather?language=it');
});
test('what cannot be is left out: strange numbers, unknown letters, missing days, endless texts', () => {
  for (const bad of [null, {}, { Date: 'x' }, { Date: '2026-12-31T11:00:00', Mountain: null }, { Date: '2026-12-31T11:00:00', Mountain: [{}] }, bulletin('2026-12-31T11:00', [{ code: '?', low: -2 }].map((d) => ({ ...d })))].slice(0, 5)) assert.equal(parse(bad, 'en'), null, JSON.stringify(bad));
  const j = bulletin('2026-12-31T11:00', [{ code: 'o', low: -2 }, { code: 'b', low: 4 }]); Object.assign(j.Mountain[0], { Temp3000: 99, Zerolimit: '', WindCode: 'Z9', Snowlimit: null, Title: 7, WeatherDesc: 'x'.repeat(5000) }); j.Mountain[1].Temp2000 = null; j.Forecast.push({ Date: '2027-01-09T00:00:00', WeatherCode: '!' }); const x = parse(j, 'it');
  assert.equal(x.days.length, 1, 'a day without its temperature is no day'); assert.deepEqual([x.days[0].high, x.days[0].zero, x.days[0].wind, x.days[0].line, x.days[0].title, x.days[0].text.length], [null, null, null, null, '', 700]); assert.equal(x.later.length, 4);
  j.Mountain[0].SouthCode = '?'; assert.equal(parse(j, 'it').days[0].code, 'a', 'the northern side, when the southern one is missing');
});
test('every letter of the service has a sign and words in every language', () => { for (const c of 'abcdefghijklmnopqrstuvwxyz') { assert.ok(SIGNS[c], c); for (const l of Object.keys(T)) assert.ok(T[l][`sky_${c}`]?.length > 2, `${l} ${c}`); } for (const l of Object.keys(T)) { assert.equal(T[l].wxDirs.split('|').length, 8); assert.equal(T[l].wxForce.split('|').length, 4); } });
test('where a name misleads, the lifts of a camera are those written by hand', () => {
  const names = JSON.parse(readFileSync(new URL('../scripts/webcam_names.json', import.meta.url))), own = Object.values(names).filter((n) => n.l); assert.ok(own.length > 8);
  for (const n of own) { const c = cams.find((x) => x.n === n.it); if (c) assert.deepEqual(c.l || [], n.l, n.it); } assert.ok(!cams.some((c) => /Siusi/.test(c.n) && c.l?.includes('4_365')), 'the cable car to Compatsch does not show Siusi');
});
test('every camera has a name, an area and a safe address; pictures come only from the hosts the page allows; lifts of the list exist in that area', () => {
  const page = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8'), allowed = /img-src 'self' data: blob: ([^;]+);/.exec(page)[1].split(' ').sort(), by = new Map(net.lifts.filter((l) => l.official).map((l) => [l.official, l]));
  assert.ok(cams.length > 100); assert.deepEqual([...new Set(cams.filter((c) => c.p).map((c) => new URL(c.p).origin))].sort(), allowed);
  for (const c of cams) { assert.ok(c.n.length > 2 && c.n.length < 46 && !/live|panocam|panomax|webcam/i.test(c.n), c.n); assert.ok(AREAS.includes(c.a), c.n); for (const u of [c.u, c.p].filter(Boolean)) assert.match(u, /^https:\/\/[\w.-]+(\/[^\s"'<>]*)?$/, c.n); for (const l of c.l || []) assert.equal(by.get(l)?.area, c.a, `${c.n} ${l}`); }
  for (const a of AREAS) assert.ok(cams.filter((c) => c.a === a && c.p).length >= 3, `${a}: pictures`); const seen = cams.map((c) => `${c.a} ${c.n}`); assert.equal(new Set(seen).size, seen.length, 'no name twice in one area');
});

test('an empty entry or the marks of a web page in the bulletin cost neither the other days nor the text', () => {
  const x = bulletin('2027-01-02T11:00', [{ code: 'a', low: -3 }, { code: 'o', low: -9 }]); x.Mountain.unshift(null, 'x'); x.Forecast.push(null); x.Mountain[2].WeatherDesc = 'Sonne &amp; Wind,<br />oben&nbsp;5 &lt; 6 <b>Grad</b>'; const p = parse(x, 'de');
  assert.deepEqual(p.days.map((d) => d.d), ['2027-01-02', '2027-01-03']); assert.equal(p.days[0].text, 'Sonne & Wind, oben 5 < 6 Grad'); assert.equal(p.later.length, 4);
});
