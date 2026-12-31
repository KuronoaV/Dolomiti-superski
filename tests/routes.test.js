// Point-to-point routes in and between all twelve areas. Every step is checked against the raw network, independently of the router's own bookkeeping.
import test from 'node:test';
import assert from 'node:assert/strict';
import { net, adj, find, lift, DAY, index } from './helpers.js';
import { metres } from '../docs/js/net.js';
import { apart, planRoute, planSellaronda, startSets, wayHome } from '../docs/js/plan.js';
import { VALLEY, checkRoute, findRoute, liftWindow, limitOf, ridesDown, toSteps, usable } from '../docs/js/router.js';
import { busStations, crossings, doorsOf, endsFor, findHomes, reachable, runEnds, tourLifts, AREAS } from '../docs/js/tour.js';

const homes = findHomes(index), T = (n) => (homes.find((h) => h.n === n) || { i: find('town', n) }).i, L = (n, a) => find('lift', n, a), H = (n) => find('hut', n), P = (n, a) => find('piste', n, a);

/** The few level metres beside a lift that everybody can do, whatever the colour of their run. */
const flat = (e) => e.len < 80 && e.up < 5 && e.down <= 3.2;
/** Independent proof that every leg starts where the one before ended. */
function connected(r, max, what) {
  assert.ok(r.ok, `${what}: ${JSON.stringify({ reason: r.reason, needs: r.needs, detail: r.detail, at: r.at })}`);
  assert.deepEqual(checkRoute(net, r, max), [], what);
  let end = null, time = r.legs[0].t0;
  r.legs.forEach((l, i) => {
    assert.ok(l.t0 >= time - 1e-6 && l.t1 >= l.t0, `${what}: time runs backwards`); time = l.t1;
    if (l.k === 'reach') { assert.ok(i === 0 || i === r.legs.length - 1, `${what}: walk in the middle`); return; }
    const [a, b] = [l.line[0], l.line[l.line.length - 1]];
    if (end) assert.ok(metres(...end, ...a) < 3, `${what}: gap before leg ${i}`);
    end = b;
    if (l.k === 'walk') { assert.ok(l.len <= (l.why === 'slope area' ? 260 : l.why === 'walk' ? 110 : 80), `${what}: ${l.len} m between lines`); assert.ok(l.limit <= max, `${what}: open slope too hard`); return; }
    if (l.k === 'piste') {
      const e = net.edges[l.piste === undefined ? -1 : l.e.id], p = net.pistes[l.piste];
      assert.ok(e.limit <= max || flat(e), `${what}: ${p.name} too hard`); assert.ok(!p.freeride, `${what}: freeride`);
      if (!e.both) { // in the drawn direction
        const s = e.line.map((q) => metres(...q, ...a)), t = e.line.map((q) => metres(...q, ...b));
        assert.ok(s.indexOf(Math.min(...s)) <= t.indexOf(Math.min(...t)), `${what}: ${p.name} against its direction`);
      }
      if (p.d && !e.both && !p.connection) assert.ok(l.up < Math.max(15, l.len * 0.15), `${what}: ${p.name} climbs ${l.up}`);
    } else {
      const st = [l.l.a, ...l.l.mid, l.l.b].map((n) => net.nodes[n]);
      assert.ok(st.some((n) => metres(n.lon, n.lat, ...a) < 60) && st.some((n) => metres(n.lon, n.lat, ...b) < 60), `${what}: ${l.l.name} boarded away from a station`);
      if (l.rev) assert.ok(l.l.two, `${what}: ${l.l.name} is up only`);
      const w = liftWindow(l.l, r.date), at = l.t1 - l.ride;
      if (r.useHours && w.known) assert.ok(w.open && w.spans.some(([f, to]) => at >= f && at <= to), `${what}: ${l.l.name} at ${at}`);
    }
  });
  // The steps shown to the skier cover the same ground as the legs.
  const sum = (x) => x.reduce((s, y) => s + (y.k === 'reach' ? 0 : y.len), 0);
  assert.ok(Math.abs(sum(r.steps) - sum(r.legs)) < 5 + 26 * r.legs.filter((l) => l.k === 'walk').length, `${what}: steps lose distance`);
  for (const s of r.steps) if (s.k === 'piste' && !s.foot) assert.ok(s.limit >= Math.max(...s.legs.map((l) => (flat(l.e) ? 1 : l.e.limit))), `${what}: a step hides a harder piste`);
  assert.deepEqual(r.steps.flatMap((s) => s.legs).filter((l) => l.k === 'lift').map((l) => l.l.id), r.legs.filter((l) => l.k === 'lift').map((l) => l.l.id), `${what}: lift missing from the steps`);
}
/** The end of the route really is at the destination. */
function arrives(r, to, what, most = 310) {
  const line = [...r.legs].reverse().find((l) => l.line)?.line, e = line[line.length - 1];
  const targets = to.type === 'lift' ? [net.nodes[net.lifts[to.id].a]].map((n) => [n.lon, n.lat]) : to.type === 'piste' ? net.pistes[to.id].edges.map((i) => net.edges[i].line[0]) : [to.p];
  const d = Math.min(...targets.map((t) => metres(...t, ...e))), max = to.name === 'Moena' ? 2600 : to.kind === 'town' || to.kind === 'hamlet' ? 1300 : to.kind === 'tickets' ? 420 : most; // the last bit is shown as a walk
  assert.ok(d <= max, `${what}: ends ${d.toFixed()} m away`);
}

const ROUTES = [
  // Val Gardena
  ['Ortisei → Selva', T('Ortisei'), T('Selva'), 3], ['Selva → Rifugio Comici', T('Selva'), H('Comici'), 2], ['Selva → Seceda lift', T('Selva'), find('lift', 'Furnes - Seceda'), 2], ['Santa Cristina → Selva', T('Santa Cristina'), T('Selva'), 2],
  // Alta Badia
  ['San Cassiano → Corvara (blue only)', T('San Cassiano'), T('Corvara'), 1], ['Badia → Corvara', T('Badia'), T('Corvara'), 2], ['La Villa → San Cassiano', T('La Villa'), T('San Cassiano'), 2], ['Corvara → Colfosco', T('Corvara'), T('Colfosco'), 2], ['Corvara → piste Gran Risa', T('Corvara'), P('Gran Risa'), 3],
  // Arabba
  ['Arabba → Carpazza lift', T('Arabba'), find('lift', 'Carpazza'), 2], ['Arabba → Passo Pordoi lift Lezuo', T('Arabba'), find('lift', 'Lezuo'), 2], ['Corvara → Arabba', T('Corvara'), T('Arabba'), 2], ['Arabba → Corvara', T('Arabba'), T('Corvara'), 2],
  // Val di Fassa
  ['Alba → Canazei', T('Alba'), T('Canazei'), 3], ['Pozza → Ciampac lift', T('Pozza'), find('lift', 'Ciampac'), 3], ['Canazei → lift Sass Becè', T('Canazei'), find('lift', 'Sass Becè'), 2], ['Campitello → Canazei', T('Campitello'), T('Canazei'), 3],
  // between the areas
  ['Selva → Corvara', T('Selva'), T('Corvara'), 2], ['Corvara → Selva', T('Corvara'), T('Selva'), 2], ['Canazei → Arabba', T('Canazei'), T('Arabba'), 2], ['Arabba → Canazei', T('Arabba'), T('Canazei'), 3], ['Pozza → Selva', T('Pozza'), T('Selva'), 3], ['Selva → Canazei', T('Selva'), T('Canazei'), 3], ['Badia → Arabba', T('Badia'), T('Arabba'), 2], ['Ortisei → San Cassiano', T('Ortisei'), T('San Cassiano'), 3], ['San Cassiano → Canazei', T('San Cassiano'), T('Canazei'), 3], ['Colfosco → Rifugio Comici', T('Colfosco'), H('Comici'), 2], ['Alba → Colfosco', T('Alba'), T('Colfosco'), 3],
  // Kronplatz
  ['Riscone → San Vigilio', T('Riscone'), T('San Vigilio'), 3], ['San Vigilio → Riscone', T('San Vigilio'), T('Riscone'), 3], ['Perca → Piccolino', T('Perca'), T('Piccolino'), 3], ['Piccolino → Riopratino', T('Piccolino'), T('Riopratino'), 2],
  // Cortina, and over Lagazuoi to Alta Badia
  ['Cortina → Rifugio Faloria', T('Cortina'), H('Faloria'), 3], ['Cortina → 5 Torri', T('Cortina'), lift('5 Torri'), 2], ['5 Torri → Rifugio Lagazuoi', lift('5 Torri'), H('Lagazuoi'), 2], ['Passo Falzarego → Armentarola', find('hamlet', 'Passo Falzarego'), find('hamlet', 'Armentarola'), 2], ['Cortina → Corvara', T('Cortina'), T('Corvara'), 2],
  // 3 Zinnen Dolomites
  ['Versciaco → Sesto', T('Versciaco di Sotto'), T('Sesto'), 3], ['Sesto → Versciaco', T('Sesto'), T('Versciaco di Sotto'), 3],
  // Civetta
  ['Alleghe → Pecol', T('Alleghe'), T('Pecol'), 2], ['Pecol → Alleghe', T('Pecol'), T('Alleghe'), 3], ['Pescul → Palafavera', T('Pescul'), T('Palafavera'), 2], ['Alleghe → Pescul', T('Alleghe'), T('Pescul'), 2],
  // Alpe Lusia and San Pellegrino
  ['Castelir → Moena', T('Castelir'), T('Moena'), 3], ['Falcade → Col Margherita', lift('Molino - Le Buse'), lift('Col Margherita'), 3],
  // Val di Fiemme and Obereggen
  ['Obereggen → Predazzo gondola', T('Obereggen'), lift('Stalimen'), 3], ['Cavalese → Lagorai', T('Cavalese'), lift('Lagorai'), 2], ['Lagorai → Cavalese', lift('Lagorai'), T('Cavalese'), 3],
  // San Martino di Castrozza
  ['San Martino → Punta Ces', T('San Martino di Castrozza'), lift('Punta Ces'), 2], ['San Martino → Cima Tognola', T('San Martino di Castrozza'), lift('Cima Tognola'), 2],
  // Rio Pusteria and Bressanone
  ['Maranza → Valles', T('Maranza'), T('Valles'), 2], ['Valles → Maranza', T('Valles'), T('Maranza'), 1], ["Sant'Andrea → Plancios", T("Sant'Andrea"), find('town', 'Plancios'), 2],
  // Carezza, Vigo, Alpe di Siusi, Marmolada
  ['Nova Levante → Carezza', T('Nova Levante'), T('Carezza'), 2], ['Vigo → Rifugio Ciampedie', T('Vigo di Fassa'), H('Ciampedie'), 1], ['Siusi → Ortisei', T('Siusi'), T('Ortisei'), 3], ['Compatsch → Selva', T('Compatsch'), T('Selva'), 3], ['Arabba → Malga Ciapela', T('Arabba'), T('Malga Ciapela'), 2], ['Malga Ciapela → Arabba', T('Malga Ciapela'), T('Arabba'), 3],
];
test('the named routes cover every area', () => { for (const a of AREAS) assert.ok(ROUTES.some(([, f, t]) => f.area === a || t.area === a), a); assert.ok(ROUTES.length >= 50); });
const failed = [];
for (const [name, from, to, max] of ROUTES) test(`route ${name}, hardest ${['', 'blue', 'red', 'black'][max]}`, () => {
  const r = planRoute(net, adj, from, to, { max, date: DAY, min: 9 * 60 });
  if (!r.ok) failed.push(name);
  connected(r, max, name); arrives(r, to, name);
});

test('Sellaronda from four valleys, both ways', () => {
  for (const dir of ['cw', 'ccw']) for (const n of ['Selva', 'Corvara', 'Arabba', 'Canazei']) {
    const what = `${dir} from ${n}`, r = planSellaronda(net, adj, dir, T(n), T(n), { max: 2, date: DAY, min: 9 * 60 });
    connected(r, 2, what);
    const c = crossings(r.legs).map((x) => x.pass);
    assert.equal(c.length, 4, `${what}: ${c}`); assert.equal(new Set(c).size, 4);
    const order = dir === 'cw' ? ['gardena', 'campolongo', 'pordoi', 'sella'] : ['sella', 'pordoi', 'campolongo', 'gardena'];
    const at = order.indexOf(c[0]); assert.deepEqual(c, order.map((_, i) => order[(at + i) % 4]), what);
    const last = { cw: { Selva: 'sella', Corvara: 'gardena', Arabba: 'campolongo', Canazei: 'pordoi' }, ccw: { Selva: 'gardena', Corvara: 'campolongo', Arabba: 'pordoi', Canazei: 'sella' } };
    assert.equal(r.pass.pass, last[dir][n], what); assert.equal(r.pass.level, 'ok');
    assert.ok(r.ski > 20000 && r.ski < 32000, `${what}: ${r.ski} m on piste`);
    assert.ok(r.steps.length <= 65, `${what}: ${r.steps.length} steps`);
  }
});

test('a late start warns or refuses, never says ok', () => {
  let late = 0;
  for (const dir of ['cw', 'ccw']) for (const n of ['Selva', 'Corvara', 'Arabba', 'Canazei']) for (const min of [690, 720, 750, 780, 840]) {
    const r = planSellaronda(net, adj, dir, T(n), T(n), { max: 2, date: DAY, min });
    if (r.ok) { assert.equal(r.pass.level, r.pass.time > 930 ? 'late' : r.pass.time > 900 ? 'caution' : 'ok'); if (r.pass.level === 'late') late++; } else assert.ok(['tour'].includes(r.reason));
    if (min >= 780) assert.ok(!r.ok || r.pass.level !== 'ok', `${dir} ${n} at ${min}`);
  }
  assert.ok(late > 0);
});

test('only the way home: shorter than the circuit, same direction', () => {
  const full = planSellaronda(net, adj, 'cw', T('Arabba'), T('Selva'), { max: 2, date: DAY, min: 11 * 60 }), rest = planSellaronda(net, adj, 'cw', T('Arabba'), T('Selva'), { max: 2, date: DAY, min: 11 * 60, rest: true });
  connected(rest, 2, 'rest'); assert.ok(!full.ok || rest.lifts < full.lifts);
  assert.deepEqual(crossings(rest.legs).map((c) => c.pass), ['pordoi', 'sella']);
});

test('already on the way: straight home when home is near or the rest is not possible any more', () => {
  const go = (dir, a, b, min) => planSellaronda(net, adj, dir, typeof a === 'string' ? T(a) : a, T(b), { max: 2, date: DAY, min, rest: true });
  for (const [dir, a, b] of [['ccw', 'Colfosco', 'Corvara'], ['cw', 'Selva', 'Santa Cristina'], ['cw', 'Campitello', 'Canazei']]) {
    const early = go(dir, a, b, 600), late = go(dir, a, b, 840), what = `${dir} ${a} → ${b}`;
    connected(early, 2, what); assert.ok(early.straight || early.direct, `${what}: the short way is offered`); connected(early.direct || early, 2, what);
    connected(late, 2, `${what} at 14:00`); assert.ok(late.straight && !late.tour && !late.pass && late.lifts <= 3, `${what} at 14:00: ${late.lifts} lifts`);
  }
  // sitting on a lift of the ring with home in this valley
  for (const min of [812, 900]) { const r = go('cw', { type: 'gps', p: [11.76612, 46.54688] }, 'Santa Cristina', min); connected(r, 2, 'Fungeia'); assert.ok(r.straight && r.arrive < min + 90); }
  // half way round there is no short cut: the circuit goes on
  const mid = go('ccw', 'Arabba', 'Selva', 660); connected(mid, 2, 'Arabba → Selva'); assert.equal(mid.tour, 'ccw'); assert.ok(!mid.straight);
});

test('a closed lift anywhere on the ring never breaks the tour apart', () => {
  let ok = 0;
  for (const dir of ['cw', 'ccw']) for (const n of ['Selva', 'Santa Cristina', 'Corvara', 'Colfosco', 'La Villa', 'San Cassiano', 'Arabba', 'Canazei']) for (const x of tourLifts(net, dir)) {
    const r = planSellaronda(net, adj, dir, T(n), T(n), { max: 2, date: DAY, min: 540, closed: new Set([x.l.id]) }), what = `${dir} ${n} without ${x.l.name}`;
    assert.notEqual(r.reason, 'unsafe', `${what}: ${r.problems}`);
    if (r.ok) { ok++; connected(r, 2, what); assert.ok(!r.legs.some((l) => l.k === 'lift' && l.l.id === x.l.id), what); }
  }
  assert.ok(ok > 90, String(ok));
});

test('Cortina reaches the far side of Faloria, with the short climb shown as a walk', () => {
  for (const n of ['Rio Gere - Son Forca', 'Vitelli', 'Padeon']) {
    const r = planRoute(net, adj, T('Cortina'), lift(n), { max: 3, date: DAY, min: 600 }); connected(r, 3, `Cortina → ${n}`);
    assert.ok(r.steps.some((s) => s.k === 'piste' && s.foot && s.up > 10), n);
  }
});

test('the last walk is a step of its own', () => {
  let n = 0;
  for (const [a, b] of [['Selva', 'Santa Cristina'], ['Corvara', 'San Cassiano'], ['Moso', 'Sesto'], ['Corvara', 'Selva'], ['Arabba', 'Corvara']]) {
    const r = planRoute(net, adj, T(a), T(b), { max: 2, date: DAY, min: 540 }); connected(r, 2, `${a} → ${b}`);
    const line = [...r.legs].reverse().find((l) => l.line).line, d = metres(...line[line.length - 1], ...T(b).p), last = r.steps[r.steps.length - 1];
    if (d > 60) { n++; assert.equal(last.k, 'reach', `${a} → ${b} ends ${d.toFixed()} m away`); assert.ok(Math.abs(last.len - d) < 40, `${last.len} m shown, ${d.toFixed()} m real`); }
    assert.ok(Math.abs(r.walk - r.legs.reduce((s, l) => s + (l.k === 'walk' || l.k === 'reach' || (l.e && l.e.foot) ? l.len : 0), 0)) < 1);
  }
  assert.ok(n >= 3, String(n));
});

test('limits are explained, not relaxed', () => {
  const o = { date: DAY, min: 540 };
  const blue = planSellaronda(net, adj, 'cw', T('Selva'), T('Selva'), { ...o, max: 1 }); assert.equal(blue.reason, 'difficulty'); assert.equal(blue.needs, 2);
  for (const [a, b] of [['Canazei', 'Vigo di Fassa'], ['Riscone', 'Corvara'], ['Cortina', 'Sesto'], ['Obereggen', 'Moena']]) assert.equal(planRoute(net, adj, T(a), T(b), { ...o, max: 3 }).reason, 'none', `${a} → ${b}`);
  const april = planRoute(net, adj, T('Selva'), T('Corvara'), { max: 3, date: `${+DAY.slice(0, 4) + 1}-04-20`, min: 600 }); assert.equal(april.reason, 'season');
  const night = planRoute(net, adj, T('Selva'), T('Corvara'), { ...o, max: 3, min: 20 * 60 }); assert.equal(night.reason, 'hours');
  const cor = planRoute(net, adj, T('Selva'), T('Corvara'), { ...o, max: 1 }); if (!cor.ok) { assert.equal(cor.reason, 'difficulty'); assert.ok(cor.needs > 1); } else connected(cor, 1, 'blue Selva-Corvara');
  const far = planRoute(net, adj, { type: 'gps', p: [11.52, 46.64] }, T('Corvara'), { ...o, max: 3 }); assert.equal(far.ok, false);
});

test('short walks are reported as walks', () => {
  const r = planRoute(net, adj, T('Canazei'), T('Alba'), { max: 3, date: DAY, min: 540 }); assert.equal(r.reason, 'near'); assert.ok(r.distance > 300 && r.distance < 3000);
});

test('every hut, restaurant and bar beside a piste can be reached', () => {
  const o = { max: 3, date: DAY, min: 570, quiet: true }, lifts = index.filter((i) => i.type === 'lift'), none = [];
  for (const i of index.filter((x) => ['hut', 'food', 'bar'].includes(x.kind) && x.near <= 200)) {
    const near = lifts.filter((l) => metres(...l.p, ...i.p) < 12000).sort((a, b) => metres(...a.p, ...i.p) - metres(...b.p, ...i.p));
    const r = near.map((l) => () => planRoute(net, adj, l, i, o)).reduce((x, f) => (x && (x.ok || x.reason === 'near') ? x : f()), null);
    if (!r || !(r.ok || r.reason === 'near')) none.push(i.name); else if (r.ok) { connected(r, 3, i.name); arrives(r, i, i.name, doorsOf(net, adj, i).village ? 1300 : 310); }
  }
  assert.deepEqual(none, ['Ristorante Patzenfeld', 'Ostaria Daste']); // beside a run that is used only while it is reported open; in the village, below the cables of a gondola half a kilometre from its station. Beside a practice slope that nothing leads to: like the village around it
  for (const [a, b] of [['Badia', 'Heiligkreuz-Hospitz'], ['Ortisei', 'Edlweiss Hütte']]) { const x = T(a), y = index.find((i) => i.name === b); for (const [f, t] of [[x, y], [y, x]]) connected(planRoute(net, adj, f, t, o), 3, `${f.name} → ${t.name}`); } // the slope next to these is on its own
  assert.ok(planRoute(net, adj, lift('Falzarego - Lagazuoi'), index.find((i) => i.name === 'Capanna Alpina'), o).ok, 'beside a run of 7 km without a junction');
});

test('runs that are often shut are used only with a report of the day that they are open', () => {
  const only = net.pistes.filter((p) => p.onlyOpen), o = { max: 3, date: DAY, min: 570 }; assert.deepEqual(only.map((p) => p.official).sort(), ['10_1758888042', '1_215922', '1_76378592', '4_612312', '5_1772023882', '7_1764755370', '7_6839580', '9_1796044513', '9_1796044513', '9_216270', '9_2813810']);
  const to = index.find((i) => i.name === 'Ristorante Patzenfeld'), from = index.find((i) => i.type === 'lift' && i.name === 'Signaue');
  const shut = planRoute(net, adj, from, to, o); assert.equal(shut.ok, false); assert.equal(shut.reason, 'closed');
  const open = planRoute(net, adj, from, to, { ...o, openPistes: new Set(only.map((p) => p.id)) }); connected(open, 3, 'Signaue → Patzenfeld'); assert.ok(open.legs.some((l) => l.e && net.pistes[l.e.piste].onlyOpen));
});

test('runs that are only drawn are never part of a route, and links nobody checks are named in the step', () => {
  const drawn = net.pistes.filter((p) => p.drawn), bare = net.pistes.filter((p) => p.uncontrolled); assert.ok(drawn.length >= 4 && bare.length >= 5, `${drawn.length} ${bare.length}`);
  assert.ok(drawn.every((p) => p.edges.every((i) => !usable(net.edges[i]))));
});

test('from the seat of a lift nobody is sent on foot to a station far below', () => {
  const o = { max: 2, date: DAY, min: 600 };
  for (const [l, area, to] of [['Vallon', 'badia', 'Corvara'], ['Pré da Peres', 'kronplatz', 'San Vigilio']]) {
    const n = net.nodes[net.lifts.find((x) => x.name === l && x.area === area).b], r = planRoute(net, adj, { type: 'gps', p: [n.lon, n.lat], z: n.ele }, T(to), o);
    for (const x of r.ok ? r.legs.filter((y) => y.k === 'reach') : []) assert.ok(x.len < 400, `${l}: ${Math.round(x.len)} m on foot`);
    if (l === 'Vallon') assert.equal(r.reason, 'difficulty');
  }
});

test('at the valley station of the own village there is no alarm about the way home', () => {
  const l = net.lifts.find((x) => x.name === 'Ronchi - Valbona'), n = net.nodes[l.a], r = wayHome(net, adj, { type: 'gps', p: [n.lon, n.lat], z: n.ele }, T('Moena'), { max: 2, date: DAY, min: 870 });
  assert.ok(r.ok && r.near, JSON.stringify(r)); assert.equal(r.pass, null);
});

test('whoever is already on a run that is often shut is led on, also without a report', () => {
  const p = net.pistes.find((x) => x.onlyOpen && x.len > 2000), e = p.edges.map((i) => net.edges[i]).sort((a, b) => b.len - a.len)[0], q = e.line[Math.floor(e.line.length / 2)], end = net.nodes[e.b];
  const start = { kind: 'edge', e, t: 0.5, d: 0, here: true }, to = [{ kind: 'node', n: e.b, d: 0 }], ways = (o) => findRoute(net, adj, [start], to, { max: 3, ...o });
  assert.ok(q && end && ways({}).ok, p.name); assert.ok(!ways({ closedPistes: new Set([p.id]) }).ok, 'closed today');
  assert.ok(!findRoute(net, adj, [{ ...start, t: 0.01 }], to, { max: 3 }).ok, 'standing at its top');
  assert.ok(planRoute(net, adj, { type: 'gps', p: q }, find('lift', 'Signaue'), { max: 2, date: DAY, min: 660 }).ok, 'by its position');
  assert.ok(!findRoute(net, adj, [{ kind: 'node', n: e.a, d: 0 }], to, { max: 3 }).legs?.some((x) => x.k === 'piste' && x.piste === p.id), 'never sent onto it');
});

test('a village whose nearest station is a lone practice lift still reaches the ski area', () => {
  const st = busStations(net, T('Selva di Cadore')); assert.ok(st.some((x) => x.spare) && st.some((x) => !x.spare));
  const r = planRoute(net, adj, T('Selva di Cadore'), T('Alleghe'), { max: 2, date: DAY, min: 570 }); connected(r, 2, 'Selva di Cadore to Alleghe');
  connected(planRoute(net, adj, T('Alleghe'), T('Selva di Cadore'), { max: 3, date: DAY, min: 570 }), 3, 'Alleghe to Selva di Cadore');
});

test('directions lead to every ski pass office', () => {
  const o = { max: 3, date: DAY, min: 570, quiet: true }, lifts = index.filter((i) => i.type === 'lift'), none = [];
  for (const i of index.filter((x) => x.kind === 'tickets')) {
    const near = lifts.filter((l) => metres(...l.p, ...i.p) < 12000).sort((a, b) => metres(...a.p, ...i.p) - metres(...b.p, ...i.p));
    const r = near.map((l) => () => planRoute(net, adj, l, i, o)).reduce((x, f) => (x && (x.ok || x.reason === 'near') ? x : f()), null);
    if (!r || !(r.ok || r.reason === 'near')) none.push(i.name); else if (r.ok) { connected(r, 3, i.name); arrives(r, i, i.name); }
  }
  assert.deepEqual(none, []);
});

test('closed lifts and pistes are avoided', () => {
  const o = { max: 3, date: DAY, min: 540 }, a = planRoute(net, adj, T('Selva'), T('Corvara'), o);
  const shut = new Set(a.legs.filter((l) => l.k === 'lift').map((l) => l.l.id).slice(0, 2));
  const b = planRoute(net, adj, T('Selva'), T('Corvara'), { ...o, closed: shut });
  if (b.ok) { connected(b, 3, 'detour'); assert.ok(!b.legs.some((l) => l.k === 'lift' && shut.has(l.l.id))); } else assert.equal(b.reason, 'closed');
  const ps = new Set([a.legs.find((l) => l.k === 'piste' && net.pistes[l.piste].name).piste]);
  const c = planRoute(net, adj, T('Selva'), T('Corvara'), { ...o, closedPistes: ps });
  if (c.ok) { connected(c, 3, 'other piste'); assert.ok(!c.legs.some((l) => ps.has(l.piste))); } else assert.equal(c.reason, 'closed');
});

test('sweep: hundreds of random pairs never give a broken route', () => {
  const places = index.filter((i) => ['town', 'hut', 'lift', 'piste'].includes(i.kind) && (i.near ?? 0) <= 9000 && !(i.kind === 'hut' && i.near > 1200)), by = Object.groupBy(places, (i) => i.area);
  let seed = 7, ok = 0; const areas = new Set(); const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, why = {};
  for (let i = 0; i < 1500; i++) { // every other pair inside one area
    const from = by[AREAS[i % 12]], to = i % 24 < 12 ? from : places, a = from[Math.floor(rnd() * from.length)], b = to[Math.floor(rnd() * to.length)], max = 1 + Math.floor(rnd() * 3);
    if (a === b) continue;
    const r = planRoute(net, adj, a, b, { max, date: DAY, min: 540 + Math.floor(rnd() * 240) });
    if (r.ok) { ok++; areas.add(a.area); if (r.legs.length) connected(r, max, `${a.name || a.id} → ${b.name || b.id} (${max})`); } else { why[r.reason] = (why[r.reason] || 0) + 1; assert.notEqual(r.reason, 'unsafe', `${a.name} → ${b.name}: ${r.problems}`); }
  }
  assert.ok(ok > 300, `only ${ok} routes; ${JSON.stringify(why)}`); assert.equal(areas.size, 12);
});

test('from a position beside a piste, the first instruction starts there', () => {
  let n = 0;
  for (const e of net.edges.filter((x, i) => i % 23 === 0 && !x.foot && !x.freeride && x.len > 200)) {
    const m = e.line[Math.floor(e.line.length / 2)], r = planRoute(net, adj, { type: 'gps', p: m }, T('Corvara'), { max: 3, date: DAY, min: 570 });
    if (!r.ok) continue;
    n++; connected(r, 3, `edge ${e.id}`);
    const first = r.legs.find((l) => l.line); assert.ok(r.legs[0].k === 'reach' || metres(...first.line[0], ...m) < 130, `edge ${e.id}: starts ${metres(...first.line[0], ...m).toFixed()} m away`);
  }
  assert.ok(n > 10, String(n));
});

test('the first walk never leads down a rock face: from a high hut the app says that it is too far', () => {
  const huts = index.filter((i) => i.type === 'poi' && ['hut', 'food', 'bar'].includes(i.kind) && i.z > 1700 && i.near > 250); assert.ok(huts.length > 200, `${huts.length}`);
  for (const i of huts) for (const from of [i, { type: 'gps', p: i.p, z: i.z }]) for (const x of startSets(net, from).sets.flat()) if (x.kind === 'node' && x.d > 250) assert.ok(Math.abs(net.nodes[x.n].ele - i.z) <= 200, `${i.name}: ${Math.round(x.d)} m on foot from ${i.z} m to ${net.nodes[x.n].ele} m`);
  const hut = index.find((i) => /Pisciad/.test(i.name) && i.kind === 'hut'); assert.equal(planRoute(net, adj, hut, index.find((i) => i.kind === 'town' && /Colfosco/.test(i.name)), { date: DAY, min: 600 }).reason, 'far');
  assert.ok(startSets(net, { type: 'gps', p: hut.p }).sets.flat().length); // a phone that gives no height
});

const topOf = (name) => { const q = net.nodes[net.lifts.find((l) => l.name.startsWith(name)).b]; return { type: 'gps', p: [q.lon, q.lat], z: q.ele }; };
test('the way down is on skis, a lift goes down only where no piste does', () => {
  const T = (n, a) => findHomes(index).find((h) => h.n === n && (!a || h.a === a)).i, go = (from, to, max, min = 600) => { const r = planRoute(net, adj, topOf(from), T(to), { max, date: DAY, min }); connected(r, max, `${from} → ${to}`); return r; };
  for (const [from, to, max] of [['Pecol - Col dei Rossi', 'Canazei', 2], ['Canazei - Pecol', 'Canazei', 2], ['Belvedere', 'Alba', 2], ['Piz la Ila', 'La Villa', 2], ['Alba – Ciampac', 'Alba', 3], ['Malga Ciapela-Coston', 'Malga Ciapela', 2], ['Pozza - Buffaure', 'Pozza', 2]]) {
    const r = go(from, to, max); assert.equal(r.byLift, null, `${from} → ${to}`); assert.ok(!r.legs.some((l) => ridesDown(net, l)), `${from} → ${to} on skis`);
  }
  assert.deepEqual(go('Alba – Ciampac', 'Alba', 2).byLift, { why: 'harder', needs: 3 }); // the only piste is black, and the limit comes first
  assert.deepEqual(go('Campitello - Col Rodella', 'Campitello', 3).byLift, { why: 'none' }); // no piste to this village
  // Safety first: too late for the lift that the way on skis needs, but the gondola still takes people down.
  const l = net.lifts.find((x) => x.name.startsWith('Pecol - Col dei Rossi')), end = liftWindow(l, DAY).to, r = go('Canazei - Pecol', 'Canazei', 2, end - 4);
  assert.deepEqual(r.byLift, { why: 'time' }); assert.ok(r.legs.some((x) => ridesDown(net, x)));
});
test('the lifts with the name of a village belong to it', () => {
  for (const [n, lift] of [['Alba', 'Alba – Ciampac'], ['Pozza', 'Pozza - Buffaure'], ['Cortina', 'Cortina - Colfiere']]) { const l = net.lifts.find((x) => x.name === lift); assert.ok(l, lift); assert.ok(endsFor(net, findHomes(index).find((h) => h.n === n).i).some((e) => e.n === l.a), `${n}: ${lift}`); }
});
test('the ski link to Padola is not open yet: no direction leads over it', () => { assert.equal(planRoute(net, adj, T('Moso'), T('Padola'), { max: 3, date: DAY, min: 540 }).reason, 'none'); });
test('no direction leads over a run that is reported not to exist', () => { assert.ok(!net.pistes.some((p) => /Monte Pana-Saslong/.test(p.name))); });

// Mistakes found on 2026-12-28 by comparing 13,000 pairs with a second planner, written separately on the raw map data. Minutes: what the right way needs at most.
const at = (type, name, lat, lon) => index.filter((i) => i.type === type && i.name.includes(name)).sort((a, b) => metres(...a.p, lon, lat) - metres(...b.p, lon, lat))[0];
const FOUND = [
  ['a red connector does not take the black of the run beside it', T('Compatsch'), at('lift', 'Mont Sëuc', 46.5724, 11.6702), 2, 130],
  ['a run counts as reached where one joins it just below the top', at('lift', 'Corno Bianco', 46.34853, 11.4531), at('piste', 'Corno Bianco', 46.35247, 11.44794), 3, 15],
  ['the same for a long run', T('Arabba'), at('piste', 'La Vizza', 46.5165, 11.885), 3, 48],
  ['Buffaure, start of 4', T('Canazei'), at('piste', 'Baby Buffaure', 46.429, 11.72254), 2, 115],
  ['Catores, valley station', T('Selva'), at('lift', 'Catores', 46.59384, 11.72777), 2, 90], ['Catores, on to Fermeda', at('lift', 'Catores', 46.59384, 11.72777), at('lift', 'Fermeda', 46.58664, 11.74007), 2, 40],
  ['Pista del Lupo', T('Selva'), at('piste', 'Pista del Lupo', 46.55615, 11.77369), 2, 30], ['Col Raiser - Plan de Tieja', T('Santa Cristina'), at('piste', 'Plan de Tieja', 46.5655, 11.7362), 2, 48],
  ['Bruggerleite', T('Moso'), at('piste', 'Bruggerleite', 46.69146, 12.37053), 3, 15], ['Baby chairlift in Alleghe', T('Alleghe'), at('lift', 'Baby', 46.41258, 12.04453), 3, 30],
  ['a run that is also a toboggan track', at('lift', 'Heinrich', 46.68526, 12.36691), at('lift', 'Rotwand', 46.68135, 12.36489), 3, 20],
  ['the red run 11 beside the black 11a', T('Versciaco di Sotto'), at('lift', 'Helmjet', 46.697, 12.357), 2, 60], ['Crep de Mont to Pralongià', at('lift', 'Crep de Mont', 46.53604, 11.88715), at('lift', 'Pralongi', 46.5395, 11.9012), 3, 25],
  ['San Martino from the side of Ces', at('piste', 'Rekord-Coston', 46.2655, 11.7704), T('San Martino di Castrozza'), 3, 40],
];
for (const [name, from, to, max, most] of FOUND) test(`second planner: ${name}`, () => { const r = planRoute(net, adj, from, to, { max, date: DAY, min: 600 }); connected(r, max, name); arrives(r, to, name); assert.ok(r.arrive - r.depart <= most, `${Math.round(r.arrive - r.depart)} minutes`); });

// Joints that our map did not have, found on 2026-12-28 by comparing the steps with those of the operators' own app and then checked on aerial photos and heights.
const APP = [
  ['La Brancia to Roby', at('lift', 'La Brancia', 46.5534, 11.9067), at('piste', 'Roby', 46.5537, 11.9063), 2, 25], ['Pralongià valley to Crep de Mont', at('piste', 'La Baita - Pralongi', 46.5362, 11.8896), at('lift', 'Crep de Mont', 46.536, 11.8871), 2, 15],
  ['Baby Tognola to Rododendro', at('piste', 'Baby Tognola', 46.2411, 11.7777), at('piste', 'Rododendro', 46.2413, 11.7771), 2, 15], ['Monte Agnello to Latemar', at('piste', 'Agnello Canalone', 46.342, 11.541), at('lift', 'Latemar', 46.34238, 11.54086), 2, 12],
  ['Ciampac to Delle Baite', at('lift', 'Alba – Ciampac', 46.4566, 11.785), at('lift', 'Delle Baite', 46.4461, 11.7702), 2, 25], ['Monte Pana to Cendevaves', at('piste', 'Tschucky', 46.5507, 11.7159), at('lift', 'Cendevaves', 46.5517, 11.7128), 2, 12],
  ['Nives to Cadepunt', at('lift', 'Nives', 46.557, 11.76), at('lift', 'Cadepunt', 46.5575, 11.764), 2, 20], ['Belvedere to Gherdecia', at('piste', 'Sass Becè', 46.4835, 11.803), at('piste', 'Gherdecia', 46.4826, 11.8004), 2, 15],
];
for (const [name, from, to, max, most] of APP) test(`official app: ${name}`, () => { const r = planRoute(net, adj, from, to, { max, date: DAY, min: 600 }); connected(r, max, name); assert.ok(r.arrive - r.depart <= most, `${Math.round(r.arrive - r.depart)} minutes`); });
test('to Costabella one takes the small lift Fungeia, as on the Sellaronda, and does not push uphill beside it', () => {
  const r = planRoute(net, adj, at('piste', 'Funtanes', 46.545, 11.768), at('lift', 'Costabella', 46.552, 11.763), { max: 2, date: DAY, min: 600 }); connected(r, 2, 'Fungeia'); assert.ok(r.legs.some((l) => l.k === 'lift' && /Fungeia/.test(l.l.name)));
});
test('the two Cherz lifts have their own records, not each other\'s', () => { const l = (n) => net.lifts.find((x) => x.name === n); assert.equal(l('Cherz I').official, '6_520'); assert.equal(l('Cherz II').official, '6_517'); });

test('neither tour goes round in circles between two lifts: the marked way is hardly longer than the plain one', () => {
  for (const dir of ['cw', 'ccw']) {
    const all = tourLifts(net, dir), prefer = new Set(net.sella[dir].edges), off = (x) => (x.rev ? x.l.a : x.l.b), on = (x) => (x.rev ? x.l.b : x.l.a);
    all.forEach((x, i) => { const y = all[(i + 1) % all.length], go = (p) => findRoute(net, adj, [{ kind: 'node', n: off(x) }], [{ kind: 'node', n: on(y) }], { max: 2, date: DAY, depart: 600, prefer: p }).arrive, more = go(prefer) - go(null); assert.ok(more < 2, `${dir} ${x.l.name} - ${y.l.name}: ${more.toFixed(1)} min longer`); });
  }
  const r = planSellaronda(net, adj, 'ccw', T('Selva'), T('Selva'), { max: 2, date: DAY, min: 540 }), i = r.legs.findIndex((l) => l.l?.official === '6_186022'), j = r.legs.findIndex((l) => l.l?.official === '6_6495742');
  assert.deepEqual([...new Set(r.legs.slice(i + 1, j).map((l) => net.pistes[l.piste].ref))], ['1', '4'], 'Alpenrose, Salere, Pordoi, Arabba Fly');
});
test('an old closure of a run is a last resort, not a wall', () => {
  const run = net.pistes.filter((p) => p.official === '6_1762759405').map((p) => p.id), o = { max: 2, date: DAY, min: 540 }; assert.ok(run.length); // 4 Pordoi at Arabba
  const on = (r) => r.legs.some((l) => l.k === 'piste' && run.includes(l.piste));
  for (const dir of ['cw', 'ccw']) { const r = planSellaronda(net, adj, dir, T('Selva'), T('Selva'), { ...o, doubtPistes: new Set(run) }); connected(r, 2, dir); assert.ok(on(r), dir); }
  assert.equal(planSellaronda(net, adj, 'ccw', T('Selva'), T('Selva'), { ...o, closedPistes: new Set(run) }).ok, false); // closed for certain: not used
});
test('too late in the day is not "not in service on this date"', () => {
  const r = planRoute(net, adj, T('Selva'), T('Arabba'), { max: 2, date: DAY, min: 16 * 60 }); assert.equal(r.reason, 'hours');
});

// ---------------------------------------------------------------- found by testers in the night of 29 December
const G = (lon, lat, z) => ({ type: 'gps', p: [lon, lat], z }), go = (from, to, o = {}) => planRoute(net, adj, from, to, { max: 2, date: DAY, min: 660, ...o }), foot = (r) => (r.legs[0].k === 'reach' ? r.legs[0].len : 0);
test('whoever stands on a run harder than the limit skis on down it, and is never sent across the mountain on foot', () => {
  const r = go(G(11.86267, 46.47848), T('Arabba')); assert.ok(r.ok, r.reason); assert.equal(foot(r), 0); assert.equal(r.legs[0].k, 'piste'); assert.match(net.pistes[r.legs[0].piste].name, /Fodoma/); assert.deepEqual(checkRoute(net, r, 2), []);
  let n = 0;
  for (const e of net.edges.filter((x) => usable(x) && !x.foot && x.limit === 3 && x.len > 300).filter((x, i) => i % 3 === 0)) {
    const p = e.line[Math.floor(e.line.length / 2)], x = go(G(...p), T(['Arabba', 'Selva', 'Corvara', 'Canazei'][n % 4]), { quiet: true }); n++;
    if (!x.ok) continue; assert.ok(foot(x) <= 400, `${net.pistes[e.piste].name}: ${foot(x)} m on foot`); assert.deepEqual(checkRoute(net, x, 2), []);
    x.legs.forEach((l, i) => { if (l.k === 'piste' && l.e.limit > 2 && !flat(l.e)) assert.ok(x.legs.slice(0, i).every((q) => q.k === 'piste' && q.piste === l.piste), `${net.pistes[l.piste].name}: a second harder run`); });
  }
  assert.ok(n > 40, String(n));
});
test('a harder run is only for somebody who stands on it and has nothing easier: never beside a lift, never picked up again later, and it is said', () => {
  const at = (lon, lat, to, max) => go(G(lon, lat), T(to), { max }), over = (r) => r.legs.filter((l) => l.over).length;
  for (const [lon, lat, to, max] of [[11.861, 46.5, 'Arabba', 1], [11.95683, 46.73932, 'Riscone', 1], [11.95683, 46.73932, 'Riscone', 2], [11.75022, 46.54302, 'Santa Cristina', 2]]) { const r = at(lon, lat, to, max); assert.ok(r.ok, `${to}: ${r.reason}`); assert.equal(over(r), 0, to); assert.ok(foot(r) < 90); }
  const s = at(11.89115, 46.59246, 'Badia', 1); assert.ok(s.ok, s.reason); assert.ok(over(s) > 0); assert.equal(s.steps.filter((x) => x.legs.some((l) => l.over)).length, 1);
  let n = 0; for (const l of net.lifts) { const b = net.nodes[l.b]; if (b.ele - net.nodes[l.a].ele < 150) continue; for (const [dx, dy] of [[25, 10], [-30, 5], [5, -35]]) for (const max of [1, 2]) { const r = go(G(b.lon + dx / 76500, b.lat + dy / 111195, b.ele), T(['Selva', 'Corvara', 'Riscone', 'Cortina'][n++ % 4]), { max, quiet: true }); if (r.ok) assert.equal(over(r), 0, l.name); else assert.notEqual(r.reason, 'unsafe', l.name); } }
});
test('in a village near the foot of a harder run one walks to the valley lift, and from Cortina to Socrepes', () => {
  for (const [p, to, max] of [[[11.89755, 46.57851], find('lift', 'Biok'), 2], [[11.87508, 46.54489], T('Colfosco'), 1], [[11.61543, 46.53893], lift('Panorama', 'gardena'), 2]]) { const r = go(G(...p), to, { max, min: 540 }); assert.ok(r.ok, `${to.name}: ${r.reason}`); assert.ok(foot(r) > 100 && foot(r) < 700, `${to.name}: ${foot(r)}`); }
  const r = go(T('Cortina'), H('Scoiattoli'), { min: 540 }); assert.match(net.lifts[r.steps.find((s) => s.k === 'lift').lift].name, /Socrepes/); assert.ok(go(find('hamlet', 'Ratzes'), T('Compatsch'), { max: 3 }).ok);
});
test('no direction ends on a summit or a rock tower', () => { for (const i of index.filter((x) => x.kind === 'peak')) for (const e of endsFor(net, i)) assert.ok((e.d || 0) <= 250, `${i.name}: ${e.d}`); assert.equal(go(T('Cortina'), index.find((i) => i.kind === 'peak' && /Tofana di Dentro/.test(i.name)), { max: 3 }).reason, 'offnet'); });
test('at a mountain station with too low a limit: the reason, not a walk of a kilometre', () => {
  const top = (x) => { const l = net.lifts[x.id], n = net.nodes[l.b]; return G(n.lon, n.lat, n.ele); };
  for (const [from, to] of [[lift('Comici I'), lift('Senoner')], [lift('Lezuo'), lift('Arabba Fly')]]) { const r = go(top(from), to, { max: 1 }); assert.ok(r.ok ? foot(r) <= 300 : r.reason === 'difficulty', JSON.stringify([from.name, r.reason, r.ok && foot(r)])); }
  let n = 0; for (const l of net.lifts) { const a = net.nodes[l.a], b = net.nodes[l.b]; if (b.ele - a.ele < 150) continue; const x = startSets(net, G(b.lon, b.lat, b.ele), 1); for (const s of x.sets.flat()) assert.ok(s.kind === 'exit' ? s.d <= VALLEY && Math.abs(net.nodes[s.from].ele - net.nodes[s.n].ele) < 60 : (s.d || 0) <= 300, `${l.name}: ${s.d}`); n++; } assert.ok(n > 200);
});
test('a phone that does not say how high it is gets the same answer', () => {
  const l = net.lifts.find((x) => /Campanil/.test(x.name) && x.area === 'fiemme'), n = net.nodes[l.a], x = startSets(net, G(n.lon, n.lat)), y = startSets(net, G(n.lon, n.lat, n.ele)); assert.deepEqual(x.sets.map((s) => s.length), y.sets.map((s) => s.length));
});
test('nothing outside the four valleys of the ring crosses one of its passes', () => {
  const ring = ['gardena', 'badia', 'arabba', 'fassa'];
  for (const e of net.edges) if (!ring.includes(net.pistes[e.piste].area)) assert.deepEqual(crossings([{ k: 'piste', line: e.line, t0: 0, t1: 1 }]), [], net.pistes[e.piste].name);
  for (const l of net.lifts) if (!ring.includes(l.area)) assert.deepEqual(crossings([{ k: 'lift', line: l.line, t0: 0, t1: 1, ride: 1 }]), [], l.name);
  assert.equal(go(H('Lagazuoi'), find('hamlet', 'Armentarola'), { min: 935 }).pass, null);
});
test('an old closure costs a quarter of an hour, not an hour: Alta Badia stays connected', () => {
  const p = net.pistes.filter((x) => x.official === '3_80533628').map((x) => x.id); assert.ok(p.length);
  const free = go(T('San Cassiano'), T('Corvara')), old = go(T('San Cassiano'), T('Corvara'), { doubtPistes: new Set(p) }); assert.ok(old.arrive - free.arrive <= 15, `${old.arrive - free.arrive} min longer`);
});
test('a day begins at the valley station of the village, not at a station up the mountain', () => {
  const up = (r) => { const l = r.legs.find((x) => x.k === 'lift' || x.k === 'piste'); return net.nodes[l.u].ele; };
  for (const [from, to] of [['Santa Cristina', 'Corvara'], ['Santa Cristina', 'Canazei'], ['Valles', 'Maranza']]) { const a = T(from), r = go(a, T(to), { min: 540 }); assert.ok(r.ok); assert.ok(up(r) - a.z < 90, `${from}: ${up(r) - a.z} m up`); }
});
test('from the terrace of a hut one walks to the run beside it, not to a lift far away', () => {
  for (const [n, to] of [['Sass Dlacia', 'San Cassiano'], ['Tuene', 'Ortisei']]) { const h = index.find((i) => i.type === 'poi' && i.name.includes(n)), r = go(h, T(to), { min: 780 }); assert.ok(r.ok, n); assert.ok(foot(r) < 260, `${n}: ${foot(r)}`); }
});
test('huts and passes a few minutes from the run can be reached, and left again', () => {
  for (const [from, to] of [['Santa Cristina', H('Juac')], ['Selva', H('Carlo Valentini')], ['Selva', find('pass', 'Passo Sella')]]) { const r = go(T(from), to); assert.ok(r.ok, `${to.name}: ${r.reason}`); const last = r.legs.at(-1); assert.ok(last.k === 'reach' && last.len > 250 && last.len <= 700, `${to.name}: ${last.len}`); }
  const r = go(H('Juac'), T('Selva')); assert.ok(r.ok && foot(r) < 340, `${foot(r)}`);
});
test('a few level metres of a red run at a station close no valley to those who ski blue', () => {
  for (const [a, b] of [['Colfosco', 'San Cassiano'], ['San Vigilio', 'Piccolino']]) { const r = go(T(a), T(b), { max: 1, min: 600 }); assert.ok(r.ok, `${a}: ${r.reason}`); assert.ok(r.legs.every((l) => l.k !== 'piste' || l.e.limit === 1 || flat(l.e))); assert.ok(r.steps.every((s) => s.k !== 'piste' || s.limit === 1)); }
});
test('the steps say what one needs: no metres at a station, one run under one number, no accent makes two of one', () => {
  let n = 0; const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  for (const a of homes) for (const b of homes) {
    if (a.i === b.i || (homes.indexOf(a) + homes.indexOf(b)) % 4) continue; const r = go(a.i, b.i, { max: 3, min: 540, quiet: true }); if (!r.ok) continue; n++;
    r.steps.forEach((s, i) => { const prev = r.steps[i - 1], next = r.steps[i + 1]; if (s.k !== 'piste') return;
      const ski = (x) => x?.k === 'piste' && !x.foot && x.limit < s.limit; if (s.len < 30) assert.ok((prev?.k !== 'lift' || ski(next)) && (next?.k !== 'lift' || ski(prev)), `${a.n} → ${b.n}: ${s.len} m`);
      if (prev?.k === 'piste' && !s.foot && !prev.foot && net.pistes[s.piste].name) assert.notEqual(fold(net.pistes[s.piste].name), fold(net.pistes[prev.piste].name), `${a.n} → ${b.n}`); });
  }
  assert.ok(n > 30, String(n));
  const r = go(T('San Cassiano'), T('Corvara')), eight = r.steps.filter((s) => s.k === 'piste' && net.pistes[s.piste].ref === '8'); assert.ok(eight.length <= 2, `run 8 in ${eight.length} steps`); // two: half way down another run 8 goes off
});
/** Every so many metres along the runs with this name. */
const along = (name, area, step = 60, max = 3) => net.pistes.filter((p) => p.name === name && p.area === area).flatMap((p) => p.edges.map((i) => net.edges[i])).filter((e) => limitOf(e) <= max).flatMap((e) => { const out = []; let acc = step / 2; for (let j = 1; j < e.line.length; j++) { const a = e.line[j - 1], b = e.line[j], d = metres(...a, ...b); while (acc < d) { out.push({ type: 'gps', p: [a[0] + (b[0] - a[0]) * acc / d, a[1] + (b[1] - a[1]) * acc / d] }); acc += step; } acc -= d; } return out; });
const harder = (r, max) => (r.legs || []).filter((l) => l.k === 'piste' && limitOf(l.e) > max).reduce((m, l) => m + l.len, 0);
test('the run from the Belvedere to Canazei ends in the village: down on skis, then on foot to the gondola, from every point', () => {
  const all = along('Canazei', 'fassa'), last = net.pistes.find((p) => p.name === 'Canazei' && p.area === 'fassa').edges.map((i) => net.nodes[net.edges[i].b]).sort((a, b) => a.ele - b.ele)[0]; assert.ok(all.length > 20); // at its very end one walks from where one stands
  for (const f of all) for (const to of ['Selva', 'Arabba']) { const r = go(f, T(to)); assert.ok(r.ok, `${f.p} ${to}: ${r.reason}`); assert.ok(foot(r) <= (metres(...f.p, last.lon, last.lat) < 60 ? VALLEY : 300), `${f.p} ${to}: ${foot(r)}`); assert.ok(wayHome(net, adj, f, T(to), { max: 2, date: DAY, min: 660 }).ok); const m = r.legs.filter((l) => l.mid); assert.ok(m.length <= 1 && m.every((l) => l.len <= VALLEY)); if (!foot(r)) assert.equal(m.length, 1); }
  for (const f of along('Aloch GS', 'fassa')) assert.ok(go(f, T('Campitello'), { max: 3 }).ok); for (const f of along('Aloch Checene', 'fassa')) { const r = go(f, T('Campitello')); assert.deepEqual([r.reason, r.needs], ['difficulty', 3]); } // only the black run goes on
});
test('a walk through a village is only the way out of a valley run, never a stage between two lifts', () => {
  const r = go(along('Canazei', 'fassa')[8], T('Arabba')), i = r.legs.findIndex((l) => l.mid); assert.ok(i > 0); assert.deepEqual(checkRoute(net, r, 2), []);
  const k = r.legs.findIndex((l) => l.k === 'lift'), bad = [...r.legs.slice(0, k + 1), { ...r.legs[i], u: r.legs[k].v, v: r.legs[k].v }]; assert.ok(checkRoute(net, { legs: bad }, 2).some((x) => /walk of/.test(x)));
});
test('at the foot of a valley run, on it or beside it: one walk to the lift, not two', () => {
  const ends = runEnds(net); let n = 0; for (const k of ends) { const q = net.nodes[k], e = net.edges.find((x) => x.b === k && usable(x)); if (!e || !['gardena', 'badia', 'arabba', 'fassa'].includes(net.pistes[e.piste].area)) continue; for (const [dx, dy] of [[0, 0], [4e-4, 0], [0, 3e-4], [-4e-4, 0]]) { const f = G(q.lon + dx, q.lat + dy), h = homes.map((x) => x.i).sort((a, b) => metres(...f.p, ...a.p) - metres(...f.p, ...b.p))[2], r = go(f, h); if (!r.ok) continue; n++; r.steps.forEach((s, i) => assert.ok(!i || s.k !== 'reach' || r.steps[i - 1].k !== 'reach', `${f.p} ${h.name}`)); } } assert.ok(n > 60, String(n));
  for (const p of [[11.87388, 46.49658], [11.8735, 46.4965]]) { const r = go(G(...p), T('Corvara')); assert.equal(r.steps[0].k, 'reach'); assert.ok(r.steps[0].len < 200); assert.equal(net.lifts[r.steps[1].lift].name, 'Arabba - Monte Burz'); }
});
test('nobody on a run within the limit is sent onto the harder one beside it, and a harder one is left as soon as it can be', () => {
  let r = go(G(11.95428, 46.74204), T('Riscone'), { max: 1 }); assert.deepEqual([r.reason, r.needs], ['difficulty', 2]); // on the red Lumen, beside the black Sylvester
  r = go(G(11.79504, 46.55203), T('Selva'), { max: 1 }); assert.ok(!r.ok || !harder(r, 1)); r = go(G(11.95719, 46.74822), T('Riscone')); assert.ok(!r.ok || !harder(r, 2));
  r = go(G(11.9557, 46.74165), T('Riscone')); assert.ok(r.ok); assert.ok(harder(r, 2) < 200, `${harder(r, 2)} m of black`); assert.ok(r.legs.some((l) => l.k === 'piste' && /Lumen/.test(net.pistes[l.piste].name)));
  for (const [name, area, max] of [['Lumen', 'kronplatz', 2], ['Pramstall', 'kronplatz', 2], ['Dantercëpies', 'gardena', 1]]) { const all = along(name, area, 60, max); assert.ok(all.length > 5, name); for (const f of all) { const q = go(f, homes.map((h) => h.i).sort((a, b) => metres(...f.p, ...a.p) - metres(...f.p, ...b.p))[0], { max }); if (q.ok) assert.ok(harder(q, max) < 60, `${name} ${f.p}: ${harder(q, max)} m`); } }
});
test('a run is reached at any of the places where it begins at the top', () => {
  const to = index.find((i) => i.type === 'piste' && i.name === 'Fernazza'); for (const max of [1, 2]) { const r = go(T('Alleghe'), to, { max, min: 600 }); assert.ok(r.ok, r.reason); assert.ok(r.arrive - 600 < 55, `${r.arrive - 600} min`); }
});
test('Cortina and San Martino: where only a harder run is needed the answer says so, not that there is no connection', () => {
  for (const [f, to, max, needs] of [[G(12.08836, 46.5413), T('Cortina'), 2, 3], [G(12.08552, 46.54018), T('Cortina'), 1], [G(11.77119, 46.24092), T('San Martino di Castrozza'), 1]]) { const r = go(f, to, { max }); assert.equal(r.reason, 'difficulty', f.p.join()); if (needs) assert.equal(r.needs, needs); }
});
test('the walk through a village only straight after the first descent: no way is found and then rejected', () => {
  const run = (name, area) => new Set(net.pistes.filter((p) => p.name === name && p.area === area).map((p) => p.id)), home = (n) => T(n);
  for (const [f, to, max, closed] of [[G(11.79762, 46.26386), index.find((i) => /Punta Ces/.test(i.name) && i.type === 'poi'), 2], [G(11.79762, 46.26386), L('Colbricon Express'), 1], [G(11.85785, 46.48789), home('San Cassiano'), 2, run('Salere', 'arabba')], [G(11.803097, 46.482763), home('Alba'), 2, run('Sass Becè', 'fassa')], [G(11.77709, 46.26876), home('San Martino di Castrozza'), 2, run('Malga Ces', 'sanmartino')], [G(12.08737, 46.37784), home('Alleghe'), 2, run('Lendina', 'civetta')]]) {
    assert.ok(to, f.p.join()); const r = go(f, to, { max, closedPistes: closed || null }); assert.notEqual(r.reason, 'unsafe', `${f.p} ${to.name}`); if (r.ok) r.legs.forEach((l, i) => assert.ok(!l.mid || r.legs.slice(0, i).every((x) => x.k === 'piste' || x.start || (x.k === 'walk' && x.len < 26)))); }
  // with one run closed after the other, from the middle of the runs around it
  let n = 0; for (const p of net.pistes.filter((x) => ['fassa', 'arabba', 'sanmartino', 'civetta', 'gardena', 'badia', 'cortina', 'kronplatz'].includes(x.area) && x.len > 600 && !x.freeride)) { const e = net.edges[p.edges[0]]; if (!usable(e)) continue; for (const x of net.edges.filter((y) => y.b === e.a && usable(y) && y.len > 60).slice(0, 3)) { const q = x.line[Math.floor(x.line.length / 2)], f = G(...q), r = go(f, homes.map((h) => h.i).sort((a, b) => metres(...q, ...a.p) - metres(...q, ...b.p))[1], { max: 3, closedPistes: new Set([p.id]), quiet: true }); n++; assert.notEqual(r.reason, 'unsafe', `${q} without ${p.name}`); } } assert.ok(n > 150, String(n));
});
test('with the blue limit a gondola down and a short walk are a way', () => {
  for (const [l, a, name] of [['Piz la Ila', 'badia', 'B-Side Alpine Hi-Fi Listening Bar'], ['Pozza - Buffaure', 'fassa', 'Ufficio skipass Pozza'], ['Helmjet Sexten', 'dreizinnen', 'Ristorante Hotel Willy']]) { const x = net.lifts.find((y) => y.name === l && y.area === a), q = net.nodes[x.b], to = index.find((i) => i.name === name); assert.ok(to, name); const r = go(G(q.lon, q.lat, q.ele), to, { max: 1 }); assert.ok(r.ok, `${name}: ${r.reason}`); }
});
test('a run in several parts: its top, but not down the run itself and round again, and with too low a limit the part that can be reached', () => {
  const from = (l) => { const x = net.lifts.find((y) => y.name === l), q = net.nodes[x.a]; return G(q.lon, q.lat, q.ele); };
  for (const [l, name, part, max, most] of [['Pioda', 'Pian dei Sec', (p) => p.len < 600, 1, 30], ['Pioda', 'Pian dei Sec', (p) => p.len < 600, 2, 30], ['Steger Dellai', 'Bamby - Euro', (p) => p.len > 700, 1, 20]]) { const all = index.filter((i) => i.type === 'piste' && i.name === name && part(net.pistes[i.id])); assert.ok(all.length, name); for (const i of all) { const r = go(from(l), i, { max }); assert.ok(r.ok, `${name}: ${r.reason}`); assert.ok(r.arrive - 660 <= most, `${name}: ${r.arrive - 660} min`); } }
});
test('the Sellaronda from a run that goes on only as a black one: the limit is the reason, not the time', () => {
  const r = planSellaronda(net, adj, 'cw', G(11.69551, 46.42176), T('Selva'), { max: 2, date: DAY, min: 660, rest: true }); assert.deepEqual([r.ok, r.reason, r.needs], [false, 'difficulty', 3]);
});
test('up at a pass nobody walks 900 metres', () => { const l = net.lifts.find((x) => x.name === 'Val Setus' && x.area === 'gardena') || net.lifts.find((x) => x.name === 'Val Setus'), q = net.nodes[l.b], r = go(G(q.lon, q.lat, q.ele), T('Selva'), { max: 1 }); assert.ok(r.ok ? r.legs.every((x) => !x.mid || x.len <= 300) : r.reason === 'difficulty', r.reason); });
test('from the black 9 over the strip to the red 5: the turn is an instruction of its own', () => {
  const at = (n) => (e) => net.pistes[e.piste].name === n, nine = net.edges.find((e) => at('Diego')(e) && e.len > 100), five = net.edges.find((e) => at('Col dei Rossi')(e) && net.nodes[e.a].ele < 2160 && net.nodes[e.a].ele > 2100);
  const x = findRoute(net, adj, [{ kind: 'node', n: nine.a }], [{ kind: 'node', n: five.a }], { max: 3 }); assert.ok(x.ok); const s = toSteps(net, x.legs); assert.deepEqual([s[0], s.at(-1)].map((y) => net.pistes[y.piste].name), ['Diego', 'Col dei Rossi']);
  const turn = x.legs.find((l) => net.pistes[l.piste].traced); assert.ok(turn); assert.ok(s[0].legs.every((l) => l.piste === s[0].piste), 'the first step ends where the 9 is left'); assert.equal(s[1].legs[0], turn);
});

/** A house as its link gives it: a name and a place, nothing else. */
const house = (p, z) => ({ type: 'spot', kind: 'house', id: 'house', name: 'House', p, z });
test('the link of a hut leads to the same door as the hut on the map, within the same limits', () => {
  let n = 0; for (const i of index.filter((x) => ['hut', 'food', 'bar'].includes(x.kind) && x.name && x.near < 250).filter((x, k) => k % 9 === 0)) {
    const l = net.lifts.filter((x) => x.area === i.area && metres(...x.line.at(-1), ...i.p) > 1500 && metres(...x.line.at(-1), ...i.p) < 6000).sort((a, b) => metres(...a.line.at(-1), ...i.p) - metres(...b.line.at(-1), ...i.p))[0]; if (!l) continue; const q = net.nodes[l.b], from = { type: 'gps', p: [q.lon, q.lat], z: q.ele };
    for (const max of [1, 3]) { const o = { max, date: DAY, min: 600, quiet: true }, a = planRoute(net, adj, from, i, o), b = planRoute(net, adj, from, house(i.p, i.z), o); assert.equal(b.ok, a.ok, `${i.name}, limit ${max}`); if (a.ok) { n++; assert.deepEqual(b.legs.at(-1).line?.at(-1) ?? b.legs.at(-2).line.at(-1), a.legs.at(-1).line?.at(-1) ?? a.legs.at(-2).line.at(-1), i.name); } }
  } assert.ok(n > 80, String(n));
  const top = net.nodes[net.lifts.find((x) => x.name === 'Falzarego - Lagazuoi').b], r = planRoute(net, adj, { type: 'gps', p: [top.lon, top.lat], z: top.ele }, house([11.9984, 46.5531], 1985), { max: 2, date: DAY, min: 660 }); connected(r, 2, 'Lagazuoi → Scotoni'); assert.ok(r.arrive - 660 < 30, `${Math.round(r.arrive - 660)} min`); arrives(r, house([11.9984, 46.5531]), 'Scotoni', 60);
});
test('a house counts where one gets to it from the pistes: in the village, with a short bus ride, beside a small area of its own, but not down in a valley without lifts', () => {
  for (const [n, yes] of [['Selva', 1], ['Corvara', 1], ['Arabba', 1], ['Canazei', 1], ['Moena', 1], ['Bruneck', 1], ['San Vigilio', 1], ['Cavalese', 1], ['Misurina', 1], ['Padola', 1], ['Toblach', 1], ['Brixen', 0], ['Völs am Schlern', 0], ['Klobenstein', 0]]) { const i = T(n); assert.equal(reachable(net, adj, house(i.p, i.z)), !!yes, n); if (yes) assert.ok(reachable(net, adj, house(i.p, undefined)), `${n}, height unknown: not taken for sea level`); }
});
test('no way home at all is told apart from one that is only too late', () => {
  const o = { max: 3, date: DAY, min: 11 * 60 }; for (const n of ['Brixen', 'Völs am Schlern']) assert.ok(apart(wayHome(net, adj, lift('Ciampinoi'), T(n), o)), n); assert.ok(apart(wayHome(net, adj, lift('Ciampinoi'), T('Cortina'), o)), 'only with the bus'); assert.ok(!apart(wayHome(net, adj, lift('Ciampinoi'), T('Arabba'), o)));
  const late = wayHome(net, adj, lift('Burz'), T('Selva'), { ...o, min: 16 * 60 + 20 }); assert.ok(!late.ok && !apart(late), JSON.stringify(late));
});
test('to a hotel in a village that no piste joins with this side: down to a valley station near it, and on with the ski bus', () => {
  const o = { max: 3, date: DAY, min: 660 }, c = T('Cortina'), i = T('San Candido'), east = { ...house([c.p[0] + 350 / 76500, c.p[1]], c.z), village: true }, inn = { ...house(i.p, i.z), village: true };
  const w = planRoute(net, adj, lift('Pomedes'), east, o); connected(w, 3, 'Tofane → a hotel in the east of Cortina'); arrives(w, east, 'Cortina', 2000); const h = planRoute(net, adj, lift('Signaue'), inn, o); connected(h, 3, 'Helm → a hotel in Innichen'); arrives(h, inn, 'Innichen', 4000);
  assert.equal(planRoute(net, adj, lift('Pomedes'), { ...east, village: false }, o).ok, false, 'not to a house that stands alone'); assert.ok(apart(wayHome(net, adj, lift('Ciampinoi'), inn, o)));
});
