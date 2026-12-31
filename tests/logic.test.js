import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { net, adj, find, index, DAY } from './helpers.js';
import { T, t, LANGS, setLang } from '../docs/js/i18n.js';
import { search, partsOf } from '../docs/js/search.js';
import { readCode, spell } from '../docs/js/relay.js';
import { rome, hm, nextDay, plannedStart } from '../docs/js/time.js';
import { Tracker } from '../docs/js/guide.js';
import { metres } from '../docs/js/net.js';
import { planRoute, planSellaronda } from '../docs/js/plan.js';
import { missedLift, passCheck, PASSES } from '../docs/js/tour.js';
import { Status, parse, url, doubtful, oldRunReport, hoursOf } from '../docs/js/status.js';
import { boardTime } from '../docs/js/router.js';

test('English, Italian and German have the same texts and placeholders', () => {
  assert.deepEqual(LANGS.map(([l]) => l), Object.keys(T));
  const holes = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join();
  for (const k of Object.keys(T.en)) for (const l of ['it', 'de']) { assert.ok(T[l][k]?.length, `${l} ${k}`); assert.equal(holes(T[l][k]), holes(T.en[k]), `${l} ${k}`); assert.equal(Array.isArray(T[l][k]) ? T[l][k].length : String(T[l][k]).split('|').length, Array.isArray(T.en[k]) ? T.en[k].length : String(T.en[k]).split('|').length, `${l} ${k}`); }
  for (const { id } of PASSES) assert.ok(T.de[`over_${id}`], id);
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

// ---------------------------------------------------------------- found by testers in the night of 29 December
test('the status: what is still good stays when the source fails, the lifts count without the runs, records of something else do not', async () => {
  const old = globalThis.fetch, now = Date.now(), nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator'); Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  const rec = (n, of) => Array.from({ length: n }, (_, i) => ({ Id: `urn:x:${of}:${i}`, IsOpen: true, LastChange: new Date(now - 6e4).toISOString(), Active: true })), answer = (n, of) => ({ ok: true, json: async () => ({ Items: rec(n, of) }) });
  try {
    const s = new Status(() => {}, (by) => by.has('0')); globalThis.fetch = async (u) => { if (/slopes/.test(u)) throw new Error('x'); return answer(300, 'dss'); };
    await s.refresh(); assert.equal(s.state, 'ok'); assert.equal(s.current.by.size, 300);
    globalThis.fetch = async () => { throw new Error('x'); }; await s.refresh(true); assert.equal(s.state, 'ok'); assert.equal(s.current.by.size, 300, 'the answer of a minute ago is still good');
    const q = new Status(() => {}); await q.refresh(); assert.equal(q.state, 'silent'); let asked = 0; globalThis.fetch = async () => { asked++; throw new Error('x'); }; await q.refresh(); assert.equal(asked, 0, 'not again at once'); await q.refresh(true); assert.ok(asked > 0, 'on a tap');
    globalThis.fetch = async () => answer(300, 'dss'); const w = new Status(() => {}, () => false); await w.refresh(); assert.equal(w.current, null); assert.equal(w.state, 'stale');
  } finally { globalThis.fetch = old; if (nav) Object.defineProperty(globalThis, 'navigator', nav); else delete globalThis.navigator; }
});
test('the search understands how people write', () => {
  const first = (q) => search(index, q, { near: [11.8, 46.53] })[0];
  assert.match(first('Grödnerjoch').name, /Gardena|Grödner/); assert.equal(first('Grödnerjoch').kind, 'pass'); for (const q of ['numero 14', 'n. 14', 'nr 14', 'no 14']) assert.equal(first(q)?.ref, '14', q);
  const a = first('14 alta badia'); assert.deepEqual([a.ref, a.area], ['14', 'badia']); assert.ok(/marmolada|ciapela/i.test(first('funivia marmolada').name));
  assert.equal(first('8').ref, '8'); assert.match(first('ciampinoi').name, /Ciampinoi/);
});
test('a run mapped in several parts is one run, and scraps of a few metres are none', () => {
  const b = net.pistes.find((p) => p.name === 'Bellunese'), all = partsOf(net, b), ele = (k) => all.flatMap((p) => p.edges.map((i) => net.nodes[net.edges[i][k]].ele)); assert.ok(all.length >= 3); assert.ok(all.reduce((s, p) => s + p.len, 0) > 4500); assert.ok(Math.max(...ele('a')) > 3200 && Math.min(...ele('b')) < 2050);
  for (const p of net.pistes.filter((x) => x.name)) for (const q of partsOf(net, p)) assert.ok(q.area === p.area && q.d === p.d, p.name);
  const ends = (p) => p.edges.flatMap((i) => [net.nodes[net.edges[i].a], net.nodes[net.edges[i].b]]), beside = (p, q) => ends(p).some((a) => ends(q).some((b) => metres(a.lon, a.lat, b.lon, b.lat) < 250));
  for (const i of index.filter((x) => x.kind === 'piste' && x.len < 120)) assert.ok(!net.pistes.some((p) => p.id !== i.id && p.area === i.area && p.len > 400 && !p.freeride && !p.foot && !p.connection && i.ref && p.ref === i.ref && beside(p, net.pistes[i.id])), `${i.name} (${i.ref}) ${i.len} m`);
  assert.ok(search(index, 'Olimpia III')[0].len > 1000);
});
test('the same place twice is no journey', () => { const s = find('town', 'Selva'); assert.equal(planRoute(net, adj, s, { ...s }, { max: 2, date: DAY, min: 600 }).reason, 'same'); });
test('names go into a sentence as they are, a code is read with any separator', () => {
  assert.equal(t('youAre', { n: 'Ka$$i $&' }), 'You are Ka$$i $&'); const c = spell(new Uint8Array(11).fill(5)), [a, b, d] = c.match(/.{4}/g);
  for (const sep of ['', '-', ' ', '.', '–', '/', '_', ' · ']) assert.equal(readCode(`${a}${sep}${b}${sep}${d}`), c, sep); assert.equal(readCode(`${a}.${b}.${d.slice(0, 3)}${d[3] === '1' ? '2' : '1'}`), null, 'the last sign still finds a mistake');
});
test('what is really called that comes first; other titles find it too', () => {
  const first = (q) => search(index, q, { near: [11.8, 46.53] })[0], is = (q, kind, name) => { const i = first(q); assert.ok(i, q); assert.equal(i.kind, kind, `${q}: ${i.name}`); assert.match(i.name, name, q); };
  is('Plose 2', 'piste', /Plose 2/); is('Rolle 2', 'piste', /Rolle 2/); is('Kronplatz 2', 'lift', /Kronplatz II/); is('Plan de Corones 1', 'lift', /Plan de Corones I\b/); is('Sellajoch', 'pass', /Sella/); is('Tires', 'town', /Tires|Tiers/); is('Monte Elmo', 'peak', /Elmo|Helm/);
  is('resciesa', 'lift', /Rasch|Resci|Rasci/); is('arabba', 'town', /Arabba/); is('ciampinoi', 'lift', /Ciampinoi/); is('gran paradiso - sotsaslong', 'piste', /Gran Paradiso/); assert.ok(!search(index, 'palmschoss').some((i) => /Jochtal/.test(i.name)));
});
test('an invitation that lost its last sign is not another code', () => { let n = 0; for (let k = 0; k < 400; k++) { const c = spell(Uint8Array.from({ length: 11 }, (_, i) => (k * 7 + i * 13 + (k >> 3)) % 32)); if (readCode(`#g=${c.slice(0, 11)}`)) n++; assert.equal(readCode(`https://x.y/z/#g=${c}`), c); } assert.equal(n, 0); });
test('loading: a slow line that goes on delivering has all its time, a silent one counts as lost', async () => {
  const { createServer } = await import('node:http'), { read, loadJson } = await import('../docs/js/store.js'); let n = 0;
  const srv = createServer((q, r) => { if (q.url === '/silent') return; if (q.url === '/once' && !n++) { r.writeHead(503); r.end(); return; } if (q.url === '/once') { r.end('{"a":"è"}'); return; } r.writeHead(200, { 'content-type': 'x/y' }); r.write('ab'); if (q.url === '/stops') return; let i = 0; const go = setInterval(() => { r.write('c'); if (++i === 12) { clearInterval(go); r.end('d'); } }, 200); });
  await new Promise((ok) => srv.listen(0, ok)); const base = `http://127.0.0.1:${srv.address().port}`, real = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, ms / 20, ...a); // 20 s are one
  try {
    const { buf, type } = await read(`${base}/slow`); assert.equal(new TextDecoder().decode(buf), `ab${'c'.repeat(12)}d`); assert.equal(type, 'x/y'); // 2.4 s in all, never more than 0.2 s of silence
    await assert.rejects(read(`${base}/stops`), /slow$/); await assert.rejects(read(`${base}/silent`), /slow$/); assert.deepEqual(await loadJson(`${base}/once`), { a: 'è' }); await assert.rejects(loadJson(`${base}/silent`, 2), /slow$/);
  } finally { globalThis.setTimeout = real; srv.closeAllConnections(); srv.close(); }
});

test('German as it is spoken there: towns by the names of today, words of the app found by the search, one full stop at the end', () => {
  const town = (n) => index.find((i) => i.kind === 'town' && i.name.startsWith(n)); setLang('de');
  try {
    for (const [n, want] of [['Canazei', 'Canazei'], ['Moena', 'Moena'], ['Cavalese', 'Cavalese'], ['Pozza di Fassa', 'Pozza di Fassa'], ['Rocca Pietore', 'Rocca Pietore'], ['Sëlva', 'Wolkenstein in Gröden'], ['La Ila', 'Stern'], ['Bruneck', 'Bruneck']]) { const o = town(n).poi; assert.equal(o.nm?.de || o.nm?.it || o.n, want); }
    assert.equal(search(index, 'Kanzenei')[0].name, 'Canazei - Cianacei', 'still found by the old one'); assert.equal(t('publishedHours', { d: '28. Dez.' }), 'Liftzeiten vom 28. Dez.');
    for (const [q, kind] of [['Erste Hilfe', 'clinic'], ['Skipass kaufen', 'tickets'], ['Hütte', 'hut'], ['Essen', 'food'], ['Toiletten', 'toilets'], ['Apotheke', 'pharmacy'], ['Seilbahn', 'lift'], ['Pisten', 'piste']]) assert.equal(search(index, q, { near: [11.76, 46.55] })[0]?.kind, kind, q);
    for (const [q, name] of [['Sessellift Costoratta', 'Costoratta'], ['Gondelbahn Frara', 'Frara'], ['chairlift Costoratta', 'Costoratta'], ['cable car Lagazuoi', 'Falzarego - Lagazuoi'], ['Abfahrt Saslong', 'Saslong'], ['seggiovia Costoratta', 'Costoratta']]) assert.equal(search(index, q)[0]?.name, name, q);
  } finally { setLang('en'); }
});
