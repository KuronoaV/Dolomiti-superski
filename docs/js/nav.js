// Live navigation: follows the position along the route, says what comes next, finds a new way when the skier leaves it.
import { S, $, saved, today, liftName, itemName, stale, homeName, homeItem } from './core.js';
import { Tracker, turnTo, ridingLift, prompt } from './guide.js';
import { planRoute, planSellaronda } from './plan.js';
import { tourLifts, crossings, missedLift, DEADLINE, CAUTION } from './tour.js';
import { rome, hm } from './time.js';
import { t } from './i18n.js';
import { h, svg, dist, fill } from './ui.js';
import { open, close, toast, setDock, redraw, isOpen, btn, cells, row, quiet, PAGES } from './sheet.js';
import { startGps, needPosition, keepAwake, startCompass } from './gps.js';
import { options, placeOf, afterHome, status } from './plans.js';
import { stepText, spokenStep, spokenDistance, turnWord, turnIcon, lower } from './words.js';
import { say, unlock, hush, hasVoice } from './voice.js';
import { failText } from './pages.js';

/** set by app.js */
export const nav = { changed() {}, ended() {} };
const live = () => S.gps === 'on' && S.pos && !stale();
const speak = (x, urgent) => { if (S.voice) say(x, urgent); };

export function startNav() {
  if (!S.route) return;
  unlock(); if (S.voice && !hasVoice()) setTimeout(() => { if (S.nav && !hasVoice()) toast(t('noVoice'), 6000); }, 1500);
  S.resume = null; saved.set('dest', S.route.tour ? { date: today(), tour: S.route.tour } : { date: today(), type: S.routeTo.type, id: S.routeTo.id });
  begin(S.route, S.routeTo);
  keepAwake(true); close(); startGps(true); startCompass(true);
  document.documentElement.dataset.nav = '';
  S.map?.setPicked(null); show(true); nav.changed();
  if (S.pos) moved();
}
function begin(route, to, at = 0) {
  const from = S.pos ? [S.pos.lon, S.pos.lat] : null, end = to.type === 'poi' ? to.p : null;
  S.nav = { route, to, tracker: new Tracker(route.steps, { from, to: end, at }), step: at, since: rome().min, said: new Set(), byHand: 0, tried: 0, homeAfter: S.homeAfter, warned: S.nav?.warned || new Set(), userAt: 0 };
  S.nav.view = S.nav.tracker.view;
  S.map?.setRoute(route, at); current();
}
export function endNav() {
  hush(); unpocket(); S.nav = null; S.route = null; S.homeAfter = null; saved.set('dest', null);
  S.map?.setRoute(null); S.map?.setCurrent(null); keepAwake(false); $('nav')?.remove(); $('navbar')?.remove(); delete document.documentElement.dataset.nav;
  close(); setDock(); nav.ended();
}

/** The step being done now and the way into the next one. */
function current() {
  const n = S.nav, s = n.route.steps[n.step], x = n.route.steps[n.step + 1], turn = turnTo(s, x);
  S.map?.setCurrent(s, turn && x.line.length ? { line: x.line, icon: 'turn' } : null);
}
export function goStep(i, byHand = true) {
  const n = S.nav; i = Math.max(0, Math.min(n.route.steps.length - 1, i));
  if (byHand) { n.byHand = Date.now(); n.view = n.tracker.jump(i); n.view.joined = true; n.since = rome().min; hush(); for (const k of [...n.said]) if (+k.replace(/\D/g, '') >= i) n.said.delete(k); }
  n.step = i; S.map?.setRoute(n.route, i); current();
  const s = n.route.steps[i];
  if (byHand && s.line.length > 1 && !(S.follow && live())) S.map?.fit(s.line, 220, 260);
  show(true); nav.changed();
}

/** A new position while navigating. */
export function moved() {
  const n = S.nav; if (!n || !S.pos) return;
  const before = n.step, v = n.view = n.tracker.update(S.pos, S.posAt);
  if (v.step !== before) { n.since = rome().min; n.step = v.step; S.map?.setRoute(n.route, v.step); current(); }
  if (v.lost) reroute();
  else {
    const p = prompt(n.route.steps, v, n.said);
    if (p) voice(p);
  }
  if (S.follow) camera();
  show(false); nav.changed();
}
function voice(p) {
  const n = S.nav, steps = n.route.steps;
  if (p.kind === 'arrived') { speak(t('sayArrived', { n: itemName(n.to) })); navigator.vibrate?.([200, 100, 200]); return; }
  const s = steps[p.step], turn = p.kind === 'go' ? null : turnTo(steps[p.step - 1], s);
  if (p.kind === 'go') { speak(spokenStep(s)); return; }
  const prev = steps[p.step - 1];
  if (p.kind === 'near') navigator.vibrate?.(120);
  speak(prev.k === 'lift' ? t('sayOff', { x: lower(spokenStep(s, turn)) }) : t('sayIn', { m: spokenDistance(p.m), x: lower(spokenStep(s, turn)) }));
}

/** Follow camera: the way ahead points up, closer when something is about to happen. */
export function camera(ms = 1000) {
  const n = S.nav; if (!S.map || !S.pos || $('pocket')) return;
  const v = n.view, here = [S.pos.lon, S.pos.lat], ahead = v.joined && !v.lost && !v.off ? n.tracker.ahead : null, s = n.route.steps[n.step];
  const bearing = ahead && ahead.bearing !== null && s.k !== 'reach' ? ahead.bearing : S.pos.course;
  const zoom = s.k === 'lift' ? 14.6 : s.k === 'reach' && !v.joined ? 14.8 : v.left < 350 ? 16.2 : 15.5;
  const top = $('nav')?.getBoundingClientRect().bottom || 0, bar = $('navbar'), bottom = bar ? innerHeight - bar.getBoundingClientRect().top : 0;
  S.map.track(here, { bearing: bearing ?? null, zoom, top, bottom, ms });
}

/** Minutes behind (+) or ahead (-) of the plan. A plan for another time is shown as planned. */
export function navDelta() {
  const n = S.nav, s = n.route.steps[n.step], now = rome();
  if (now.date !== n.route.date || now.min < n.route.depart - 90) return 0;
  if (live() && n.view.joined && s.k !== 'reach') {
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
/** The one warning that matters most while moving: a lift about to close, then the last pass. */
export function navWarning() {
  const n = S.nav, d = navDelta(), miss = n.route.useHours && missedLift(n.route.legs, n.route.date, d, navAt());
  if (miss) return { level: 'late', key: `m${miss.lift.id}`, head: t('missLift', { l: liftName(miss.lift), t: hm(miss.time) }), say: t('missLift', { l: miss.lift.name || liftName(miss.lift), t: hm(miss.time) }) };
  const after = n.homeAfter, list = [navPass(), after && after.ok && after.pass ? { ...after.pass, time: after.pass.time + d, home: true } : null].filter(Boolean).sort((a, b) => b.time - a.time);
  if (after && !after.ok && homeItem()) return { level: 'late', key: 'home', head: t('homeAfterNo', { h: homeName() }) };
  const p = list[0]; if (!p) return null;
  if (p.time > DEADLINE) return { level: 'late', key: 'pass', head: t('passLate'), text: t('passLateText', { p: p.name, t: hm(p.time) }), say: t('sayLate') };
  if (p.time > CAUTION) return { level: 'caution', key: 'tight', head: t('passCaution', { p: p.name, t: hm(p.time) }) };
  return null;
}

// ---------------------------------------------------------------- a new way when the skier has left the route
let working = false;
export async function reroute(byHand = false) {
  const n = S.nav; if (!n || working || (!byHand && Date.now() - n.tried < 15000)) return;
  working = true; n.tried = Date.now();
  try {
    if (byHand) { close(); if (!(await needPosition())) { toast(t('needGps')); return; } } else { n.finding = true; speak(t('sayLost'), true); show(true); }
    if (navigator.onLine && S.nav === n) await Promise.race([status.refresh(), new Promise((r) => setTimeout(r, 1200))]);
    if (S.nav !== n) return;
    // On the wrong lift nobody can turn round: plan from the next station.
    const ride = byHand ? null : ridingLift(S.net, n.tracker.trail), now = rome(), o = options(now.date, now.min + (ride ? Math.ceil(ride.lift.min / 2) : 0));
    const from = ride ? { type: 'gps', p: [S.net.nodes[ride.node].lon, S.net.nodes[ride.node].lat] } : placeOf({ type: 'gps' });
    if (!from) return;
    let r = null;
    if (n.route.tour) { // keep the lifts of the circuit that are still ahead
      const all = tourLifts(S.net, n.route.tour), sequence = n.route.steps.slice(n.step).filter((s) => s.k === 'lift').map((s) => all.find((x) => x.l.id === s.lift)).filter(Boolean);
      r = planSellaronda(S.net, S.adj, n.route.tour, from, n.to, { ...o, sequence });
    }
    if (!r || !r.ok) r = planRoute(S.net, S.adj, from, n.to, o);
    if (!r.ok) { n.finding = false; n.no = r; if (r.reason === 'near') { n.no = null; } speak(failText(r).text); show(true); return; }
    S.route = r; S.homeAfter = afterHome(r, n.to); begin(r, n.to); S.nav.tried = Date.now(); S.nav.byNew = Date.now();
    if (ride) { S.nav.on = ride.lift; toast(t('wrongLift', { l: liftName(ride.lift) }), 7000); } else if (byHand) toast(t('newRoute'), 2500);
    speak(`${t('sayNew')} ${spokenStep(r.steps[0])}`); S.nav.said.add('go0'); show(true); nav.changed();
  } finally { working = false; }
}

// ---------------------------------------------------------------- what is on the screen
function card() {
  const n = S.nav, v = n.view, steps = n.route.steps, s = steps[n.step], x = steps[n.step + 1], on = live(), kids = [];
  const big = (sign, far, what, sub) => h('div', { class: 'main' }, sign, h('div', { class: 'words', 'aria-live': 'polite' }, far && h('div', { class: 'far', id: 'navFar' }, far), h('div', { class: 'what', id: 'navText' }, what), sub && h('div', { class: 'sub' }, sub)));
  const now = (y, extra) => h('button', { class: 'now', onclick: () => open('navlist') }, y.sign, h('span', {}, h('em', {}, `${extra} `), y.name || y.title), svg('next', 20));
  if (v.arrived) return [big(h('span', { class: 'sign xl goal' }, svg('flag', 46)), null, t('arrived'), itemName(n.to)), h('div', { class: 'steer', style: 'grid-template-columns:1fr' }, h('button', { id: 'navDone', onclick: endNav }, svg('check', 26), t('end')))];
  if (n.finding && v.lost) return [big(h('span', { class: 'turn' }, svg('refresh', 46)), null, t('offRoute'))];
  if (v.lost && n.no) return [big(h('span', { class: 'turn' }, svg('warn', 46)), null, t('offRouteNo', { r: failText(n.no).text })), h('div', { class: 'steer' }, h('button', { id: 'recalc', onclick: () => reroute(true) }, svg('refresh', 24), t('recalc')), h('button', { onclick: () => open('sos') }, svg('phone', 24), t('sos')))];
  if (on && v.joined) { // the next action is the headline, what one is on now stands below
    const atLift = s.k === 'lift' && !v.riding && v.m < 45;
    if (x && !atLift) {
      const turn = turnTo(s, x), y = stepText(x, turn ? 's' : 'xl');
      const sign = turn ? h('span', { class: 'turn' }, svg(turnIcon(turn), 50, 2.8), y.sign) : y.sign;
      kids.push(big(sign, dist(v.left), turn ? `${turnWord(turn)}: ${lower(y.title)}` : s.k === 'lift' ? `${t('exitTop')} ${lower(y.title)}` : y.title, y.sub), now(stepText(s, 's'), `${t('nowOn')}:`));
    } else if (atLift) { const y = stepText(s, 'xl'); kids.push(big(y.sign, null, y.title, y.sub)); if (x) kids.push(now(stepText(x, 's'), `${t('thenT')}:`)); } else kids.push(big(h('span', { class: 'sign xl goal' }, svg('flag', 46)), dist(v.left), itemName(n.to), t('arriveAt')), now(stepText(s, 's'), `${t('nowOn')}:`));
  } else { // no position yet, or not yet on the route: the step as planned
    const y = stepText(s, 'xl'), away = on && v.away !== null && v.away > 60 ? dist(v.away) : null;
    kids.push(big(y.sign, away, away ? t('goStart') : y.title, away ? y.title : [y.sub, s.k !== 'lift' && !on ? '' : null].filter(Boolean).join('')));
    if (x) kids.push(now(stepText(x, 's'), `${t('thenT')}:`));
    if (on && away) kids.push(h('div', { class: 'steer' }, h('button', { id: 'recalc', onclick: () => reroute(true) }, svg('refresh', 24), t('routeHere')), h('button', { id: 'navNext', onclick: () => goStep(n.step + 1) }, t('nextStep'), svg('next', 24))));
  }
  if (!on) kids.push(h('div', { class: 'sub', role: 'status' }, S.gps === 'wait' ? t('waitGps') : S.pos ? t('gpsStale', { n: Math.max(1, Math.round((Date.now() - S.posAt) / 60000)) }) : t('byHand')), h('div', { class: 'steer' }, h('button', { id: 'navPrev', 'aria-label': t('prevStep'), onclick: () => goStep(n.step - 1) }, svg('prev', 26)), n.step === steps.length - 1 ? h('button', { id: 'navNext', onclick: endNav }, svg('flag', 24), t('end')) : h('button', { id: 'navNext', onclick: () => goStep(n.step + 1) }, t('nextStep'), svg('next', 26))));
  else if (v.weak) kids.push(h('div', { class: 'sub', role: 'status' }, t('weakGps')));
  return kids;
}
function bar() {
  const n = S.nav, arrive = n.route.arrive + navDelta(), left = Math.max(1, Math.round(arrive - (navAt() + navDelta()))), long = left >= 60 ? `${Math.floor(left / 60)} h ${String(left % 60).padStart(2, '0')}` : `${left} ${t('min')}`;
  return [h('button', { class: 'eta', id: 'navList', 'aria-label': t('steps'), onclick: () => open('navlist') }, h('b', {}, hm(arrive)), h('small', {}, `${long}, ${dist(n.tracker.remaining)}`)),
    h('button', { class: 'round', id: 'navVoice', 'aria-pressed': String(S.voice), 'aria-label': t(S.voice ? 'voiceOn' : 'voiceOff'), onclick: () => { S.voice = !S.voice; saved.set('voice', S.voice); if (S.voice) { unlock(); say(spokenStep(n.route.steps[n.step])); } else hush(); show(true); } }, svg(S.voice ? 'voice' : 'mute', 27)),
    h('button', { class: 'round', id: 'navPocket', 'aria-label': t('pocket'), onclick: pocket }, svg('pocket', 26)),
    h('button', { id: 'navEnd', onclick: endNav }, t('end'))];
}
export function show(force) {
  const n = S.nav; if (!n) return;
  let top = $('nav'), low = $('navbar');
  if (!top) { top = h('div', { id: 'nav' }, h('div', { class: 'glass night card', id: 'navCard' }), h('div', { id: 'navWarn' })); low = h('div', { id: 'navbar' }, h('div', { class: 'glass bar', id: 'navBar' }), h('div', { class: 'credit' }, h('span', {}, t('signsShort')), h('button', { onclick: () => open('about') }, '© OpenStreetMap'))); $('ui').prepend(top, low); force = true; }
  const v = n.view, w = navWarning(), on = live(), arrive = Math.round(n.route.arrive + navDelta());
  // Redraw only what changed, so that a tap is never lost under the finger.
  const key = [n.step, dist(v.left), v.joined, v.lost, v.weak, v.arrived, v.riding, v.m < 45, !!n.finding, !!n.no, on, S.gps, v.away !== null && v.away > 60 ? dist(v.away) : '', force ? Math.random() : ''].join();
  fill($('navCard'), key, card);
  fill($('navWarn'), w ? w.key + w.head + (w.text || '') : '', () => (w ? h('div', { class: `glass note ${w.level}`, role: 'alert' }, svg('warn', 28), h('span', { class: 'grow' }, w.head, w.text && h('small', {}, w.text))) : []));
  fill($('navBar'), [arrive, Math.round(navAt()), dist(n.tracker.remaining), S.voice].join(), bar);
  if (w && w.say && !n.warned.has(w.key)) { n.warned.add(w.key); navigator.vibrate?.([300, 120, 300]); speak(w.say); }
  if ($('pocket')) pocketText();
  if (isOpen('navlist') && force) redraw('navlist');
  requestAnimationFrame(setDock);
}

PAGES.navlist = () => {
  const n = S.nav; if (!n) return { title: '', body: [] };
  const d = navDelta();
  return { title: t('steps'), sub: itemName(n.to), body: [
    cells(n.route.steps.map((s, i) => { const x = stepText(s); return row({ sign: x.sign, title: x.title, sub: x.sub, right: hm(s.t0 + (i >= n.step ? d : 0)), more: false, onclick: () => { close(); goStep(i); }, attrs: { 'aria-current': i === n.step ? 'step' : null, 'aria-label': `${x.title}. ${t('stepHere')}` } }); }), row({ sign: h('span', { class: 'sign goal' }, svg('flag', 24)), title: itemName(n.to), right: hm(n.route.arrive + d), more: false, onclick: close })),
    btn('', t('recalc'), () => reroute(true), 'refresh', { id: 'recalc' }), btn('', t('sosTitle'), () => open('sos'), 'phone'), quiet(t('timesSlow'))] };
};

// ---------------------------------------------------------------- pocket mode: dark, big, safe against gloves and pockets
function pocketText() {
  const n = S.nav, steps = n.route.steps, x = steps[n.step + 1], v = n.view, s = steps[n.step];
  fill($('pocketText'), [n.step, dist(v.left), v.lost].join(), () => [h('div', { class: 'far' }, live() && v.joined ? dist(v.left) : ''), h('div', { class: 'what' }, v.arrived ? t('arrived') : v.lost ? t('offRoute') : x && v.joined ? stepText(x).title : stepText(s).title), h('p', {}, hm(n.route.arrive + navDelta()))]);
}
function pocket() {
  const hold = h('button', { id: 'pocketOff' }, h('i', {}), h('span', {}, t('pocketHint')));
  let timer = null;
  const stop = () => { clearTimeout(timer); hold.classList.remove('hold'); };
  hold.addEventListener('pointerdown', () => { hold.classList.add('hold'); timer = setTimeout(unpocket, 900); });
  for (const e of ['pointerup', 'pointerleave', 'pointercancel']) hold.addEventListener(e, stop);
  hold.addEventListener('keydown', (e) => { if (e.key === 'Enter') unpocket(); });
  document.documentElement.dataset.pocket = '';
  $('ui').append(h('div', { id: 'pocket' }, h('div', { id: 'pocketText' }), h('div', {}, h('p', {}, t('pocketNote')), h('div', { style: 'height:14px' }), hold)));
  pocketText();
}
function unpocket() { $('pocket')?.remove(); delete document.documentElement.dataset.pocket; if (S.nav && S.follow) camera(0); }

/** The map was moved by hand: give it back after a while without touching. */
export function released() { const n = S.nav; if (n && !S.follow && live() && Date.now() - n.userAt > 15000 && !S.sheet) { S.follow = true; camera(); nav.changed(); } }
