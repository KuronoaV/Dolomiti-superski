// My day and my season: top speed and what was skied, worked out on the phone while the app is open. Only the numbers of each day are kept, on this phone.
import { S, $, saved, ios, standalone, skiDay, rome, hm, plainSign } from './core.js';
// ---------------------------------------------------------------- sharing and the tracker end by themselves, at five in the afternoon or whenever one likes
const FIVE = 17 * 60; export const offAt = () => { const x = saved.get('offAt'); return Number.isInteger(x) && x >= 0 && x < 1440 ? x : FIVE; };
/** The end of what is switched on now; for those who start later, three hours. */
/** Half past midnight is the coming night. */
const until = (e, m) => (e < 240 && m >= 240 ? e + 1440 : e);
export const endOfDay = () => { const m = rome().min, e = until(offAt(), m); return Math.floor(Date.now() / 60000) * 60000 + (m < e && (m >= 240 || e < 240) ? e - m : 180) * 60000; };
/** A time that is already over ends what is running at once. */
const minutes = (v) => (v ? +v.slice(0, 2) * 60 + +v.slice(3, 5) : FIVE), over = (e) => rome().min >= until(e, rome().min);
function setOff(v) { const e = minutes(v); saved.set('offAt', e === FIVE ? null : e); const end = over(e) ? Date.now() : endOfDay(); if (S.track) { S.track.until = end; saved.set('track', { date: skiDay(), until: end }); } day.offChanged(end); redraw('day', 'friends'); }
/** An iPhone tells of every stop of the wheel on the way to the time that is meant: one that would end everything at once counts only when the wheel is put away. Other phones close their dialog first; there the page goes on by itself. */
let turning = null, left = 0;
function turned(el) { if (ios) { turning = over(minutes(el.value)) ? el.value : null; if (turning === null) setOff(el.value); return; } setOff(el.value); clearTimeout(left); left = setTimeout(() => el.blur(), 1200); }
function put() { if (turning !== null) { const v = turning; turning = null; setOff(v); } }
/** until: when it ends today, if something is running */
export const offRow = (until) => h('label', { class: 'item offat' }, plainSign('clock'), h('span', { class: 't' }, h('b', {}, t('offAtT')), until && hm(rome(new Date(until)).min) !== hm(offAt()) && h('small', {}, t('offToday', { t: hm(rome(new Date(until)).min) }))), h('input', { type: 'time', id: 'offAt', value: hm(offAt()), 'aria-label': t('offAtT'), onchange: (e) => turned(e.target), onblur: put }));
import { cabinDown } from './guide.js';
import { t, getLang } from './i18n.js';
import { h, svg, dist, fill } from './ui.js';
import { PAGES, open, redraw, toast, btn, box, quiet, facts, cells, row, isOpen, seg, chipRow } from './sheet.js';
import { startGps, stopGps, keepAwake } from './gps.js';
import { Tally, Trace, kmh, under } from './tally.js';
import { readDays, withDay, winterOf, winters, sum } from './season.js';
import { pocket } from './nav.js';

let down = null, tally = null, date = null, wrote = 0, drew = 0;
const trace = new Trace(); let drawn = 0, dirty = false, mine = false; // mine: the tracker switched the position on
/** A day that is over goes into the season. */
function ended(day, f) {
  const old = saved.get('day'), own = old?.date === day, all = readDays(saved.get('season')), more = withDay(withDay(all, day, f), day, own ? old : null); // another window may have kept more of it
  if (own) saved.set('day', null); if (more !== all && !saved.set('season', more) && own) saved.set('day', old); // first the one, then the other: a full storage has room again
}
if (saved.get('day') && saved.get('day').date !== skiDay()) ended(saved.get('day').date, saved.get('day'));
function now() { if (!tally || date !== skiDay()) { if (tally) { ended(date, tally.figures()); trace.clear(); drawTrace(true); } date = skiDay(); const old = saved.get('day'); if (old && old.date < date) ended(old.date, old); tally = new Tally(old?.date === date ? old : null); } return tally; }
/** The phone may have closed the app while the tracker was running: it goes on, as sharing does. Only the day and the end are kept, no place. */
export function trackOn() { const x = saved.get('track'); if (x?.date === skiDay() && Date.now() < x.until) track(Math.min(x.until, endOfDay())); else if (x) saved.set('track', null); }
/** Its time is over: 'now', or 'late' when the phone was locked then. */
export function trackBeat() { if (!S.track || Date.now() < S.track.until) return ''; const late = Date.now() - S.track.until > 3600000; untrack(true); return late ? 'late' : 'now'; }
export function counted() {
  if (!S.net || !S.pos) return;
  if (S.track && S.pos.accuracy > 1000 && !S.track.rough) { S.track.rough = true; toast(`${t('roughT')}. ${t('roughS')}`, 12000); }
  const p = [S.pos.lon, S.pos.lat], x = now(), c = S.ride ? null : cabinDown(S.net, S.trail);
  if (c) down = { lift: c, since: down?.lift === c && S.posAt - down.seen < 30000 ? down.since : S.trail[0].time, seen: S.posAt };
  x.add({ p, time: S.posAt, acc: S.pos.accuracy, speed: S.pos.speed }, S.ride || (down && S.posAt - down.seen < 8000 ? down : null), (was) => under(S.net, p, was));
  if (S.track) { if (trace.add({ p, time: S.posAt, acc: S.pos.accuracy })) dirty = true; if (dirty) drawTrace(); }
  if (Date.now() - wrote > 20000) keep();
  if (isOpen('day') && Date.now() - drew > 1500) { drew = Date.now(); redraw('day'); }
}
export function keep() {
  if (!tally || !(tally.top || tally.dist || tally.lifts)) return; wrote = Date.now(); const old = saved.get('day'); if (old?.date > date) return; // a window left open since yesterday
  if (old?.date === date && old.dist > tally.dist + 50 && !reset) { tally = new Tally(old); return; } // the installed app and a tab of the browser share them: the fuller ones of the day stay
  saved.set('day', { date, ...tally.kept() }); reset = false;
}
let reset = false; // begun again on purpose
// ---------------------------------------------------------------- the tracker: position, speed and the way done, without a destination
export const day = { changed() {}, offChanged() {} };
export function drawTrace(force = false) { if (!S.map || (!force && (Date.now() - drawn < 2500 || $('pocket')))) return; drawn = Date.now(); dirty = false; S.map.setTrace(trace.lines); }
/** quiet: when it ends, if it only goes on by itself: then there is nothing new to say */
export function track(quiet = false) {
  if (S.track) return; mine = S.gps === 'off'; startGps(true); if (S.gps === 'off') return;
  S.track = { since: Date.now(), until: typeof quiet === 'number' ? quiet : endOfDay() }; saved.set('track', { date: skiDay(), until: S.track.until }); trace.cut();
  day.changed(); keepAwake(true).then((on) => { if (S.track && typeof quiet !== 'number') toast(t(!on ? 'screenOffPlain' : $('trkPocket')?.offsetWidth ? 'trackOn' : 'trackOnSmall'), 8000); });
}
/** still: somebody else needs the position (friends). */
export function untrack(still = false) {
  if (!S.track) return; S.track = null; saved.set('track', null); trace.cut(); drawTrace(true); keep(); keepAwake(!!S.nav || !!$('pocket'));
  if (mine && !still && !S.nav) stopGps(); day.changed();
}
/** The speed to show as now: none when the last position is old. */
const speedNow = (x) => { const v = S.gps !== 'on' || !S.pos || Date.now() - S.posAt > 20000 ? null : x.now ?? S.pos.speed; return Number.isFinite(v) && v >= 0 ? kmh(v) : null; };
/** The figures on the map while it runs. Only the text changes: the buttons stay, so that no tap is lost when a position comes in under the finger. */
export function tracker(el, stop) {
  const x = now(), speed = String(speedNow(x) ?? '–'), parts = !S.pos ? [t('findGps')] : [x.top ? `max ${kmh(x.figures().top)}` : '', way(x)].filter(Boolean), sub = parts.join(', ');
  fill(el, `${getLang()} track`, () => [h('div', { class: 'glass trk' }, h('button', { id: 'trkOpen', onclick: () => open('day') }),
    h('button', { class: 'round', id: 'trkPocket', 'aria-label': t('pocket'), onclick: pocket }, svg('pocket', 24)), h('button', { class: 'round stop', id: 'trkStop', 'aria-label': t('trackStop'), onclick: stop }, svg('stop', 24)))]);
  $('trkOpen').setAttribute('aria-label', `${t('day')}: ${speed} km/h, ${sub}`); fill($('trkOpen'), [speed, sub].join(), () => [h('b', {}, speed, h('span', {}, ' km/h')), h('small', {}, parts.map((p) => h('span', {}, p)))]);
}
/** The figures of the day, for the ranking of the group. */
export const figures = () => (S.net ? now().figures() : {});
/** For the picture to share. */
export const dayFigures = () => now().figures(), wayDone = () => trace.lines;
export const topSpeed = () => { const x = now().figures(); return x.top ? `${kmh(x.top)} km/h` : ''; };
const way = (x) => (x.dist < 5 ? '0 m' : dist(x.dist));
const long = (s) => { const m = Math.round(s / 60); return m < 60 ? `${m} ${t('min')}` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };

export const count = (n) => Math.round(n).toLocaleString(getLang() === 'it' ? 'it-IT' : 'en-GB');
export const nice = (d, week = true) => new Date(`${d}T12:00:00Z`).toLocaleDateString(getLang() === 'it' ? 'it-IT' : 'en-GB', { ...(week && { weekday: 'short' }), day: 'numeric', month: 'short', timeZone: 'UTC' });
let sure = 0;
/** What cannot be undone asks for a second tap within five seconds. */
const twice = (id, ask, label, act) => btn('', t(Date.now() - sure < 5000 ? ask : label), () => { if (Date.now() - sure > 5000) { sure = Date.now(); redraw(); setTimeout(() => redraw('day'), 5100); return; } sure = 0; act(); redraw(); }, 'undo', { id });
const fromZero = () => { tally = new Tally(null); reset = true; saved.set('day', null); trace.clear(); drawTrace(true); };
function dayBody(arg) {
  const all = now(), v = speedNow(all), x = { ...all.figures(), topAt: all.topAt }, any = !!(x.top || x.dist || x.lifts); // rounded once, as on the picture and in the season
  return [
    h('div', { class: 'box top' }, h('div', {}, h('span', { class: 'small' }, t('topSpeed')), h('b', { class: 'speed', id: 'topSpeed' }, x.top ? `${kmh(x.top)} km/h` : '–'), x.topAt ? h('span', { class: 'small' }, t('atTime', { t: hm(rome(new Date(x.topAt)).min) })) : null)),
    facts([[t('nowT'), v === null ? '' : `${v} km/h`], [t('runsT'), any ? String(x.runs) : ''], [t('skied'), any ? way(x) : ''], [t('downT'), any ? `${Math.round(x.down)} m` : ''], [t('liftsT'), any ? String(x.lifts) : ''], [t('skiTime'), any ? long(x.ski) : '']]),
    x.dist >= 300 && btn('', t('shareIt'), () => open('card', { menu: arg.menu }), 'share', { id: 'dayShare' }),
    S.track ? !any && box('', 'info', '', t('dayWait')) : btn('main', t('trackGo'), () => { track(); if (S.track) $('btnClose')?.click(); else redraw(); }, 'play', { id: 'dayGo' }),
    cells(offRow(S.track?.until)),
    saved.get('group') && !saved.get('group').out && cells(row({ sign: plainSign('cup'), title: t('rankT'), sub: t('rankS'), attrs: { id: 'dayRank' }, onclick: () => open('rank', { day: true }) })),
    !S.track && trace.lines.length > 0 && btn('', t('trackClear'), () => { trace.clear(); drawTrace(true); redraw(); }, 'close', { id: 'trackClear' }),
    S.gps !== 'off' && cells(row({ sign: plainSign('pocket'), title: t('pocket'), sub: t('pocketDay'), attrs: { id: 'pocketDay' }, onclick: () => { document.getElementById('btnClose')?.click(); pocket(); } })),
    quiet(t('dayHow')),
    any && twice('dayReset', 'daySure', 'dayReset', fromZero)];
}
/** All days so far, today's too. */
export const allDays = () => withDay(readDays(saved.get('season')), skiDay(), now().figures());
function seasonBody(arg, show) {
  const all = allDays(), list = winters(all), winter = list.includes(arg.winter) ? arg.winter : list[0] || winterOf(skiDay()), x = sum(all, winter);
  return [
    list.length > 1 && chipRow('winters', list.map((w) => [w, w]), winter, (w) => show({ winter: w })),
    h('div', { class: 'box top' }, h('div', {}, h('span', { class: 'small' }, `${t('daysT')} ${winter}`), h('b', { class: 'speed', id: 'skiDays' }, String(x.days)))),
    x.days ? facts([[t('skied'), x.dist < 9950 ? dist(x.dist) : `${count(x.dist / 1000)} km`], [t('downT'), `${count(x.down)} m`], [t('runsT'), count(x.runs)], [t('liftsT'), count(x.lifts)], [t('skiTime'), long(x.ski)], [t('topSpeed'), x.top ? `${kmh(x.top)} km/h` : '']]) : box('', 'info', '', t('winterWait')),
    x.days > 0 && btn('', t('shareIt'), () => open('card', { menu: arg.menu, season: true, winter }), 'share', { id: 'seasonShare' }),
    x.days > 0 && cells(x.list.map(([d, f]) => h('div', { class: 'item', 'data-day': d }, h('span', { class: 't' }, h('b', {}, nice(d)), h('small', {}, [dist(f.dist), `${count(f.down)} m`, `${f.runs} ${t(f.runs === 1 ? 'runOne' : 'runMany')}`].join(', '))), h('span', { class: 'r' }, f.top ? `${kmh(f.top)} km/h` : '')))),
    quiet(t(ios && !standalone ? 'winterSafari' : 'winterKeep')),
    x.days > 0 && twice('seasonReset', 'winterSure', 'winterReset', () => { saved.set('season', Object.fromEntries(Object.entries(readDays(saved.get('season'))).filter(([d]) => winterOf(d) !== winter))); if (winter === winterOf(skiDay())) fromZero(); })];
}
PAGES.day = (arg = {}) => {
  const show = (more) => { sure = 0; S.sheet.arg = { ...arg, ...more }; redraw(); };
  return { title: t(arg.season ? 'winterT' : 'day'), back: arg.menu ? () => open('menu') : null, body: [seg('dayOrSeason', [['day', t('today')], ['season', t('winterS')]], arg.season ? 'season' : 'day', (v) => show({ season: v === 'season' })), arg.season ? seasonBody(arg, show) : dayBody(arg)] };
};
