// The sun: where it stands, and that the mountains are where the terrain says. Known times come from almanacs, not from this program.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Sun, sunAt, midnight } from '../docs/js/sun.js';
import { net, pois, find } from './helpers.js';

const raw = gunzipSync(readFileSync(new URL('../docs/data/sun.gz', import.meta.url))), buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), sun = new Sun(buf, net.edges.length);
const up = (iso, lon = 11.35, lat = 46.5) => sunAt(Date.parse(iso), lon, lat).up, near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);
test('the sun over Bolzano: highest at noon, up and down at the times of the almanac', () => {
  near(sunAt(Date.parse('2026-12-21T11:13:00Z'), 11.35, 46.5).up, 20.1, 0.15, 'winter solstice, 90 - 46.5 - 23.4'); near(sunAt(Date.parse('2026-06-21T11:16:30Z'), 11.35, 46.5).up, 66.9, 0.15, 'summer solstice'); near(sunAt(Date.parse('2027-03-20T11:22:00Z'), 11.35, 46.5).up, 43.5, 0.3, 'equinox'); near(sunAt(Date.parse('2026-12-21T11:13:00Z'), 11.35, 46.5).az, 180, 0.5, 'due south');
  const cross = (day, from, to) => { let a = from, b = to; const s = Math.sign(up(`${day}T${String(from).padStart(2, '0')}:00:00Z`)); for (let i = 0; i < 40; i++) { const m = (a + b) / 2, iso = new Date(Date.parse(`${day}T00:00:00Z`) + m * 3600e3).toISOString(); if (Math.sign(up(iso) + 0.27) === s) a = m; else b = m; } return a; }; // its upper edge
  near(cross('2026-12-21', 5, 9), 6 + 58 / 60, 0.09, 'sunrise about 7:58'); near(cross('2026-12-21', 13, 17), 15 + 28 / 60, 0.09, 'sunset about 16:28');
});
test('midnight in Rome, also on the days the clocks change', () => { for (const [d, z] of [['2026-12-28', '2026-12-27T23:00:00Z'], ['2027-04-10', '2027-04-09T22:00:00Z'], ['2027-03-28', '2027-03-27T23:00:00Z'], ['2027-03-29', '2027-03-28T22:00:00Z']]) { const m = midnight(d); if (d === '2027-03-28') assert.ok([Date.parse(z), Date.parse(z) - 3600e3].includes(m)); else assert.equal(new Date(m).toISOString().replace('.000', ''), z); } });
test('north faces stay in the shade in December, tops have the sun all day, in April nearly everything has it', () => {
  const run = (name, area) => net.pistes.filter((p) => p.name.includes(name) && p.area === area).sort((a, b) => b.len - a.len)[0], of = (p, d) => sun.ofEdges(p.edges, d, net.edges[p.edges[0]].line[0]), sum = (x) => x.reduce((s, [a, b]) => s + b - a, 0);
  assert.deepEqual(of(run('Fodoma', 'arabba'), '2026-12-28'), []); assert.ok(sum(of(run('Saslong', 'gardena'), '2026-12-28')) < 180); assert.ok(sum(of(run('La Longia', 'gardena'), '2026-12-28')) > 240); assert.ok(sum(of(run('Saslong', 'gardena'), '2027-04-10')) > 480);
  const top = find('hut', 'Rifugio Lagazuoi'), day = sun.ofPlace(top.id, '2026-12-28', top.p); assert.ok(day[0][0] <= 495 && day.at(-1)[1] >= 975, JSON.stringify(day)); assert.equal(sun.ofPlace(-1, '2026-12-28', top.p), null, 'not known: nothing is said');
  const at = (d, h) => { const s = sunAt(midnight(d) + h * 3600e3, 11.8, 46.5); let n = 0, all = 0; for (let i = 0; i < sun.start.at(-1); i += 7) { all++; if (sun.reaches(i, s)) n++; } return n / all; }, dec = [9, 12, 15].map((h) => at('2026-12-21', h)); assert.ok(dec[1] > dec[0] && dec[1] > dec[2] && dec[1] > 0.5 && dec[1] < 0.9, dec.join()); assert.ok(at('2027-04-10', 13) > 0.97); assert.equal(at('2026-12-21', 6), 0, 'night');
});
test('the file belongs to this map; another one is refused', () => { assert.ok(sun.place.size > 700); for (const id of sun.place.keys()) assert.ok(['hut', 'food', 'bar'].includes(pois[id].k)); assert.throws(() => new Sun(buf, net.edges.length + 1)); assert.throws(() => new Sun(buf.slice(0, buf.byteLength - 5), net.edges.length)); });
