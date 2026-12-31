// Planning from the screens: which lifts are closed, the way there, the Sellaronda, and the way home.
import { S, today, startTime, homeItem, covered, stale } from './core.js';
import { metres } from './net.js';
import { planRoute, planSellaronda, wayHome, inSeason } from './plan.js';
import { RING, doorsOf, tourLifts } from './tour.js';
import { rome } from './time.js';
import { Status, doubtful, oldRunReport } from './status.js';
import { needPosition, settle } from './gps.js';
import { seated } from './guide.js';

export const status = new Status(() => { hoursOfTheDay(); status.changed(); }, (by) => !S.net || S.net.lifts.some((l) => by.has(l.official)) || S.net.pistes.some((p) => by.has(p.official)));
status.changed = () => {};

/** The hours that came with the reports are of today: they replace the stored ones until the app is closed. Nothing is saved. */
export function hoursOfTheDay() {
  if (!S.net || !status.current) return;
  for (const l of S.net.lifts) { const r = status.of(l.official); if (r && r.hours.length) { l.hours = r.hours; l.day = today(); } }
}
/** Reported closed, but the report is old: used only where it saves a lot, and always with a note. */
export const inDoubt = (l, r) => doubtful(r, l.hours[0]?.[0]);
/** The same for a run: its report is older than the season of its area. */
export const runInDoubt = (p, r) => oldRunReport(r, S.net.opens[p.area]);
/** The report of a run. Two records for one run count only while they agree. */
export function runReport(p, of = (id) => status.of(id)) {
  const a = p.official ? of(p.official) || null : null, b = p.official2 ? of(p.official2) || null : a;
  return a && b && a.open === b.open ? (b.changed > a.changed ? b : a) : null;
}
/** Reported closures count for today only; what the skier marked as closed always counts. */
export function closedNow(date) {
  const lifts = new Set(S.shut.lifts), pistes = new Set(S.shut.pistes), doubt = new Set(), doubtPistes = new Set(), openPistes = new Set();
  const last = status.last && rome(new Date(status.last.at)).date === date ? status.last.by : null;
  if (date === today() && last) {
    for (const l of S.net.lifts) { const r = last.get(l.official); if (r && !r.open) (inDoubt(l, r) && !S.shut.lifts.has(l.id) ? doubt : lifts).add(l.id); }
    for (const p of S.net.pistes) { const r = runReport(p, (id) => last.get(id)); if (r && r.open) openPistes.add(p.id); else if (r) (runInDoubt(p, r) && !S.shut.pistes.has(p.id) ? doubtPistes : pistes).add(p.id); }
  }
  return { closed: lifts, closedPistes: pistes, openPistes, doubt, doubtPistes };
}
export const options = (date, min) => ({ max: S.max, date, min, pass: covered(), ...closedNow(date) });
export const placeOf = (i) => (i.type === 'gps' ? (S.pos ? { type: 'gps', p: [S.pos.lon, S.pos.lat], z: S.pos.ele ?? undefined } : null) : i);

/** With every new position: is this person sitting on a lift? */
export function checkRide() { S.ride = S.net ? seated(S.net, S.ride, S.trail) : null; }
/** Where a way from "my position" begins, and in how many minutes. Nobody can get off in the air: on a lift it is the next station. */
export function fromHere() {
  const ride = S.pos && !stale() ? S.ride : null, q = ride && S.net.nodes[ride.node];
  return ride ? { ride, start: { type: 'gps', p: [q.lon, q.lat], z: q.ele }, wait: Math.ceil(ride.left) } : { ride: null, start: placeOf({ type: 'gps' }), wait: 0 };
}
/** Can one come to a place from the Sellaronda? Vigo and Carezza lie in its valleys, but no piste or lift joins them. */
export const inRing = (i) => { const from = doorsOf(S.net, S.adj, i).lifts; return tourLifts(S.net, 'cw').some((x) => from.has(x.l.id)); };
export const ringHome = () => { const i = homeItem(); return i && RING.includes(i.area) && inRing(i) ? i : null; };

/** Reaching a place is only half the day: check the way home from there as well. */
export function afterHome(r, to) {
  const home = homeItem();
  if (!home || r.tour || !to || (to.type === home.type && to.id === home.id) || metres(...to.p, ...home.p) < 1500) return null;
  return wayHome(S.net, S.adj, to, home, options(r.date, r.arrive));
}

/** The ways on foot of a route as straight lines: from the start to the first lift or piste, and from the last one to the door. */
export function walks(r, from = S.routeAt, to = S.routeTo?.p, done = 0) {
  return r ? r.steps.map((s, i) => { if (s.k !== 'reach' || i < done) return null; const a = i ? r.steps[i - 1].line.at(-1) : from, b = r.steps[i + 1]?.line[0] || to; return a && b ? [a, b] : null; }).filter(Boolean) : [];
}
export const drawRoute = (r = S.route, done = 0, from, to) => S.map?.setRoute(r, done, walks(r, from, to, done));

let runs = 0;
/**
 * kind: 'route' or 'tour'; from: place; rest: true to finish a Sellaronda already begun; wanted(): false once nobody waits for the answer any more.
 * Only the newest search changes what is on the screen: an older one answers { ok: false, reason: 'old' }.
 */
export async function plan(kind, { from, to, dir, rest, wanted = () => true } = {}) {
  const mine = ++runs, old = () => mine !== runs || !wanted(), here = from.type !== 'gps' || needPosition(); S.fail = null;
  if (!(await here)) return old() ? { ok: false, reason: 'old' } : (S.fail = { ok: false, reason: 'needGps' });
  if (navigator.onLine) await Promise.race([status.refresh(), new Promise((r) => setTimeout(r, 2500))]);
  if (from.type === 'gps') await settle();
  if (old()) return { ok: false, reason: 'old' };
  const w = startTime(), me = from.type === 'gps' ? fromHere() : { ride: null, start: from, wait: 0 }, { start, ride } = me, o = options(w.date, w.min + (w.now ? me.wait : 0));
  const r = kind === 'tour' ? planSellaronda(S.net, S.adj, dir, start, to, { ...o, rest }) : planRoute(S.net, S.adj, start, to, o);
  if (!r.ok) return (S.fail = r);
  const seen = status.last && rome(new Date(status.last.at)).date; S.routeBlind = w.date !== today() || seen !== w.date; // the closures of that day are not known
  S.route = r; S.routeTo = to; S.routeFrom = from; S.routeAt = start.p; S.routeRide = ride; S.routeRest = rest; S.homeAfter = afterHome(r, to);
  return r;
}

let homeAt = 0;
/** Every 45 seconds while the position is on: can this person still get home by lift, and across which last pass? */
let asked = null; // for the way home: once the answer is there, or did not come, the result stands
export function checkHome(force) {
  if (!force && Date.now() - homeAt < 45000) return false;
  homeAt = Date.now(); S.homeInfo = null;
  const home = homeItem(), now = rome();
  if (home && S.pos && !stale() && !S.nav && inSeason(S.net, now.date)) {
    if (metres(S.pos.lon, S.pos.lat, ...home.p) > 1200) {
      const { start, wait } = fromHere(), r = wayHome(S.net, S.adj, start, home, options(now.date, now.min + wait));
      if (r.ok || r.reason !== 'far') S.homeInfo = r;
      // Some runs count only with a report that they are open: nobody is alarmed before that report was asked for.
      if (!r.ok && r.reason === 'closed' && !status.current && navigator.onLine && asked !== 'done') {
        S.homeInfo = null; if (!asked) { asked = 'yes'; status.refresh().finally(() => { asked = 'done'; checkHome(true); status.changed(true); }); }
      }
    }
  }
  return true;
}
