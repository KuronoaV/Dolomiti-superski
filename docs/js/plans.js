// Planning from the screens: which lifts are closed, the way there, the Sellaronda, and the way home.
import { S, today, startTime, homeItem, covered, stale } from './core.js';
import { metres } from './net.js';
import { planRoute, planSellaronda, wayHome, inSeason } from './plan.js';
import { RING } from './tour.js';
import { rome } from './time.js';
import { Status } from './status.js';
import { needPosition, settle } from './gps.js';
import { ridingLift } from './guide.js';

export const status = new Status(() => status.changed());
status.changed = () => {};

/** Reported closures count for today only; what the skier marked as closed always counts. */
export function closedNow(date) {
  const lifts = new Set(S.shut.lifts), pistes = new Set(S.shut.pistes);
  const last = status.last && rome(new Date(status.last.at)).date === date ? status.last.by : null;
  if (date === today() && last) {
    for (const l of S.net.lifts) { const r = last.get(l.official); if (r && !r.open) lifts.add(l.id); }
    for (const p of S.net.pistes) { const r = last.get(p.official); if (r && !r.open) pistes.add(p.id); }
  }
  return { closed: lifts, closedPistes: pistes };
}
export const options = (date, min) => ({ max: S.max, date, min, pass: covered(), ...closedNow(date) });
export const placeOf = (i) => (i.type === 'gps' ? (S.pos ? { type: 'gps', p: [S.pos.lon, S.pos.lat], z: S.pos.ele ?? undefined } : null) : i);

/** With every new position: is this person sitting on a lift? One that has stopped for a while still counts, until its next station is there. */
export function checkRide() {
  const p = [S.pos.lon, S.pos.lat], r = S.net && ridingLift(S.net, S.trail), far = (x) => { const q = S.net.nodes[x.node]; return metres(...p, q.lon, q.lat) > 60; };
  if (r && far(r)) S.ride = { ...r, p }; else if (S.ride && (!far(S.ride) || metres(...p, ...S.ride.p) > Math.max(40, S.pos.accuracy * 2))) S.ride = null;
}
/** Where a way from "my position" begins, and in how many minutes. Nobody can get off in the air: on a lift it is the next station. */
function fromHere() {
  const ride = S.pos && !stale() ? S.ride : null, q = ride && S.net.nodes[ride.node];
  return ride ? { ride, start: { type: 'gps', p: [q.lon, q.lat] }, wait: Math.ceil(ride.left) } : { ride: null, start: placeOf({ type: 'gps' }), wait: 0 };
}
export const ringHome = () => { const i = homeItem(); return i && RING.includes(i.area) ? i : null; };

/** Reaching a place is only half the day: check the way home from there as well. */
export function afterHome(r, to) {
  const home = homeItem();
  if (!home || r.tour || !to || (to.type === home.type && to.id === home.id) || metres(...to.p, ...home.p) < 1500) return null;
  return wayHome(S.net, S.adj, to, home, options(r.date, r.arrive));
}

let runs = 0;
/**
 * kind: 'route' or 'tour'; from: place; rest: true to finish a Sellaronda already begun; wanted(): false once nobody waits for the answer any more.
 * Only the newest search changes what is on the screen: an older one answers { ok: false, reason: 'old' }.
 */
export async function plan(kind, { from, to, dir, rest, wanted = () => true } = {}) {
  const mine = ++runs, old = () => mine !== runs || !wanted(), here = from.type !== 'gps' || needPosition(); S.fail = null;
  if (!(await here)) return old() ? { ok: false, reason: 'old' } : (S.fail = { ok: false, reason: 'needGps' });
  if (navigator.onLine && startTime().date === today()) await Promise.race([status.refresh(), new Promise((r) => setTimeout(r, 2500))]);
  if (from.type === 'gps') await settle();
  if (old()) return { ok: false, reason: 'old' };
  const w = startTime(), me = from.type === 'gps' ? fromHere() : { ride: null, start: from, wait: 0 }, { start, ride } = me, o = options(w.date, w.min + (w.now ? me.wait : 0));
  const r = kind === 'tour' ? planSellaronda(S.net, S.adj, dir, start, to, { ...o, rest }) : planRoute(S.net, S.adj, start, to, o);
  if (!r.ok) return (S.fail = r);
  S.route = r; S.routeTo = to; S.routeFrom = from; S.routeAt = start.p; S.routeRide = ride; S.routeRest = rest; S.homeAfter = afterHome(r, to);
  return r;
}

let homeAt = 0;
/** Every 45 seconds while the position is on: can this person still get home by lift, and across which last pass? */
export function checkHome(force) {
  if (!force && Date.now() - homeAt < 45000) return false;
  homeAt = Date.now(); S.homeInfo = null;
  const home = homeItem(), now = rome();
  if (home && S.pos && !stale() && !S.nav && inSeason(S.net, now.date)) {
    if (metres(S.pos.lon, S.pos.lat, ...home.p) > 1200) {
      const { start, wait } = fromHere(), r = wayHome(S.net, S.adj, start, home, options(now.date, now.min + wait));
      if (r.ok || r.reason !== 'far') S.homeInfo = r;
    }
  }
  return true;
}
