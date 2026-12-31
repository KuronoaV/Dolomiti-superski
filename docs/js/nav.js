// Live navigation: follows the position along the route, says what comes next, finds a new way when the skier leaves it.
import { S, $, saved, ios, today, liftOf, liftName, ownName, pisteOf, pisteName, itemName, stale, homeName, homeItem, niceDate } from './core.js';
import { metres } from './net.js';
import { liftWindow, project, UNKNOWN_HOURS } from './router.js';
import { Tracker, turnTo, ridingLift, prompt } from './guide.js';
import { planRoute, planSellaronda, apart } from './plan.js';
import { tourLifts, crossings, missedLift, DEADLINE, CAUTION } from './tour.js';
import { rome, hm } from './time.js';
import { t, cap } from './i18n.js';
import { h, svg, dist, fill, LIFT_ICON } from './ui.js';
import { open, close, trail, toast, setDock, room, redraw, isOpen, announce, letGo, btn, box, cells, row, toggle, showRow, PAGES } from './sheet.js';
import { startGps, needPosition, keepAwake, startCompass, unsure } from './gps.js';
import { offAt } from './day.js';
import { options, placeOf, afterHome, status, plan, closedNow, drawRoute } from './plans.js';
import { stepText, spokenStep, spokenDistance, turnWord, turnIcon, lower } from './words.js';
import { say, unlock, hush, hasVoice } from './voice.js';
import { failText, showRoute } from './pages.js';

/** set by app.js */
export const nav = { changed() {}, ended() {}, shares: () => false };
const live = () => S.gps === 'on' && S.pos && !stale();
/** Positions too rough to tell one piste from the next, for a while already: the steps go on by hand. */
const weak = () => !!S.nav?.weakAt && Date.now() - S.nav.weakAt > 20000;
const sure = () => live() && !weak();
const here = () => [S.pos.lon, S.pos.lat];
/** A lift by its name alone, as one says it. */
const callName = (l) => ownName(l) || liftName(l);
const speak = (x, urgent) => { if (S.voice) say(x, urgent); };

const exact = () => live() && S.pos.accuracy <= 100; // good enough to plan from
const aloft = (ride = S.routeRide) => !!S.ride && ride?.node === S.ride.node; // still on the lift from whose next station the way was planned
const beside = (s) => project(s.line, ...here()).d < 45 + S.pos.accuracy; // the same distance at which somebody has left the route
/** Neither where the route begins nor on the way up its first lift. Half way along it counts as elsewhere: nobody is sent back to the beginning. */
const elsewhere = (r, { routeAt, routeRide } = S) => { const lift = r.steps.findIndex((s) => s.k === 'lift'); return !aloft(routeRide) && !(routeAt && metres(...here(), ...routeAt) < Math.max(80, S.pos.accuracy * 2)) && !r.steps.slice(0, lift < 0 ? undefined : lift + 1).some(beside); };
const ringStart = (r) => (r.tour ? r.steps.findIndex((s) => s.k === 'lift' && tourLifts(S.net, r.tour).some((x) => x.l.id === s.lift)) : -1);
/** Half way round the Sellaronda, and not earlier than one can have got there: only the rest of it is left. */
const begun = (r, now, of) => { const first = ringStart(r); return first >= 0 && r.date === now.date && elsewhere(r, of) && r.steps.some((s, i) => i > first && now.min - r.depart > (s.t0 - r.depart) * 0.6 && beside(s)); };
/** All that belongs to a route on the screen. While somebody is guided and looks at another way, the one of the guidance is kept apart from it. */
const kept = () => ({ route: S.route, routeTo: S.routeTo, routeFrom: S.routeFrom, routeAt: S.routeAt, routeRest: S.routeRest, routeRide: S.routeRide, routeBlind: S.routeBlind, homeAfter: S.homeAfter });
/** Another way is being looked at: the map and the pages show that one, the guidance goes on with its own. */
const aside = () => !!S.nav && S.route !== S.nav.route;
/** The last page over the guidance is closed: its own way is on the map again. */
export function restore() { const n = S.nav; if (!aside()) return; Object.assign(S, n.own, { fail: null, startFail: null }); S.map?.setPicked(null); mapRoute(); }
/** The route of the guidance on the map, with the step being done. */
function mapRoute() { const n = S.nav; if (aside()) return; drawRoute(n.route, n.step, n.own.routeAt, n.to.p); current(); }
/** The phone had taken the picture away: everything once more. */
export const remap = () => (aside() ? drawRoute() : mapRoute());
/** The same journey planned again for now; if there is no way, the old plan stays. of: the plan it is about. */
async function again(from, wanted, of = kept()) {
  const old = of.route, now = rome(), keep = { ...of, when: S.when }, half = of.routeRest || (from.type === 'gps' && begun(old, now, of)); S.when = { ...now, now: true };
  const moved = of.routeTo.now?.(), to = moved ? { ...of.routeTo, ...moved } : of.routeTo; // a friend has moved on: to where they are now
  const ask = (rest) => plan(old.tour ? 'tour' : 'route', { from, to, dir: old.tour, rest, wanted }).catch(() => ({ ok: false, reason: 'unsafe' }));
  let r = await ask(old.tour && half);
  if (!r.ok && r.reason !== 'old' && old.tour) { const x = await ask(!half); if (x.ok || x.reason === 'old') r = x; }
  if (!r.ok && r.reason !== 'old') Object.assign(S, keep, { fail: null });
  return r;
}
let starting = false;
export async function startNav() {
  if (!S.route || starting) return;
  // Sound, compass and position are only allowed in answer to the tap itself.
  const first = unlock(); startGps(true); startCompass(true);
  const now = rome(), old = S.route, ahead = old.date > now.date || (old.date === now.date && old.depart > now.min), late = old.date !== now.date || old.depart - now.min > 15 || now.min - old.depart > 90; let note = null;
  const at = S.routeTo?.now?.(), gone = !!at && metres(...at.p, ...S.routeTo.p) > 300; // the friend or the meeting point has moved while the page of the route was open
  const page = isOpen('route');
  if (late || gone || (exact() && elsewhere(old))) { // for another time its times and warnings would be wrong now; from another place the first words would be "you are off the route"
    starting = true; toast(t('finding'), 15000); const r = await again(exact() ? { type: 'gps' } : S.routeFrom, () => !page || isOpen('route')); starting = false; $('toast')?.remove();
    if (r.reason === 'old' || (page && !isOpen('route'))) return; // whoever has closed the page meanwhile, or opened the one for an emergency, is not pulled back
    if (!r.ok) { // the old plan would lead nowhere from here, or not now: the page of the route says why
      S.startFail = { early: ahead, head: late ? t(ahead ? 'notNow' : 'wasThen', { d: niceDate(old.date), t: hm(old.depart) }) : t('noWayHere'), text: late ? t('nowNot', { r: failText(r, true).text }) : failText(r, true).text };
      if (isOpen('route')) { redraw('route'); $('startFail')?.scrollIntoView({ block: 'center' }); }
      return;
    }
    note = t(late ? 'planNow' : 'planHere');
  }
  S.resume = null; saved.set('dest', S.route.tour ? { date: today(), tour: S.route.tour, rest: !!S.routeRest } : S.routeTo.type === 'spot' && S.routeTo.id !== 'house' ? null : { date: today(), type: S.routeTo.type, id: S.routeTo.id }); // where a friend stands is never written down
  set();
  close(); trail(); hints(note, keepAwake(true), first);
  document.documentElement.dataset.nav = '';
  S.map?.setPicked(null); show(true); nav.changed();
  S.nav.blind = !exact(); // the first good position tells whether the way begins here
  // Without a position the map would stay where the route page left it, with the whole route behind the card.
  if (live()) moved(); else requestAnimationFrame(() => { const s = S.nav?.route.steps.find((x) => x.line.length > 1); if (s && !live()) S.map?.fit(s.line, room()); });
}
/** Begun without a good position, and the first one is somewhere else: silently the way from there. */
async function place(n) {
  n.blind = false; if (!elsewhere(n.route, n.own)) return;
  let r; n.placing = true; try { r = await again({ type: 'gps' }, () => S.nav === n, n.own); } finally { n.placing = false; }
  if (S.nav !== n) return; // ended meanwhile
  if (r.reason === 'old') { n.blind = true; return; } // something else was asked at the same moment: the next position tries again
  if (r.reason === 'far' || !(S.map?.inArea(here()) ?? true)) { // at home in the evening: the plan stays, and says why it cannot begin here
    endNav(); S.resume = null; saved.set('dest', null); Object.assign(S, n.own); showRoute(); S.startFail = { head: t('noWayHere'), text: failText(r, true).text }; redraw('route'); $('startFail')?.scrollIntoView({ block: 'center' }); return;
  }
  if (r.ok) set(); else { n.view.lost = true; n.tried = Date.now(); noWay(n, r); }
  show(true); moved();
}
let started = 0;
/** What has to be known at the start, one message after the other. The answer to a tap comes first: a hint waits for it, and one that was pushed away or covered by a page before it could be read comes once more. */
async function hints(note, awake, first) {
  const mine = ++started, on = () => S.nav && mine === started, pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const show = async (text, ms) => {
    for (let k = 0; k < 3; k++) {
      while (on() && $('toast')) await pause(250);
      if (!on()) return;
      toast(text, ms); const el = $('toast'); let last = performance.now(), seen = 0;
      while (el?.isConnected) { await pause(250); const now = performance.now(); if (el.getClientRects().length) seen += now - last; last = now; }
      if (seen > ms / 2) return;
    }
  };
  if (note) await show(note, 4000);
  if (!(await awake)) await show(t('screenOff'), 9000); else if (!note) await pause(1500); // the phone needs a moment to list its voices
  if (S.voice) await (!hasVoice() ? show(t('noVoice'), 6000) : ios && first && show(t('silent'), 7000));
}
/** The guidance for the way just planned. */
function set() { begin(S.route, S.routeTo, exact() && !aloft() ? here() : S.routeAt); if (live() && aloft()) sit(S.ride, `${t('stayOn', { l: callName(S.ride.lift) })}.`); }
/** On a lift: until its next station nothing else counts. stay: at a middle station, and the way goes on with the same lift. */
function sit(ride, words) {
  const n = S.nav, q = S.net.nodes[ride.node], s = n.route.steps[0]; n.on = { ...ride, off: 0, left: metres(...here(), q.lon, q.lat), stay: s.k === 'lift' && s.lift === ride.lift.id && !s.rev && ride.lift.mid.includes(ride.node), seenAt: S.posAt };
  n.said.add('go0'); speak(n.on.stay ? `${t('stayIn', { l: callName(ride.lift) })}.` : `${words} ${spokenStep(s)}`);
}
const onText = (on) => t(on.stay ? 'stayIn' : 'stayOn', { l: liftName(on.lift) });
/** own: what belongs to this route, see kept() */
function begin(route, to, from = here(), own = kept()) {
  const end = to.type === 'poi' || to.type === 'spot' ? to.p : null;
  S.nav = { route, to, own, tracker: new Tracker(route.steps, { from, to: end }), step: 0, since: rome().min, said: new Set(), byHand: 0, tried: 0, homeAfter: own.homeAfter, warned: S.nav?.warned || new Set(), userAt: 0, weakAt: null, on: null, done: null, still: { p: S.pos ? here() : null, at: Date.now() } };
  S.nav.view = S.nav.tracker.view;
  mapRoute();
}
export function endNav() {
  // Ended before the destination, perhaps by a glove: the map offers to go on.
  const goal = saved.get('dest'); if (S.nav.done || goal?.date !== today()) saved.set('dest', null); else S.resume = goal;
  const reading = S.nav.done && !isOpen('navlist'); // it ends by itself after the arrival: leave an open page alone
  const other = aside(); // it ends by itself while another way is being looked at: that one stays
  hush(); if (!S.track && !nav.shares()) unpocket(); $('toast')?.remove(); S.nav = null; if (!other) { S.route = null; S.homeAfter = null; S.map?.setRoute(null); S.map?.setCurrent(null); } // the tracker or sharing goes on, and keeps the display lit: then the dark screen stays too
  if ($('pocket')) { $('pocketNote')?.replaceChildren(t('pocketPlain')); pocketText(); }
  keepAwake(!!S.track || !!$('pocket')); $('nav')?.remove(); $('navbar')?.remove(); delete document.documentElement.dataset.nav; S.map?.north();
  if (!reading) close(); setDock(); nav.ended();
}

/** The step being done now and the way into the next one. */
function current() {
  const n = S.nav, s = n.route.steps[n.step], x = n.route.steps[n.step + 1], turn = turnTo(s, x); if (aside()) return;
  S.map?.setCurrent(s, turn && x.line.length ? { line: x.line, icon: 'turn' } : null);
  const first = ringStart(n.route), d = first >= 0 && n.step > first ? saved.get('dest') : null; if (d && !d.rest) saved.set('dest', { ...d, rest: true }); // to go on later means the rest of the circuit
}
export function goStep(i, byHand = true) {
  const n = S.nav; i = Math.max(0, Math.min(n.route.steps.length - 1, i));
  if (byHand) { n.byHand = Date.now(); n.view = n.tracker.jump(i); n.view.joined = true; n.since = rome().min; hush(); for (const k of [...n.said]) if (+k.replace(/\D/g, '') >= i) n.said.delete(k); }
  n.step = i; mapRoute();
  const s = n.route.steps[i];
  if (byHand && s.line.length > 1 && !(S.follow && live())) S.map?.fit(s.line, room());
  show(true); nav.changed();
}

/** On foot or standing for the last seconds: a hut, a break, a queue. Null while there are too few positions to tell. */
const slowly = (n) => { const a = n.tracker.trail[0], secs = a ? (S.posAt - a.time) / 1000 : 0; return secs > 5 ? metres(...a.p, ...here()) < Math.max(secs * 1.5 + Math.min(S.pos.accuracy, 20), S.pos.accuracy * 2) : null; }; // the error of the position comes on top: a slow skier is not taken for somebody on foot
/** The minute at which a lift opens, while it is not open yet, or shut over lunch; otherwise null. */
const opens = (s) => { const now = rome().min, w = s.k === 'lift' ? liftWindow(liftOf(s.lift), today()) : null; return !w?.open || w.spans.some(([a, b]) => now >= a && now <= b) ? null : w.spans.map(([a]) => a).filter((a) => a > now).sort((a, b) => a - b)[0] ?? null; };
/** A new position while navigating. */
export function moved() {
  const n = S.nav; if (!n || !S.pos) return;
  if (n.done) { if (metres(...here(), ...n.done.p) > 150) endNav(); return; } // arrived: nobody is sent back to the piste
  if (n.blind && exact() && !unsure() && !S.sheet) place(n);
  if (n.placing) return;
  if (!n.still.p || metres(...here(), ...n.still.p) > 100 + S.pos.accuracy) n.still = { p: here(), at: Date.now() };
  if (S.ride) n.rode = S.ride; else if (n.rode && (S.posAt - n.rode.seen > 60000 || metres(...here(), ...stationOf(n.rode)) < 80)) n.rode = null;
  if (!aboard(n)) {
    const before = n.step, v = n.view = n.tracker.update(S.pos, S.posAt);
    n.weakAt = v.weak ? n.weakAt ?? Date.now() : null;
    if (v.step !== before) { n.since = rome().min; n.step = v.step; mapRoute(); }
    if (v.arrived) n.done = { p: here(), at: Date.now() };
    if (n.quiet && slowly(n) === false) { n.quiet = false; n.said.clear(); if (n.unsaid) { n.unsaid = false; speak(t('sayNew')); } } // skiing again after the break: now the first words are welcome
    // During a break beside the piste the position wanders: only a real move is a reason for another route.
    if (v.lost) { if (!n.from || metres(...here(), ...n.from) > 60) reroute(); } else if (!v.joined && S.ride && S.ride.seen - S.ride.since > 10000 && !n.route.steps.some((s) => s.lift === S.ride.lift.id)) reroute('ride'); else { // planned from a place in the air: it is a lift after all
      n.no = null; // back on the way by oneself
      const p = prompt(n.route.steps, v, n.said);
      if (p && (!n.quiet || p.kind === 'arrived')) voice(p);
    }
  }
  if (S.follow) camera();
  show(false); nav.changed();
}
const stationOf = (ride) => { const q = S.net.nodes[ride.node]; return [q.lon, q.lat]; };
/** Sitting on a lift that is not part of the route: the new way begins at its next station, until then nothing else counts. */
function aboard(n) {
  if (!n.on) return false;
  const q = S.net.nodes[n.on.node]; n.on.left = metres(...here(), q.lon, q.lat);
  n.on.off = project(n.on.lift.line, ...here()).d > Math.max(70, S.pos.accuracy) ? n.on.off + 1 : 0;
  if (S.ride?.lift === n.on.lift || S.pos.accuracy > 30) n.on.seenAt = S.posAt; // 40 seconds without any sign of a ride: it was none, or it is over
  const passed = S.ride?.lift === n.on.lift && S.ride.node !== n.on.node; // the phone slept through the middle station
  if (n.on.left > 60 && n.on.off < 4 && !passed && S.posAt - n.on.seenAt < 40000) return true;
  if (!n.on.stay) n.said.delete('go0'); n.on = null; n.view = n.tracker.jump(0);
  return false;
}
/** The next lift of the route, if its last ride is over by the clock, or if it is reported closed (then without a time). */
function shutLift() {
  const n = S.nav, i = n.route.steps.findIndex((s, j) => j >= n.step && s.k === 'lift' && !(j === n.step && n.view.riding)); if (i < 0 || i > n.step + 1) return null;
  const now = rome(), l = liftOf(n.route.steps[i].lift); if (closedNow(today()).closed.has(l.id)) return { l, to: null, i };
  if (!n.route.useHours) return null;
  const w = liftWindow(l, now.date), to = w.known ? (w.open ? w.to : 0) : UNKNOWN_HOURS[1];
  return now.min > to && now.date === n.route.date ? { l, to, i } : null;
}
/** Something still ahead is reported closed now, or the skier has marked it: another way at once, whatever page is open. */
export function recheck() {
  const n = S.nav; if (!n || working || n.done || n.on || !live()) return;
  const c = closedNow(today()), x = n.route.steps.find((s, i) => (i > n.step || (i === n.step && s.k === 'lift' && !n.view.riding)) && (s.k === 'lift' ? c.closed.has(s.lift) : s.k === 'piste' && s.legs.some((l) => l.e && (c.closedPistes.has(l.e.piste) || (S.net.pistes[l.e.piste].onlyOpen && !c.openPistes.has(l.e.piste))))));
  if (!x || n.shut === x) return;
  const why = `${x.k === 'lift' ? liftName(liftOf(x.lift)) : pisteName(pisteOf(x.piste))}: ${t(x.k === 'lift' ? 'repClosed' : 'repClosedP')}.`;
  n.shut = x; speak(why, true); reroute('shut', why);
}
/** The step as it is now: half way down a run only the rest of it counts, and whoever sits on a lift wants to know what comes after it. */
function sayNow(i) {
  const n = S.nav, v = n.view, s = n.route.steps[i], x = n.route.steps[i + 1]; if (v.step !== i || !v.joined || v.lost || !sure() || v.m < 60) return spokenStep(s);
  return s.k === 'lift' ? (x ? t('sayIn', { m: spokenDistance(v.left), x: lower(spokenStep(x, turnTo(s, x))) }) : t('sayIn', { m: spokenDistance(v.left), x: `${lower(t('arriveAt'))}: ${itemName(n.to)}.` })) : spokenStep({ ...s, len: v.left });
}
function voice(p) {
  const n = S.nav, steps = n.route.steps, shut = shutLift();
  if (p.kind === 'arrived') { speak(t('sayArrived', { n: itemName(n.to) })); navigator.vibrate?.([200, 100, 200]); return; }
  if (shut && shut.i === p.step) { speak(shut.to === null ? `${liftName(shut.l)}: ${t('repClosed')}.` : t('liftShut', { l: callName(shut.l), t: hm(shut.to) })); return; }
  const s = steps[p.step], turn = p.kind === 'go' ? null : turnTo(steps[p.step - 1], s);
  if (p.kind === 'go') { if (p.step > 0 || navWarning()?.key !== 'pass') speak(sayNow(p.step)); return; } // too late for the last pass: the first words are the warning, not "take the lift"
  const prev = steps[p.step - 1];
  if (p.kind === 'near') navigator.vibrate?.(120);
  speak(prev.k === 'lift' ? t('sayOff', { x: lower(spokenStep(s, turn)) }) : t('sayIn', { m: spokenDistance(p.m), x: lower(spokenStep(s, turn)) }));
}

/** Follow camera: the way ahead points up, closer when something is about to happen. */
/** tapped: asked for with the position button, so it always moves. */
export function camera(ms = 1000, tapped = false) {
  const n = S.nav; if (!S.map || !S.pos || $('pocket') || !S.map.inArea(here())) return;
  const v = n.view, ahead = v.joined && !v.lost && !v.off && !n.on ? n.tracker.ahead : null, s = n.route.steps[n.step];
  const bearing = ahead && ahead.bearing !== null && s.k !== 'reach' ? ahead.bearing : S.pos.course;
  const zoom = Date.now() - n.userAt < 15000 ? null : s.k === 'lift' || n.on ? 14.6 : v.left < 350 ? 16.2 : 15.5; // zoomed with two fingers a moment ago: that stays
  const goal = s.k === 'reach' && !n.on ? walkTo() : null; if (goal && !aside()) S.map.setWalk([[here(), goal]]);
  if (goal && metres(...here(), ...goal) > 25) { if (zoom !== null || tapped) S.map.frame([here(), goal], room(), 16.8, ms); return; } // on foot one has to see where to: both in the picture
  S.map.track(here(), { bearing: bearing ?? null, zoom, ms, ...room() });
}
/** Where the walk of this step leads: to the first lift or piste, or to the door. */
const walkTo = () => { const n = S.nav; return n.route.steps[n.step + 1]?.line[0] || n.to.p || null; };

/** Minutes behind (+) or ahead (-) of the plan. A plan for another time is shown as planned. */
export function navDelta() {
  const n = S.nav, s = n.route.steps[n.step], now = rome();
  if (now.date !== n.route.date || now.min < n.route.depart - 90 || n.on) return 0;
  if (sure() && n.view.joined && s.k !== 'reach') {
    const done = Math.max(0, Math.min(1, 1 - n.view.left / Math.max(s.len, 1))), ride = s.k === 'lift' ? s.legs[0].ride : 0;
    // Waiting for a lift: time already spent in the queue counts once it exceeds the plan.
    const at = s.k === 'lift' ? (done > 0.03 ? s.t1 - ride * (1 - done) : Math.min(now.min - n.since + s.t0, s.t1 - ride)) : s.t0 + (s.t1 - s.t0) * done;
    return now.min - at;
  }
  return now.min - (s.t0 + Math.max(0, Math.min(now.min - n.since, s.t1 - s.t0)));
}
/** Where the plan's own clock stands now. */
function navAt() { const n = S.nav, now = rome(), d = navDelta(); return now.date === n.route.date && now.min >= n.route.depart - 90 ? now.min - d : n.route.steps[n.step].t0; }
export function navPass() {
  const n = S.nav, d = navDelta(), at = navAt(), c = crossings(n.route.legs).filter((x) => x.time >= at - 1);
  return c.length ? { ...c[c.length - 1], time: c[c.length - 1].time + d } : null;
}
/** An estimate that moves back and forth by a minute only draws the eye: to the next five minutes. */
const about = (min) => { const n = S.nav; if (n.about === undefined || min > n.about || n.about - min > 7) n.about = Math.ceil(min / 5) * 5; return hm(n.about); }; // and it stands still while the estimate wavers around a step
/** Already on the way home there is nothing to turn back to. */
const homeward = () => { const i = homeItem(), to = S.nav.to; return !!i && !S.nav.route.tour && to.type === i.type && to.id === i.id; };
const lateText = (p) => t(homeward() ? 'passLateHome' : 'passLateText', { p: t(`over_${p.pass}`), t: about(p.time) }), lateSay = () => t(homeward() ? 'sayLateHome' : 'sayLate');
/** The one warning that matters most while moving: a late pass still ahead, then a lift about to close. Never a push over the pass. */
/** The friend one is on the way to is somewhere else now: that stays on the screen, and is itself the button for the new way. text: what has happened, null: back at the goal; off: there is no new place. True if it was said. */
export function movedAway(text, off = false) { const n = S.nav; if (!n || (n.gone || null) === text || (n.done && text)) return false; n.gone = text; n.goneOff = off; if (text) { navigator.vibrate?.([200, 100, 200]); speak(text); announce(text); } show(true); return !!text; }
export function navWarning() {
  const n = S.nav; if (n.done) return null;
  const d = navDelta(), miss = n.route.useHours && missedLift(n.route.legs, n.route.date, d, navAt()), now = rome();
  const after = n.homeAfter, list = [navPass(), after && after.ok && after.pass ? { ...after.pass, time: after.pass.time + d, home: true } : null].filter(Boolean).sort((a, b) => b.time - a.time), p = list[0];
  if (miss) {
    const v = { l: liftName(miss.lift), t: hm(miss.time) }, over = now.date === n.route.date && now.min > miss.time;
    if (!over && p && p.time > DEADLINE) return { level: 'late', key: 'pass', head: t('passLate'), text: `${lateText(p)} ${t('closesAt', v)}`, say: lateSay() };
    // Hurrying only helps for the lift that comes next.
    const next = n.route.steps.find((s, i) => i >= n.step && s.k === 'lift' && !(i === n.step && n.view.riding)), k = over ? 'liftShut' : next && next.lift === miss.lift.id ? 'missLift' : 'missLater';
    return { level: 'late', key: k + miss.lift.id, head: t(k, v), say: t(k, { ...v, l: callName(miss.lift) }) };
  }
  if ((n.lateNow = !!p && p.time > DEADLINE - (n.lateNow ? 5 : 0))) return { level: 'late', key: 'pass', head: t('passLate'), text: lateText(p), say: lateSay() }; // the pass ahead comes before what follows after the arrival
  if (after && !after.ok && !apart(after) && homeItem()) return { level: 'late', key: 'home', head: t('homeAfterNo', { h: homeName() }) };
  if (p && p.time > CAUTION) return { level: 'caution', key: 'tight', head: t('passCaution', { p: t(`over_${p.pass}`), t: about(p.time) }) };
  return null;
}

/** A lift on the way has closed, or there is no way: a time of arrival would be invented. */
const ended = () => !!S.nav.no || !!shutLift() || /^liftShut/.test(navWarning()?.key || '');

// ---------------------------------------------------------------- a new way when the skier has left the route
let working = false;
/** There is no way: the card says why, the voice says it once, whichever lifts or metres are behind the same sentence. */
function noWay(n, r, byHand = false) {
  const { text } = failText(r, true), key = r.reason + text.replace(/\d+/g, ''); n.finding = false;
  if (byHand !== 'shut') { n.no = r; n.noAt = here(); }
  if (byHand || key !== n.why) speak(text);
  if (byHand) toast(text, 8000); // still on the old way: its card stays, the answer stands beside it
  n.why = key; show(true);
}
export async function reroute(byHand = false, why = '') {
  const n = S.nav, since = Date.now() - (n?.tried || 0); if (!n) return;
  if (working) { if (byHand === true) { n.wanted = true; close(); toast(t('finding'), 15000); } return; } // the answer follows as soon as the running search has ended
  // Without a way out: try again quietly, after a minute or some distance.
  if ((!byHand || byHand === 'ride') && (since < 15000 || (n.no && since < 60000 && metres(...here(), ...n.noAt) < 150))) return;
  const calm = !byHand && (n.view.joined || n.quiet) && slowly(n); working = true; n.tried = Date.now();
  try {
    if (byHand === true) { close(); toast(t('finding'), 15000); if (!(await needPosition())) { if (S.gps !== 'off') toast(t('gpsFail'), 7000); return; } } else if (!byHand && !n.no) { n.finding = true; if (n.view.joined && !calm) speak(t('sayLost'), true); show(true); }
    if (navigator.onLine && S.nav === n) await Promise.race([status.refresh(), new Promise((r) => setTimeout(r, 1200))]);
    if (S.nav !== n) return; const at = n.to.now?.(), to = at ? { ...n.to, ...at } : n.to; // a friend: where they are now
    // On a lift nobody can turn round: plan from the next station.
    const ride = byHand === true || byHand === 'ride' ? (live() ? S.ride : null) : ridingLift(S.net, n.tracker.trail) || (n.rode && project(n.rode.lift.line, ...here()).d < Math.max(180, S.pos.accuracy * 3) ? n.rode : null), now = rome(), o = options(now.date, now.min + (ride ? Math.ceil(ride.left) : 0));
    if (byHand === 'ride' && !ride) return;
    const from = ride ? { type: 'gps', p: [S.net.nodes[ride.node].lon, S.net.nodes[ride.node].lat], z: S.net.nodes[ride.node].ele } : placeOf({ type: 'gps' });
    if (!from) return;
    let r = null;
    if (n.route.tour) { // keep the lifts of the circuit that are still ahead
      const all = tourLifts(S.net, n.route.tour), sequence = n.route.steps.slice(n.step).filter((s) => s.k === 'lift').map((s) => all.find((x) => x.l.id === s.lift)).filter(Boolean);
      const go = (x) => { const q = S.net.nodes[x.rev ? x.l.b : x.l.a], y = planRoute(S.net, S.adj, from, { type: 'poi', kind: 'station', p: [q.lon, q.lat] }, { ...o, quiet: true }); return y.ok ? y.arrive : y.reason === 'near' ? o.min : Infinity; };
      while (sequence.length > 1 && go(sequence[1]) <= go(sequence[0])) sequence.shift();
      r = planSellaronda(S.net, S.adj, n.route.tour, from, to, { ...o, sequence });
    }
    if (!r || !r.ok) r = planRoute(S.net, S.adj, from, to, o);
    if (!r.ok) { noWay(n, r, byHand === 'ride' ? false : byHand); return; }
    const longer = r.arrive - (n.route.arrive + navDelta()) > 30 ? `${t('sayLonger', { t: hm(r.arrive) })}` : ''; // hours longer: said at once, so that one can choose something else
    const own = { ...n.own, route: r, routeTo: to, routeAt: from.p, routeRide: ride, homeAfter: afterHome(r, to) }; if (!aside()) Object.assign(S, own); begin(r, to, here(), own); if (n.goneOff && !at) Object.assign(S.nav, { gone: n.gone, goneOff: true }); S.nav.tried = Date.now(); S.nav.from = here(); S.nav.quiet = calm && !ride; S.nav.unsaid = S.nav.quiet;
    if (ride) { sit(ride, `${t('sayStayOn', { l: callName(ride.lift) })} ${longer}`.trim()); if (longer) toast(`${why} ${longer}`.trim(), 8000); } else { if (byHand || longer) toast(`${why} ${longer || t('newRoute')}`.trim(), why || longer ? 8000 : 2500); if (!S.nav.quiet) speak(`${t('sayNew')} ${longer} ${spokenStep(r.steps[0])}`.replace('  ', ' ')); }
    S.nav.said.add('go0'); show(true); nav.changed();
  } finally {
    working = false; if (!n.wanted && $('toast')?.textContent === t('finding')) $('toast').remove();
    if (S.nav === n && n.wanted) { n.wanted = false; reroute(true); }
  }
}

// ---------------------------------------------------------------- what is on the screen
function card() {
  const n = S.nav, v = n.view, steps = n.route.steps, s = steps[n.step], x = steps[n.step + 1], on = sure(), shut = shutLift(), kids = [];
  const big = (sign, far, what, sub) => h('div', { class: 'main' }, sign, h('div', { class: 'words' }, far && h('div', { class: 'far', id: 'navFar' }, far), h('div', { class: 'what', id: 'navText' }, what), sub && h('div', { class: 'sub' }, sub)));
  const now = (y, extra) => h('button', { class: 'now', id: 'navNow', onclick: () => open('navlist') }, y.sign, h('span', {}, h('em', {}, `${extra} `), y.name || y.title), svg('next', 20));
  if (n.done) return [big(h('span', { class: 'sign xl goal' }, svg('flag', 46)), null, t('arrived'), n.gone || itemName(n.to)), h('div', { class: 'steer' }, n.gone && !n.goneOff && h('button', { id: 'follow', onclick: () => reroute(true) }, svg('refresh', 24), t('movedNew')), h('button', { id: 'navDone', onclick: endNav }, svg('check', 26), t('end')))];
  if (n.on) return [big(h('span', { class: 'sign lift xl' }, svg(LIFT_ICON[n.on.lift.type] || 'chair', 48)), dist(n.on.left), onText(n.on)), !n.on.stay && now(stepText(s, 's'), `${t('thenT')}:`)];
  if (n.finding && v.lost) return [big(h('span', { class: 'turn' }, svg('refresh', 46)), null, t('offRoute'))];
  if (v.lost && n.no) return [big(h('span', { class: 'turn' }, svg('warn', 46)), null, t(n.no.reason === 'near' ? 'arriveAt' : 'noWayHere'), failText(n.no, true).text), h('div', { class: 'steer' }, h('button', { id: 'recalc', onclick: () => reroute(true) }, svg('refresh', 24), t('recalc')), h('button', { onclick: () => open('sos') }, svg('phone', 24), t('sos')))];
  // Nobody is told to take a lift that has closed for the day.
  if (shut) { const y = stepText(steps[shut.i], 'xl'); return [big(y.sign, null, y.name, shut.to === null ? t('repClosed') : `${cap(t('shutSince', { t: hm(shut.to) }))}. ${t('homeNoText')}`), h('div', { class: 'steer' }, h('button', { id: 'recalc', onclick: () => reroute(true) }, svg('refresh', 24), t('recalc')))]; }
  if (on && v.joined && !v.lost) { // the next action is the headline, what one is on now stands below
    const atLift = s.k === 'lift' && !v.riding && v.m < 45;
    if (x && !atLift) {
      const turn = turnTo(s, x), y = stepText(x, turn ? 's' : 'xl');
      const sign = turn ? h('span', { class: 'turn' }, svg(turnIcon(turn), 50, 2.8), y.sign) : y.sign;
      kids.push(big(sign, dist(v.left), turn ? `${turnWord(turn)}: ${lower(y.title)}` : s.k === 'lift' ? `${t('exitTop')} ${lower(y.title)}` : y.title, y.sub), now(stepText(s, 's'), `${t('nowOn')}:`));
    } else if (atLift) { const y = stepText(s, 'xl'); kids.push(big(y.sign, null, y.title, opens(s) ? t('liftOpens', { t: hm(opens(s)) }) : y.sub)); if (x) kids.push(now(stepText(x, 's'), `${t('thenT')}:`)); } else kids.push(big(h('span', { class: 'sign xl goal' }, svg('flag', 46)), dist(v.left), itemName(n.to), t('arriveAt')), now(stepText(s, 's'), `${t('nowOn')}:`));
  } else { // no position yet, or not yet on the route: the step as planned
    const y = stepText(s, 'xl'), first = n.tracker.track[n.step].line?.[0], gap = on ? v.away ?? (first ? metres(...here(), ...first) : null) : null, away = gap !== null && gap > 60 ? dist(gap) : null;
    kids.push(big(y.sign, away, away ? t('goStart') : y.title, away ? y.title : [y.sub, s.k !== 'lift' && !on ? '' : null].filter(Boolean).join('')));
    if (x) kids.push(now(stepText(x, 's'), `${t('thenT')}:`));
    if (on && away) kids.push(h('div', { class: 'steer' }, h('button', { id: 'recalc', onclick: () => reroute(true) }, svg('refresh', 24), t('routeHere')), h('button', { id: 'navNext', onclick: () => goStep(n.step + 1) }, t('nextStep'), svg('next', 24))));
  }
  if (!on) kids.push(h('div', { class: 'sub', role: 'status' }, live() ? t(S.pos.accuracy > 1000 ? 'roughGps' : 'weakHand') : S.gps === 'wait' ? t('waitGps') : S.pos ? t('gpsStale', { n: Math.max(1, Math.round((Date.now() - S.posAt) / 60000)) }) : t('byHand')), h('div', { class: 'steer' }, h('button', { id: 'navPrev', disabled: n.step === 0, 'aria-label': t('prevStep'), onclick: () => goStep(n.step - 1) }, svg('prev', 26)), n.step === steps.length - 1 ? h('button', { id: 'navNext', onclick: finishByHand }, svg('flag', 24), t('end')) : h('button', { id: 'navNext', onclick: () => goStep(n.step + 1) }, t('nextStep'), svg('next', 26))));
  else if (v.weak) kids.push(h('div', { class: 'sub', role: 'status' }, t('weakGps')));
  return kids;
}
function setVoice(on) { const n = S.nav; S.voice = on; saved.set('voice', on); if (on) { unlock(); say(sayNow(n.step)); } else hush(); show(true); }
function bar() {
  const n = S.nav, arrive = n.route.arrive + navDelta(), left = Math.max(1, Math.round(arrive - (navAt() + navDelta()))), long = left >= 60 ? `${Math.floor(left / 60)} h ${String(left % 60).padStart(2, '0')}` : `${left} ${t('min')}`;
  const known = !ended(), done = n.done && hm(rome(new Date(n.done.at)).min);
  return [h('button', { class: 'eta', id: 'navList', 'aria-label': t('steps'), onclick: () => open('navlist') }, h('b', {}, done || (known ? hm(arrive) : '–')), !done && known ? h('small', { class: 'line' }, h('span', {}, long), h('span', {}, ` ${dist(n.tracker.remaining)}`)) : h('small', {}, t(done ? 'arriveT' : 'arriveNo'))),
    h('button', { class: 'round', id: 'navVoice', 'aria-pressed': String(S.voice), 'aria-label': t(S.voice ? 'voiceOn' : 'voiceOff'), onclick: () => setVoice(!S.voice) }, svg(S.voice ? 'voice' : 'mute', 26)),
    h('button', { class: 'round sos', id: 'navSos', 'aria-label': t('sosTitle'), onclick: () => open('sos') }, h('b', {}, 'SOS')), h('button', { class: 'round', id: 'navPocket', 'aria-label': t('pocket'), onclick: pocket }, svg('pocket', 26)),
    !n.done && h('button', { id: 'navEnd', onclick: endNav }, t('end'))]; // after the arrival the card has the only button that ends it
}
export function show(force) {
  const n = S.nav; if (!n) return;
  let top = $('nav'), low = $('navbar');
  if (!top) { top = h('div', { id: 'nav' }, h('div', { class: 'glass night card', id: 'navCard' }), h('div', { id: 'navWarn' })); low = h('div', { id: 'navbar' }, h('div', { class: 'glass', id: 'navBar' }), h('div', { class: 'credit' }, h('span', {}, t('signsShort')), h('button', { onclick: () => open('about') }, '© OpenStreetMap'))); $('ui').prepend(top, low); force = true; }
  const v = n.view, warn = navWarning(), w = warn && /^liftShut/.test(warn.key) && shutLift() ? null : warn, on = sure(), arrive = Math.round(n.route.arrive + navDelta());
  // Redraw only what changed, so that a tap is never lost under the finger.
  const key = [n.step, dist(v.left), v.joined, v.lost, v.weak, !!n.done, n.gone, v.riding, v.m < 45, !!n.finding, n.no && n.why, on, live(), n.on && dist(n.on.left), shutLift()?.i, opens(n.route.steps[n.step]), S.gps, v.away !== null && v.away > 60 ? dist(v.away) : '', force ? Math.random() : ''].join();
  fill($('navCard'), key, card);
  const text = $('navText').textContent; if (text !== n.read) { n.read = text; announce(text); } // for a screen reader: each instruction once, not every ten metres
  const gone = !n.done && n.gone; fill($('navWarn'), [w ? w.key + w.head + (w.text || '') : '', gone].join(), () => [w && h('div', { class: `glass note ${w.level}`, role: 'alert' }, svg('warn', 28), h('span', { class: 'grow' }, w.head, w.text && h('small', {}, w.text))), gone && (n.goneOff ? h('div', { class: 'glass note', id: 'goneOff' }, svg('flag', 28), h('span', { class: 'grow' }, gone)) : h('button', { class: 'glass note', id: 'follow', onclick: () => reroute(true) }, svg('friends', 28), h('span', { class: 'grow' }, gone, h('small', {}, t('movedTap'))), svg('refresh', 22)))].filter(Boolean));
  fill($('navBar'), [arrive, Math.round(navAt()), dist(n.tracker.remaining), S.voice, !!n.done, ended()].join(), bar);
  if (!w && navPass()?.time <= CAUTION) n.warned.delete('pass'); // well in time again: falling behind a second time is said again
  if (warn?.say && !n.warned.has(warn.key)) { n.warned.add(warn.key); navigator.vibrate?.([300, 120, 300]); speak(warn.say); }
  if ($('pocket')) pocketText();
  if (isOpen('navlist') && force) redraw('navlist');
  requestAnimationFrame(setDock);
}
/** The last step done by hand counts as the arrival. */
function finishByHand() { S.nav.done = { p: S.pos ? here() : S.nav.to.p, at: Date.now() }; endNav(); }
/** In the evening, an hour after the last lift, and not moved for half an hour: the guidance was forgotten. It would keep the position and the screen on all night. */
function forgotten(n) {
  const now = rome(), last = Math.max(LAST, ...n.route.steps.filter((s) => s.k === 'lift').map((s) => liftWindow(liftOf(s.lift), n.route.date).to || 0));
  if (now.date > n.route.date && now.min > 240) return true; // yesterday's
  return now.date === n.route.date && now.min > Math.max(offAt(), last + 60) && Date.now() - n.still.at > 1800000;
}
const LAST = 16 * 60;
/** The phone was locked and is in the hand again: whoever looks at it is using it. */
export const awake = () => { if (S.nav) S.nav.still.at = Date.now(); };
/** Every few seconds: arrivals end by themselves, the map goes back to the skier. */
export function beat() {
  const n = S.nav; if ((n.done && Date.now() - n.done.at > 300000) || forgotten(n)) { endNav(); return; }
  if (navigator.onLine && !status.current && Date.now() - (n.asked || 0) > 300000) { n.asked = Date.now(); status.refresh(); }
  recheck(); released();
}
/** A look ahead on the map, without telling the guide anything. */
function lookAt(s) { S.sheet && close(); if (s.line.length < 2) return; S.nav.userAt = Date.now(); S.follow = false; S.map?.fit(s.line, room()); nav.changed(); }

PAGES.navlist = () => {
  const n = S.nav; if (!n) return { title: '', body: [] };
  const d = navDelta(), on = sure(), time = ended() ? () => null : hm;
  return { title: t('steps'), sub: itemName(n.to), body: [
    !on && box('', 'locate', '', t('tapHere')),
    cells(n.route.steps.map((s, i) => { const x = stepText(s); return row({ sign: x.sign, title: x.title, sub: x.sub, right: i < n.step ? svg('check', 22) : time(s.t0 + d), rightSub: on ? null : t('stepHere'), more: false, onclick: () => { if (on) { lookAt(s); return; } close(); goStep(i); }, attrs: { 'aria-current': i === n.step ? 'step' : null } }); }), row({ sign: h('span', { class: 'sign goal' }, svg('flag', 24)), title: itemName(n.to), right: time(n.route.arrive + d), more: false, onclick: close })),
    cells(toggle('navSay', S.voice, t('voiceSet'), S.voice ? t('silent') : null, (v) => { setVoice(v); redraw(); })), btn('', t('recalc'), () => reroute(true), 'refresh', { id: 'recalc' }), btn('', t('sosTitle'), () => open('sos'), 'phone')],
    after: (el, fresh) => { if (fresh) showRow(el, el.querySelector('[aria-current=step]'), 130); } }; // opens where one is, not at the start of the day
};

/** What comes next, with the way to turn: "Keep left: red piste Gardena". */
function into(s, x) { const turn = turnTo(s, x), y = stepText(x).title; return turn ? `${turnWord(turn)}: ${lower(y)}` : y; }
// ---------------------------------------------------------------- pocket mode: dark, big, safe against gloves and pockets
function pocketText() {
  if (!S.nav) { const x = pocketWords(); fill($('pocketText'), x.join('|'), () => [h('div', { class: 'far' }, x[0]), h('div', { class: 'what' }, x[1]), x[3] && h('p', { class: 'box caution' }, svg('warn', 26), h('span', {}, h('b', {}, x[3]))), x[2] && h('p', {}, x[2])]); return; }
  const n = S.nav, steps = n.route.steps, x = steps[n.step + 1], v = n.view, s = steps[n.step], w = navWarning(), on = sure() && v.joined && !v.lost, arrive = n.done || ended() ? '' : `${t('arriveT')} ${hm(n.route.arrive + navDelta())}`;
  // The same instruction as on the card: at the bottom of a lift it is that lift, not what comes after it, and never one that has closed.
  const shut = shutLift(), atLift = s.k === 'lift' && !v.riding && v.m < 45;
  const far = n.done || n.no || shut || atLift ? '' : n.on ? dist(n.on.left) : on ? dist(v.left) : '';
  const what = n.done ? t('arrived') : n.on ? onText(n.on) : n.no ? t('noWayHere') : n.finding ? t('offRoute') : shut ? `${stepText(steps[shut.i]).name}: ${shut.to === null ? t('repClosed') : t('shutSince', { t: hm(shut.to) })}` : x && on && !atLift ? into(s, x) : stepText(s).title;
  fill($('pocketText'), [far, what, arrive, w && w.head, n.gone].join('|'), () => [h('div', { class: 'far' }, far), h('div', { class: 'what' }, what), w && h('p', { class: `box ${w.level}` }, svg('warn', 26), h('span', {}, h('b', {}, w.head), w.text && h('small', {}, w.text))), n.gone && h('p', { class: 'box' }, svg('friends', 26), h('span', {}, h('b', {}, n.gone))), arrive && h('p', {}, arrive)]);
}
let pocketWords = () => ['', ''];
/** Without guidance the dark screen shows the time and what goes on; words(): [big, middle, small]. */
export function setPocket(words) { pocketWords = words; }
export function pocketBeat() { if (!S.nav && $('pocket')) pocketText(); }
export function pocket() {
  if ($('pocket')) return; unlock(); if (!S.nav) keepAwake(true).then((on) => { if (!on && !S.nav && $('pocket')) $('pocketNote')?.replaceChildren(t('screenOffPlain')); });
  const hold = h('button', { id: 'pocketOff' }, h('i', {}), h('span', {}, t('pocketHint')));
  // An iPhone takes a long touch away for itself (a "cancel" while the finger is still down), and a glove loses contact for moments: neither counts as letting go.
  let timer = null, off = null, at = 0;
  const down = () => { clearTimeout(off); if (timer) return; at = performance.now(); hold.classList.add('hold'); timer = setTimeout(unpocket, 900); };
  const up = () => { clearTimeout(off); off = setTimeout(() => { clearTimeout(timer); timer = null; hold.classList.remove('hold'); }, 350); };
  hold.addEventListener('touchstart', (e) => { e.preventDefault(); down(); }, { passive: false }); // and no tap on what lies below once it is open
  hold.addEventListener('touchend', () => { up(); letGo(); });
  hold.addEventListener('touchcancel', () => { if (performance.now() - at < 350) up(); }); // sooner than its long touch: a palm or the inside of a pocket
  hold.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') down(); });
  for (const e of ['pointerup', 'pointerleave']) hold.addEventListener(e, (x) => { if (x.pointerType !== 'touch') up(); });
  hold.addEventListener('keydown', (e) => { if (e.key === 'Enter') unpocket(); });
  document.documentElement.dataset.pocket = '';
  $('ui').append(h('div', { id: 'pocket' }, h('div', { id: 'pocketText' }), h('div', {}, h('p', { id: 'pocketNote' }, t(!S.nav ? 'pocketPlain' : S.voice ? 'pocketNote' : 'pocketMute')), h('div', { style: 'height:14px' }), hold)));
  pocketText();
}
export function unpocket(seen = false) {
  // The finger that held the button is still on the glass: it is not meant for what lies below. Nothing is in the way when the screen opens by itself.
  const dark = $('pocket'), hold = $('pocketOff'); if (seen === true || !hold?.classList.contains('hold')) dark?.remove(); else { const veil = h('div', { style: 'position:fixed;inset:0;z-index:9' }), off = () => veil.remove(); dark.replaceWith(veil); setTimeout(off, 500); hold.addEventListener('touchend', () => setTimeout(off, 60), { once: true }); }
  delete document.documentElement.dataset.pocket; S.map?.hold(null); if (!S.nav) keepAwake(!!S.track); else if (S.follow) camera(0);
}

/** The map was moved by hand: give it back after a while without touching. */
export function released() { const n = S.nav; if (n && !S.follow && live() && Date.now() - n.userAt > 15000 && !S.sheet) { S.follow = true; camera(); nav.changed(); } }
