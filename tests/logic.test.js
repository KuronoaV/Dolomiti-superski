import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { net, adj, find, DAY } from './helpers.js';
import { T } from '../docs/js/i18n.js';
import { rome, hm, nextDay, plannedStart } from '../docs/js/time.js';
import { Tracker } from '../docs/js/guide.js';
import { metres } from '../docs/js/net.js';
import { planRoute, planSellaronda } from '../docs/js/plan.js';
import { missedLift, passCheck } from '../docs/js/tour.js';
import { parse, url, doubtful, oldRunReport, hoursOf } from '../docs/js/status.js';
import { boardTime } from '../docs/js/router.js';

test('English and Italian have the same texts and placeholders', () => {
  assert.deepEqual(Object.keys(T.it).sort(), Object.keys(T.en).sort());
  const holes = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join();
  for (const k of Object.keys(T.en)) { assert.ok(T.it[k].length, k); assert.equal(holes(T.it[k]), holes(T.en[k]), k); }
  const js = readdirSync(new URL('../docs/js/', import.meta.url)).map((f) => readFileSync(new URL(`../docs/js/${f}`, import.meta.url), 'utf8')).join('\n');
  for (const [, k] of js.matchAll(/\bt\('([\w-]+)'(?=[,)])/g)) assert.ok(T.en[k] !== undefined, `missing text: ${k}`);
});

test('time is Rome time on any phone', () => {
  assert.deepEqual(rome(new Date('2026-12-28T14:30:00Z')), { date: '2026-12-28', min: 930 });
  assert.deepEqual(rome(new Date('2027-03-28T01:30:00Z')), { date: '2027-03-28', min: 210 });
  assert.equal(hm(930), '15:30'); assert.equal(nextDay('2026-12-31'), '2027-01-01');
  assert.equal(plannedStart({ date: '2026-12-28', min: 600 }).now, true);
  assert.deepEqual(plannedStart({ date: '2026-12-31', min: 1200 }), { date: '2027-01-01', min: 540, now: false, tomorrow: true });
});

test('15:30: at the limit is caution, one minute later is late', () => {
  const r = planSellaronda(net, adj, 'cw', find('town', 'Selva'), find('town', 'Selva'), { max: 2, date: DAY, min: 540 });
  const shift = (d) => passCheck(r.legs.map((l) => ({ ...l, t0: l.t0 + d, t1: l.t1 + d }))).level, base = passCheck(r.legs).time;
  assert.equal(shift(899 - base), 'ok'); assert.equal(shift(901 - base), 'caution'); assert.equal(shift(930 - base), 'caution'); assert.equal(shift(931 - base), 'late');
});

test('running late: the first lift that would be closed is named', () => {
  const r = planSellaronda(net, adj, 'cw', find('town', 'Selva'), find('town', 'Selva'), { max: 2, date: DAY, min: 540 });
  assert.equal(missedLift(r.legs, DAY, 0, 0), null);
  const m = missedLift(r.legs, DAY, 400, 0); assert.ok(m.lift.name && m.time >= 960);
  assert.equal(missedLift(r.legs, DAY, 400, r.arrive), null);
});

test('lifts are never boarded after closing; unknown hours end at 16:00', () => {
  const l = net.lifts.find((x) => x.name === 'Portados');
  assert.equal(boardTime(l, DAY, 700), 700); assert.equal(boardTime(l, DAY, 400), 540); assert.equal(boardTime(l, DAY, 958), null); assert.equal(boardTime(l, '2026-07-01', 700), null);
  const u = net.lifts.find((x) => !x.hours.length); assert.equal(boardTime(u, DAY, 961), null); assert.equal(boardTime(u, DAY, 600), 600);
});

test('GPS progress: follows, tolerates noise and gaps, notices leaving the route', () => {
  const r = planRoute(net, adj, find('town', 'Corvara'), find('town', 'Arabba'), { max: 2, date: DAY, min: 540 });
  const pts = r.steps.flatMap((s, i) => (s.line.length > 1 ? s.line.map((p) => [i, p]) : [])), k = new Tracker(r.steps, { from: pts[0][1] });
  let noise = 0, time = Date.UTC(2026, 11, 28, 9), v, last = pts[0][1];
  for (const [i, [lon, lat]] of pts) { // only the corners of the drawn lines: long gaps between two positions
    noise = (noise * 7 + 3) % 11; time += 1000 * Math.max(1, metres(...last, lon, lat) / 7); last = [lon, lat];
    v = k.update({ lon: lon + (noise - 5) * 1.5e-5, lat: lat + (5 - noise) * 1e-5, accuracy: 12 }, time);
    assert.ok(!v.lost, `lost at step ${i}`); assert.ok(Math.abs(v.step - i) <= 1, `at ${v.step}, really ${i}`);
  }
  assert.equal(v.step, r.steps.length - 1);
  k.jump(3); const weak = k.update({ lon: 11.5, lat: 46.4, accuracy: 400 }, time += 1000); assert.ok(weak.weak && weak.step === 3);
  k.jump(3); const on = r.steps[3].line; for (let i = 0; i < 6; i++) k.update({ lon: on[0][0], lat: on[0][1], accuracy: 10 }, time += 1000);
  for (let i = 0; i < 12; i++) v = k.update({ lon: 11.6, lat: 46.4, accuracy: 10 }, time += 1000);
  assert.ok(v.lost);
});

test('reported status: old or withdrawn records are not used', () => {
  const now = Date.parse('2026-12-28T10:00:00Z'), rec = (Id, IsOpen, LastChange, Active = true) => ({ Id: `urn:odhactivitypoi:dss:lift:${Id}`, IsOpen, LastChange, Active });
  const a = parse([rec('4_1', true, '2026-12-28T08:00:00Z'), rec('4_2', false, '2026-12-27T08:00:00Z'), rec('4_3', false, '2026-11-18T08:00:00Z', false)], now);
  assert.equal(parse([rec('4_1', true, '2026-12-28T08:00:00Z'), { Id: 'urn:odhactivitypoi:dss:snowpark:4_1', IsOpen: false, LastChange: '2026-12-28T09:00:00Z', Active: true }], now).by.get('4_1').open, true); // snow parks reuse the numbers of lifts
  assert.equal(a.stale, false); assert.equal(a.by.get('4_1').open, true); assert.equal(a.by.get('4_2').open, false); assert.equal(a.by.has('4_3'), false);
  assert.equal(parse([rec('4_1', true, '2026-12-20T08:00:00Z')], now).stale, true); assert.equal(parse([], now).stale, true);
  const u = new URL(url('lifts')); assert.equal(u.host, 'tourism.opendatahub.com'); assert.ok(!/lat|lon|key|token/i.test(u.search));
});

test('the hours of the day come with the reports; last season and empty hours are not used', () => {
  const now = Date.parse('2026-12-28T10:00:00Z'), s = (Start, Stop, ...h) => ({ Start: `${Start}T00:00:00`, Stop: `${Stop}T00:00:00`, OperationScheduleTime: h.map(([a, b]) => ({ Start: `${a}:00`, End: `${b}:00` })) }), of = (...x) => hoursOf({ OperationSchedule: x }, now);
  assert.deepEqual(of(s('2026-12-04', '2027-04-04', ['08:30', '16:30'])), [['2026-12-04', '2027-04-04', '08:30', '16:30']]);
  assert.deepEqual(of(s('2025-12-04', '2026-04-07', ['08:45', '16:30']), s('2026-06-27', '2026-09-20', ['09:00', '17:00'])), []); // last winter, last summer
  assert.deepEqual(of(s('2026-12-19', '2027-03-07', ['00:00', '00:00']), s('2026-12-05', '2027-03-14')), []);
  assert.deepEqual(of(s('2027-12-04', '2027-03-29', ['08:30', '16:00'])), [['2026-12-04', '2027-03-29', '08:30', '16:00']]); // the year of the start is one too high
  assert.deepEqual(hoursOf({}, now), []);
  assert.match(url('lifts'), /OperationSchedule/); assert.doesNotMatch(url('slopes'), /OperationSchedule/);
});

test('a closure that nobody has renewed for days is a doubt, a lift that never opened stays closed', () => {
  const now = Date.parse('2026-12-28T07:00:00Z'), r = (open, d) => ({ open, changed: Date.parse(d) });
  assert.equal(doubtful(r(false, '2026-12-25T14:00:00Z'), '2026-12-03', now), true); // closed in a storm, no news for days
  assert.equal(doubtful(r(false, '2026-12-27T14:00:00Z'), '2026-12-03', now), false); // yesterday afternoon
  assert.equal(doubtful(r(false, '2026-12-04T00:05:00Z'), '2026-12-03', now), false); // never opened
  assert.equal(doubtful(r(false, '2026-12-25T14:00:00Z'), undefined, now), false); assert.equal(doubtful(r(true, '2026-12-25T14:00:00Z'), '2026-12-03', now), false); assert.equal(doubtful(null, '2026-12-03', now), false);
  // Directions use such a lift only where it saves a quarter of an hour.
  const from = find('town', 'Selva'), to = find('town', 'Corvara'), o = { max: 3, date: DAY, min: 600 }, a = planRoute(net, adj, from, to, o), used = new Set(a.legs.filter((l) => l.k === 'lift').map((l) => l.l.id)), b = planRoute(net, adj, from, to, { ...o, doubt: used }), c = planRoute(net, adj, from, to, { ...o, closed: used });
  assert.ok(b.ok && (!c.ok || b.arrive <= c.arrive + 1e-6));
});
test('a run reported closed before the season began is a doubt, one closed while it runs is closed', () => {
  const now = Date.parse('2026-12-28T09:00:00Z'), r = (open, changed) => ({ open, changed: Date.parse(changed) }), start = '2026-12-04';
  assert.equal(oldRunReport(r(false, '2026-11-24T16:23:00Z'), start, now), true); // run 4 at Arabba: the Sellaronda was open both ways
  assert.equal(oldRunReport(r(false, '2026-12-22T12:20:00Z'), start, now), false); // closed in the middle of the season
  assert.equal(oldRunReport(r(false, '2026-12-27T20:00:00Z'), '2026-12-27', now), false); // yesterday evening
  assert.equal(oldRunReport(r(true, '2026-11-24T16:23:00Z'), start, now), false); assert.equal(oldRunReport(r(false, '2026-11-24T16:23:00Z'), undefined, now), false); assert.equal(oldRunReport(null, start, now), false);
});

test('every script can be read by a browser, and every text it asks for exists', async () => {
  const fs = await import('node:fs'), { spawnSync } = await import('node:child_process'), dir = new URL('../docs/js/', import.meta.url), words = fs.readFileSync(new URL('i18n.js', dir), 'utf8');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const code = fs.readFileSync(new URL(f, dir), 'utf8'), r = spawnSync(process.execPath, ['--check', '--input-type=module'], { input: code, encoding: 'utf8' });
    assert.equal(r.status, 0, `${f}: ${r.stderr.slice(0, 300)}`);
    for (const [, key] of code.matchAll(/(?<![\w.$])t\('([A-Za-z0-9]+)'/g)) assert.ok(new RegExp(`(?<![\\w])${key}: \\[`).test(words), `${f} asks for the text "${key}"`);
  }
  // a key written twice: the second silently replaces the first
  const keys = [...words.slice(0, words.indexOf('export const')).replace(/'(?:[^'\\\n]|\\.)*'/g, "''").matchAll(/(?<![\w$'])([A-Za-z][A-Za-z0-9]*): \[/g)].map((x) => x[1]); assert.ok(keys.length > 300, `${keys.length} keys`); assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), []);
});
