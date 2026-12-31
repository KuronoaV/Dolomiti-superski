// The forecast is read right, asked for a fixed point of the area only, and every camera of the list can be opened.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { net } from './helpers.js';
import { metres } from '../docs/js/net.js';
import { AREAS } from '../docs/js/tour.js';

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { parse } = await import('../docs/js/forecast.js'), { POINTS, url } = await import('../docs/js/forecast.js');
const cams = JSON.parse(readFileSync(new URL('../docs/data/webcams.json', import.meta.url)));
const at = Date.parse('2026-12-31T11:00:00Z'), iso = (h) => new Date(at + h * 3600e3).toISOString();
/** by the hour for 60 hours, then every six hours */
function met(f) {
  const list = []; for (let h = 0; h < 220; h += h < 61 ? 1 : 6) { const x = f(h), six = [0, 1, 2, 3, 4, 5].map((i) => f(h + i)); list.push({ time: iso(h), data: { instant: { details: { air_temperature: x.c, wind_speed: x.w ?? 2, wind_from_direction: 200 } }, ...(h < 61 && { next_1_hours: { summary: { symbol_code: x.s }, details: { precipitation_amount: x.mm ?? 0 } } }), next_6_hours: { summary: { symbol_code: six[2].s }, details: { precipitation_amount: six.reduce((q, y) => q + (y.mm ?? 0), 0) } } } }); }
  return { properties: { meta: { updated_at: iso(-0.5) }, timeseries: list } };
}
test('each area has its own point, at a station of that area and at its height, with four decimals at most', () => {
  assert.deepEqual(Object.keys(POINTS).sort(), [...AREAS].sort());
  for (const [a, [lon, lat, z]] of Object.entries(POINTS)) { const near = net.lifts.filter((l) => l.area === a).flatMap((l) => [net.nodes[l.a], net.nodes[l.b]]).map((n) => [metres(lon, lat, n.lon, n.lat), n.ele]).sort((x, y) => x[0] - y[0])[0]; assert.ok(near[0] < 60 && Math.abs(near[1] - z) < 5, `${a}: ${Math.round(near[0])} m away, ${near[1]} m high`); assert.match(url(a), /^https:\/\/api\.met\.no\/weatherapi\/locationforecast\/2\.0\/compact\?altitude=\d{4}&lat=46\.\d{1,4}&lon=1[12]\.\d{1,4}$/); }
});
test('hours and days: temperatures while people ski, snow in centimetres, rain only when it is warm, no drop counted twice', () => {
  const x = parse(met((h) => ({ c: h < 13 ? -4.4 : -9.6, w: h === 26 ? 13.2 : 3, s: h < 9 ? 'snow' : 'partlycloudy_day', mm: h < 9 ? 1.2 : 0 })));
  assert.equal(x.at, at - 1800e3); assert.equal(x.hours.length, 61); assert.deepEqual(x.hours[0], [at, -4, 3, 200, 'snow', 1.2]);
  const [a, b, c] = x.days; assert.deepEqual([a.d, b.d, c.d], ['2026-12-31', '2027-01-01', '2027-01-02']); assert.equal(a.snow, 11); assert.equal(a.rain, 0); assert.deepEqual([a.lo, a.hi], [-4, -4]); assert.equal(b.snow, 0); assert.equal(b.wind, 13.2, 'the storm at 14:00 of the next day'); assert.equal(a.wind, 3); assert.deepEqual([b.lo, b.hi], [-10, -10]);
  const even = parse(met(() => ({ c: -3, s: 'lightsnow', mm: 1 }))); for (const d of even.days.slice(1, 8)) assert.ok(Math.abs(d.snow - 24) <= 1, `${d.d}: ${d.snow}, a millimetre an hour, also where only six hours are given (their edges lie an hour beside midnight)`);
  const warm = parse(met(() => ({ c: 4, s: 'rain', mm: 0.5 }))); assert.deepEqual([warm.days[1].snow, warm.days[1].rain], [0, 12]); assert.equal(warm.days[1].sym, 'rain');
  assert.ok(x.days.every((d) => typeof d.sym === 'string' && d.lo <= d.hi && d.lo > -60)); assert.ok(x.days.length >= 8 && x.days.length <= 10);
});
test('the sign fits the height: no rain below zero, and a period is judged by its middle', () => {
  const x = parse(met(() => ({ c: -2, s: 'heavyrainshowers_day', mm: 1 }))); assert.equal(x.hours[0][4], 'heavysnowshowers_day'); assert.equal(x.days[1].sym, 'heavysnowshowers_day'); assert.equal(x.days[1].rain, 0); assert.equal(parse(met(() => ({ c: -2, s: 'lightsleetandthunder' }))).hours[3][4], 'lightsnowandthunder'); assert.equal(parse(met(() => ({ c: 3, s: 'lightsleet' }))).hours[3][4], 'lightsleet');
  // from the third day on only every six hours: 0.4 degrees in the morning, 4.5 at midday, and rain is rain
  const spring = parse(met((h) => ({ c: h % 24 < 6 ? 0.4 : 4.5, s: 'rain', mm: 1 }))), d = spring.days[5]; assert.equal(d.snow, 0, JSON.stringify(d)); assert.ok(d.rain >= 23, JSON.stringify(d));
});
test('gaps in the answer make no nonsense', () => {
  const j = met(() => ({ c: -3, s: 'cloudy' })); delete j.properties.timeseries[4].data.next_1_hours; j.properties.timeseries[5].data.instant.details.air_temperature = undefined; delete j.properties.timeseries[70].data.next_6_hours; const x = parse(j); assert.equal(x.hours.length, 59); assert.ok(x.days.every((d) => Number.isFinite(d.lo) && Number.isFinite(d.hi) && Number.isFinite(d.wind)));
  assert.throws(() => parse({})); assert.throws(() => parse({ properties: { meta: {}, timeseries: null } }));
});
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
